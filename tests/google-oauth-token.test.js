const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { PassThrough } = require("node:stream");
const test = require("node:test");
const express = require("express");
const app = require("../src/app");
const config = require("../src/config/env");
const authService = require("../src/services/auth.service");
const userDao = require("../src/daos/user.dao");
const { verifyToken } = require("../src/utils/token");
const { getPublicKeyPem } = require("../src/utils/apiEncryption");
const {
  createGoogleLoginRateLimiter,
} = require("../src/middlewares/rateLimit.middleware");

function mockVerifyIdToken(t, impl) {
  const original = authService.googleOAuthClient.verifyIdToken;
  authService.googleOAuthClient.verifyIdToken = impl;
  t.after(() => {
    authService.googleOAuthClient.verifyIdToken = original;
  });
}

function stubDao(t, overrides) {
  const originals = {};
  for (const [key, fn] of Object.entries(overrides)) {
    originals[key] = userDao[key];
    userDao[key] = fn;
  }
  t.after(() => {
    for (const [key, fn] of Object.entries(originals)) {
      userDao[key] = fn;
    }
  });
}

function withTestGoogleConfig(t, clientId = "web-client-id.apps.googleusercontent.com") {
  const originalClientId = config.oauth.google.clientId;
  const originalAllowed = [...(config.oauth.google.allowedClientIds || [])];
  config.oauth.google.clientId = clientId;
  config.oauth.google.allowedClientIds = [];
  t.after(() => {
    config.oauth.google.clientId = originalClientId;
    config.oauth.google.allowedClientIds = originalAllowed;
  });
}

function invokeApp(expressApp, { method = "POST", url, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = "127.0.0.1";

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
    );

    const payload =
      body === null
        ? null
        : typeof body === "string"
          ? body
          : JSON.stringify(body);

    if (payload !== null && !req.headers["content-length"]) {
      req.headers["content-length"] = String(Buffer.byteLength(payload));
    }

    const res = new http.ServerResponse(req);
    const chunks = [];
    res.assignSocket(socket);
    res.write = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    const origEnd = res.end.bind(res);
    res.end = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      const jsonStart = raw.indexOf("\r\n\r\n");
      const bodyText = jsonStart >= 0 ? raw.slice(jsonStart + 4) : raw;
      let parsed = bodyText;
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        // leave as string if not JSON
      }
      origEnd(cb);
      resolve({ status: res.statusCode, body: parsed });
    };
    res.on("error", reject);

    expressApp(req, res);

    if (payload !== null) {
      req.push(payload);
    }
    req.push(null);
  });
}

test("verifyGoogleIdToken accepts valid Web Client ID token and returns Google profile info", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const futureExpiry = Math.floor(Date.now() / 1000) + 300;
  let capturedParams = null;

  mockVerifyIdToken(t, async (params) => {
    capturedParams = params;
    return {
      getPayload: () => ({
        aud: "test-web-client-id",
        iss: "https://accounts.google.com",
        exp: futureExpiry,
        sub: "google-user-id-123",
        email: "Person@Example.com",
        email_verified: true,
        name: "Example Person",
        picture: "https://lh3.googleusercontent.com/avatar.png",
      }),
    };
  });

  const profile = await authService.verifyGoogleIdToken("valid-google-id-token");
  assert.equal(capturedParams.audience, "test-web-client-id");
  assert.equal(capturedParams.idToken, "valid-google-id-token");
  assert.deepEqual(profile, {
    provider: "google",
    providerId: "google-user-id-123",
    email: "person@example.com",
    emailVerified: true,
    name: "Example Person",
    profileImage: "https://lh3.googleusercontent.com/avatar.png",
  });
});

test("verifyGoogleIdToken rejects invalid signature/token verification error", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  mockVerifyIdToken(t, async () => {
    throw new Error("Wrong number of segments in token");
  });

  await assert.rejects(authService.verifyGoogleIdToken("invalid.token"), {
    statusCode: 401,
  });
});

test("verifyGoogleIdToken rejects expired Google ID token", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const pastExpiry = Math.floor(Date.now() / 1000) - 60;

  mockVerifyIdToken(t, async () => ({
    getPayload: () => ({
      aud: "test-web-client-id",
      iss: "https://accounts.google.com",
      exp: pastExpiry,
      sub: "google-user-id",
      email: "person@example.com",
      email_verified: true,
    }),
  }));

  await assert.rejects(authService.verifyGoogleIdToken("expired-token"), {
    statusCode: 401,
  });
});

test("verifyGoogleIdToken rejects incorrect OAuth audience", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const futureExpiry = Math.floor(Date.now() / 1000) + 300;

  mockVerifyIdToken(t, async () => ({
    getPayload: () => ({
      aud: "another-client-id",
      iss: "https://accounts.google.com",
      exp: futureExpiry,
      sub: "google-user-id",
      email: "person@example.com",
      email_verified: true,
    }),
  }));

  await assert.rejects(authService.verifyGoogleIdToken("wrong-audience-token"), {
    statusCode: 401,
  });
});

test("verifyGoogleIdToken rejects unverified Google email", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const futureExpiry = Math.floor(Date.now() / 1000) + 300;

  mockVerifyIdToken(t, async () => ({
    getPayload: () => ({
      aud: "test-web-client-id",
      iss: "https://accounts.google.com",
      exp: futureExpiry,
      sub: "google-user-id",
      email: "person@example.com",
      email_verified: false,
    }),
  }));

  await assert.rejects(authService.verifyGoogleIdToken("unverified-email-token"), {
    statusCode: 401,
  });
});

test("loginWithGoogleIdToken authenticates existing Google user and signs application JWT", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const futureExpiry = Math.floor(Date.now() / 1000) + 300;
  let createdCalled = false;

  mockVerifyIdToken(t, async () => ({
    getPayload: () => ({
      aud: "test-web-client-id",
      iss: "https://accounts.google.com",
      exp: futureExpiry,
      sub: "google-sub-existing",
      email: "existing@example.com",
      email_verified: true,
      name: "Existing User",
      picture: "https://lh3.googleusercontent.com/existing.png",
    }),
  }));

  stubDao(t, {
    findByProvider: async (provider, providerId) => {
      assert.equal(provider, "google");
      assert.equal(providerId, "google-sub-existing");
      return {
        id: 42,
        publicId: "usr_existing42",
        email: "existing@example.com",
      };
    },
    createUserWithProfile: async () => {
      createdCalled = true;
      return 999;
    },
    findUserWithProfileById: async (id) => {
      assert.equal(id, 42);
      return {
        id: 42,
        publicId: "usr_existing42",
        fullName: "Existing User",
        email: "existing@example.com",
        gender: "male",
        avatar: "https://lh3.googleusercontent.com/existing.png",
        activeProfileId: "prof_existing42",
        authProvider: "google",
        termsAccepted: 1,
      };
    },
  });

  const googleToken = "google-id-token-not-app-jwt";
  const result = await authService.loginWithGoogleIdToken(googleToken);

  assert.equal(createdCalled, false);
  assert.notEqual(result.accessToken, googleToken);
  assert.equal(result.accessToken, result.token);
  assert.equal(result.accessToken, result.tokens.accessToken);
  assert.ok(result.tokens.refreshToken);

  const decoded = verifyToken(result.accessToken);
  assert.equal(decoded.userId, 42);
  assert.equal(decoded.publicId, "usr_existing42");
  assert.equal(decoded.email, "existing@example.com");
  assert.equal(result.user.provider, "google");
  assert.equal(result.user.name, "Existing User");
  assert.equal(result.user.profileImage, "https://lh3.googleusercontent.com/existing.png");
});

test("loginWithGoogleIdToken creates new user when provider ID and email do not exist", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const futureExpiry = Math.floor(Date.now() / 1000) + 300;
  let capturedUserPayload = null;

  mockVerifyIdToken(t, async () => ({
    getPayload: () => ({
      aud: "test-web-client-id",
      iss: "accounts.google.com",
      exp: futureExpiry,
      sub: "google-sub-new",
      email: "newuser@example.com",
      email_verified: true,
      name: "New User",
      picture: "https://lh3.googleusercontent.com/new.png",
    }),
  }));

  stubDao(t, {
    findByProvider: async () => null,
    findByEmail: async () => null,
    createUserWithProfile: async (userPayload) => {
      capturedUserPayload = userPayload;
      return 77;
    },
    findById: async (id) => ({
      id,
      publicId: "usr_new77",
      email: "newuser@example.com",
    }),
    findUserWithProfileById: async (id) => ({
      id,
      publicId: "usr_new77",
      fullName: "New User",
      email: "newuser@example.com",
      gender: "male",
      avatar: "https://lh3.googleusercontent.com/new.png",
      activeProfileId: "prof_new77",
      authProvider: "google",
      termsAccepted: 1,
    }),
  });

  const result = await authService.loginWithGoogleIdToken("new-user-google-token");

  assert.equal(capturedUserPayload.authProvider, "google");
  assert.equal(capturedUserPayload.providerId, "google-sub-new");
  assert.equal(capturedUserPayload.avatarUrl, "https://lh3.googleusercontent.com/new.png");
  assert.equal(capturedUserPayload.passwordHash, null);
  assert.equal(result.user.id, "usr_new77");
  assert.equal(verifyToken(result.accessToken).userId, 77);
});

test("loginWithGoogleIdToken safely links local account by verified email and blocks takeover on conflicting provider", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const futureExpiry = Math.floor(Date.now() / 1000) + 300;
  let linkedCall = null;

  mockVerifyIdToken(t, async () => ({
    getPayload: () => ({
      aud: "test-web-client-id",
      iss: "https://accounts.google.com",
      exp: futureExpiry,
      sub: "google-sub-link",
      email: "localuser@example.com",
      email_verified: true,
      name: "Local User",
      picture: "https://lh3.googleusercontent.com/local.png",
    }),
  }));

  stubDao(t, {
    findByProvider: async () => null,
    findByEmail: async () => ({
      id: 15,
      publicId: "usr_local15",
      email: "localuser@example.com",
      authProvider: "local",
      providerId: null,
      password_hash: "hashed-password",
    }),
    linkOAuthProvider: async (userId, provider, providerId, avatarUrl) => {
      linkedCall = { userId, provider, providerId, avatarUrl };
      return true;
    },
    findUserWithProfileById: async () => ({
      id: 15,
      publicId: "usr_local15",
      fullName: "Local User",
      email: "localuser@example.com",
      gender: "male",
      avatar: "https://lh3.googleusercontent.com/local.png",
      activeProfileId: "prof_local15",
      authProvider: "google",
      termsAccepted: 1,
    }),
  });

  const linkedResult = await authService.loginWithGoogleIdToken("link-token");
  assert.deepEqual(linkedCall, {
    userId: 15,
    provider: "google",
    providerId: "google-sub-link",
    avatarUrl: "https://lh3.googleusercontent.com/local.png",
  });
  assert.equal(linkedResult.user.id, "usr_local15");

  // Conflicting existing providerId must be rejected with 409 Conflict
  stubDao(t, {
    findByProvider: async () => null,
    findByEmail: async () => ({
      id: 15,
      publicId: "usr_local15",
      email: "localuser@example.com",
      authProvider: "google",
      providerId: "different-google-sub",
    }),
  });

  await assert.rejects(authService.loginWithGoogleIdToken("takeover-attempt"), {
    statusCode: 409,
  });
});

test("POST /api/auth/google validates input, ignores spoofed profile claims, handles DB errors, and supports encrypted /api/v1 route", async (t) => {
  withTestGoogleConfig(t, "test-web-client-id");
  const futureExpiry = Math.floor(Date.now() / 1000) + 300;

  // 1. Missing idToken -> 400
  const missingRes = await invokeApp(app, {
    method: "POST",
    url: "/api/auth/google",
    headers: { "Content-Type": "application/json" },
    body: { email: "spoof@example.com", name: "Spoof" },
  });
  assert.equal(missingRes.status, 400);
  assert.equal(missingRes.body.success, false);

  // 2. Database error -> 500
  mockVerifyIdToken(t, async () => ({
    getPayload: () => ({
      aud: "test-web-client-id",
      iss: "https://accounts.google.com",
      exp: futureExpiry,
      sub: "google-sub-db-err",
      email: "dberror@example.com",
      email_verified: true,
      name: "Verified Google Name",
      picture: "https://lh3.googleusercontent.com/verified.png",
    }),
  }));

  stubDao(t, {
    findByProvider: async () => {
      throw new Error("MySQL connection lost");
    },
  });

  const dbErrRes = await invokeApp(app, {
    method: "POST",
    url: "/api/auth/google",
    headers: { "Content-Type": "application/json" },
    body: { idToken: "valid-token-db-fail" },
  });
  assert.equal(dbErrRes.status, 500);
  assert.equal(dbErrRes.body.success, false);

  // 3. Valid token on POST /api/auth/google ignores spoofed frontend fields
  stubDao(t, {
    findByProvider: async () => ({
      id: 88,
      publicId: "usr_rn88",
      email: "dberror@example.com",
    }),
    findUserWithProfileById: async () => ({
      id: 88,
      publicId: "usr_rn88",
      fullName: "Verified Google Name",
      email: "dberror@example.com",
      gender: "female",
      avatar: "https://lh3.googleusercontent.com/verified.png",
      activeProfileId: "prof_rn88",
      authProvider: "google",
      termsAccepted: 1,
    }),
  });

  const okRes = await invokeApp(app, {
    method: "POST",
    url: "/api/auth/google",
    headers: { "Content-Type": "application/json" },
    body: {
      idToken: "valid-token-ok",
      email: "attacker@evil.com",
      name: "Attacker",
      providerId: "evil_sub",
    },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.success, true);
  assert.equal(okRes.body.data.user.email, "dberror@example.com");
  assert.equal(okRes.body.data.user.name, "Verified Google Name");
  assert.equal(okRes.body.data.user.provider, "google");
  assert.ok(verifyToken(okRes.body.data.accessToken));

  // 4. Encrypted POST /api/v1/auth/oauth/google/token works via hybrid AES-256-GCM protocol
  const aesKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify({ idToken: "valid-token-encrypted" }), "utf8"),
    cipher.final(),
  ]);
  const wrappedKey = crypto.publicEncrypt(
    {
      key: crypto.createPublicKey(getPublicKeyPem()),
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    aesKey,
  );

  const encRes = await invokeApp(app, {
    method: "POST",
    url: "/api/v1/auth/oauth/google/token",
    headers: {
      "Content-Type": "application/json",
      "X-Encrypted-Key": wrappedKey.toString("base64"),
    },
    body: {
      iv: iv.toString("base64"),
      ciphertext: ciphertext.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
    },
  });
  assert.equal(encRes.status, 200);
  const encEnvelope = encRes.body;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    aesKey,
    Buffer.from(encEnvelope.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(encEnvelope.tag, "base64"));
  const decrypted = JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(encEnvelope.ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8"),
  );
  assert.equal(decrypted.success, true);
  assert.equal(decrypted.data.user.email, "dberror@example.com");
});

test("createGoogleLoginRateLimiter blocks excessive login attempts with HTTP 429", async () => {
  const testApp = express();
  testApp.post(
    "/api/auth/google",
    createGoogleLoginRateLimiter({ windowMs: 60_000, limit: 2 }),
    (req, res) => res.status(200).json({ success: true }),
  );

  const r1 = await invokeApp(testApp, { method: "POST", url: "/api/auth/google" });
  const r2 = await invokeApp(testApp, { method: "POST", url: "/api/auth/google" });
  const r3 = await invokeApp(testApp, { method: "POST", url: "/api/auth/google" });

  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 429);
  assert.equal(r3.body.success, false);
});
