const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { PassThrough } = require("node:stream");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const config = require("../src/config/env");
const authService = require("../src/services/auth.service");
const userDao = require("../src/daos/user.dao");
const { signToken } = require("../src/utils/token");
const { getPublicKeyPem } = require("../src/utils/apiEncryption");

function encryptRequest(body) {
  const publicKey = crypto.createPublicKey(getPublicKeyPem());
  const aesKey = crypto.randomBytes(32);
  const wrappedKey = crypto
    .publicEncrypt(
      {
        key: publicKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: "sha256",
      },
      aesKey,
    )
    .toString("base64");

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(body), "utf8"),
    cipher.final(),
  ]);

  return {
    aesKey,
    wrappedKey,
    envelope: {
      iv: iv.toString("base64"),
      ciphertext: ciphertext.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
    },
  };
}

function decryptResponse(envelope, aesKey) {
  if (!envelope || !envelope.iv || !envelope.ciphertext || !envelope.tag) {
    return envelope;
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    aesKey,
    Buffer.from(envelope.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plaintext);
}

function invokeEncrypted(url, body, extraHeaders = {}) {
  const { aesKey, wrappedKey, envelope } = encryptRequest(body);
  const payload = JSON.stringify(envelope);

  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = "127.0.0.1";

    const req = new http.IncomingMessage(socket);
    req.method = "POST";
    req.url = url;
    req.headers = {
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(payload)),
      "x-encrypted-key": wrappedKey,
      ...Object.fromEntries(
        Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), v]),
      ),
    };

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
      try {
        const parsed = JSON.parse(bodyText);
        resolve({ status: res.statusCode, body: decryptResponse(parsed, aesKey) });
      } catch (err) {
        reject(err);
      }
      return origEnd(chunk, encoding, cb);
    };

    app.handle(req, res);
    req.push(payload);
    req.push(null);
  });
}

test("getAllowedGoogleClientIds includes web, android, ios, and allowedClientIds", (t) => {
  const orig = {
    clientId: config.oauth.google.clientId,
    androidClientId: config.oauth.google.androidClientId,
    iosClientId: config.oauth.google.iosClientId,
    allowedClientIds: [...config.oauth.google.allowedClientIds],
  };

  t.after(() => {
    config.oauth.google.clientId = orig.clientId;
    config.oauth.google.androidClientId = orig.androidClientId;
    config.oauth.google.iosClientId = orig.iosClientId;
    config.oauth.google.allowedClientIds = orig.allowedClientIds;
  });

  config.oauth.google.clientId = "web-id.apps.googleusercontent.com";
  config.oauth.google.androidClientId = "android-id.apps.googleusercontent.com";
  config.oauth.google.iosClientId = "ios-id.apps.googleusercontent.com";
  config.oauth.google.allowedClientIds = [
    "web-id.apps.googleusercontent.com",
    "extra-id.apps.googleusercontent.com",
    "",
  ];

  const ids = authService.getAllowedGoogleClientIds();
  assert.deepStrictEqual(ids, [
    "web-id.apps.googleusercontent.com",
    "android-id.apps.googleusercontent.com",
    "ios-id.apps.googleusercontent.com",
    "extra-id.apps.googleusercontent.com",
  ]);
});

test("POST /api/v1/auth/change-password validates auth, current password, and OAuth-only users", async (t) => {
  const initialHash = await bcrypt.hash("OldPassword123!", 4);
  const store = new Map([
    [1, { id: 1, publicId: "usr_local", email: "local@example.com", password_hash: initialHash, authProvider: "local" }],
    [2, { id: 2, publicId: "usr_google", email: "google@example.com", password_hash: null, authProvider: "google" }],
  ]);

  const origFindWithPwd = userDao.findByIdWithPassword;
  const origUpdatePwd = userDao.updatePassword;

  t.after(() => {
    userDao.findByIdWithPassword = origFindWithPwd;
    userDao.updatePassword = origUpdatePwd;
  });

  userDao.findByIdWithPassword = async (id) => store.get(id) || null;
  userDao.updatePassword = async (id, hash) => {
    const u = store.get(id);
    if (u) u.password_hash = hash;
  };

  const localToken = signToken({ userId: 1, publicId: "usr_local", email: "local@example.com" });
  const googleToken = signToken({ userId: 2, publicId: "usr_google", email: "google@example.com" });

  // 1. Missing JWT -> 401
  const unauthRes = await invokeEncrypted("/api/v1/auth/change-password", {
    currentPassword: "OldPassword123!",
    newPassword: "NewPassword456!",
  });
  assert.strictEqual(unauthRes.status, 401);

  // 2. Same password -> 422
  const sameRes = await invokeEncrypted(
    "/api/v1/auth/change-password",
    { currentPassword: "OldPassword123!", newPassword: "OldPassword123!" },
    { Authorization: `Bearer ${localToken}` },
  );
  assert.strictEqual(sameRes.status, 422);

  // 3. confirmPassword mismatch -> 422
  const mismatchRes = await invokeEncrypted(
    "/api/v1/auth/change-password",
    {
      currentPassword: "OldPassword123!",
      newPassword: "NewPassword456!",
      confirmPassword: "DifferentPassword!",
    },
    { Authorization: `Bearer ${localToken}` },
  );
  assert.strictEqual(mismatchRes.status, 422);

  // 4. OAuth-only account -> 400
  const oauthRes = await invokeEncrypted(
    "/api/v1/auth/change-password",
    { currentPassword: "OldPassword123!", newPassword: "NewPassword456!" },
    { Authorization: `Bearer ${googleToken}` },
  );
  assert.strictEqual(oauthRes.status, 400);
  assert.match(oauthRes.body.message, /google/i);

  // 5. Wrong current password -> 401
  const wrongRes = await invokeEncrypted(
    "/api/v1/auth/change-password",
    { currentPassword: "WrongPassword!", newPassword: "NewPassword456!" },
    { Authorization: `Bearer ${localToken}` },
  );
  assert.strictEqual(wrongRes.status, 401);
  assert.match(wrongRes.body.message, /current password is incorrect/i);

  // 6. Valid password change -> 200
  const okRes = await invokeEncrypted(
    "/api/v1/auth/change-password",
    {
      currentPassword: "OldPassword123!",
      newPassword: "NewPassword456!",
      confirmPassword: "NewPassword456!",
    },
    { Authorization: `Bearer ${localToken}` },
  );
  assert.strictEqual(okRes.status, 200);
  assert.strictEqual(okRes.body.success, true);

  const updated = store.get(1);
  assert.strictEqual(await bcrypt.compare("OldPassword123!", updated.password_hash), false);
  assert.strictEqual(await bcrypt.compare("NewPassword456!", updated.password_hash), true);
});
