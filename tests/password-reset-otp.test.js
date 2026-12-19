const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { PassThrough } = require("node:stream");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const config = require("../src/config/env");
const userDao = require("../src/daos/user.dao");
const passwordResetDao = require("../src/daos/passwordReset.dao");
const emailService = require("../src/services/email.service");
const { generateOtp, hashOtp, safeEqualHex } = require("../src/utils/token");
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

function invokeEncrypted(url, body, remoteAddress = "127.0.0.1") {
  const { aesKey, wrappedKey, envelope } = encryptRequest(body);
  const payload = JSON.stringify(envelope);

  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = remoteAddress;

    const req = new http.IncomingMessage(socket);
    req.method = "POST";
    req.url = url;
    req.headers = {
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(payload)),
      "x-encrypted-key": wrappedKey,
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

test("OTP crypto helpers generate 6-digit codes and verify HMAC digests safely", () => {
  const otp = generateOtp();
  assert.match(otp, /^\d{6}$/);

  const hashA = hashOtp(10, otp);
  const hashB = hashOtp(10, otp);
  const hashOtherUser = hashOtp(11, otp);

  assert.strictEqual(hashA.length, 64);
  assert.strictEqual(safeEqualHex(hashA, hashB), true);
  assert.strictEqual(safeEqualHex(hashA, hashOtherUser), false);
  assert.strictEqual(safeEqualHex(hashA, "short"), false);
});

test("Full forgot-password -> verify-reset-otp -> reset-password email OTP flow", async (t) => {
  const users = new Map([
    [
      "otp.user@example.com",
      {
        id: 42,
        email: "otp.user@example.com",
        fullName: "Aarav Sharma",
        password_hash: "old-hash",
      },
    ],
  ]);
  const otpRows = [];
  const sentEmails = [];
  let nextId = 1;

  const origFindByEmail = userDao.findByEmail;
  const origCreateResetOtp = passwordResetDao.createResetOtp;
  const origFindLatest = passwordResetDao.findLatestActiveByUserId;
  const origRecordFailed = passwordResetDao.recordFailedAttempt;
  const origConsumeOtp = passwordResetDao.consumeOtpAndUpdatePassword;
  const origSendEmail = emailService.sendPasswordResetOtpEmail;
  const origNodeEnv = config.nodeEnv;

  t.after(() => {
    userDao.findByEmail = origFindByEmail;
    passwordResetDao.createResetOtp = origCreateResetOtp;
    passwordResetDao.findLatestActiveByUserId = origFindLatest;
    passwordResetDao.recordFailedAttempt = origRecordFailed;
    passwordResetDao.consumeOtpAndUpdatePassword = origConsumeOtp;
    emailService.sendPasswordResetOtpEmail = origSendEmail;
    config.nodeEnv = origNodeEnv;
  });

  userDao.findByEmail = async (email) => users.get(email.toLowerCase().trim()) || null;
  passwordResetDao.createResetOtp = async (userId, otpHash, expiresInMinutes) => {
    for (const r of otpRows) {
      if (r.user_id === userId && r.is_used === 0) r.is_used = 1;
    }
    otpRows.push({
      id: nextId++,
      user_id: userId,
      token_hash: otpHash,
      expires_at: new Date(Date.now() + expiresInMinutes * 60 * 1000),
      is_used: 0,
      attempts: 0,
    });
  };
  passwordResetDao.findLatestActiveByUserId = async (userId) => {
    const active = otpRows
      .filter((r) => r.user_id === userId && r.is_used === 0 && r.expires_at > new Date())
      .sort((a, b) => b.id - a.id);
    return active[0] || null;
  };
  passwordResetDao.recordFailedAttempt = async (id, maxAttempts) => {
    const row = otpRows.find((r) => r.id === id);
    if (!row) return;
    row.attempts += 1;
    if (row.attempts >= maxAttempts) row.is_used = 1;
  };
  passwordResetDao.consumeOtpAndUpdatePassword = async (userId, newHash, tokenId) => {
    const user = [...users.values()].find((u) => u.id === userId);
    if (user) user.password_hash = newHash;
    for (const r of otpRows) {
      if ((r.user_id === userId && r.is_used === 0) || r.id === tokenId) {
        r.is_used = 1;
      }
    }
  };
  emailService.sendPasswordResetOtpEmail = async (toEmail, otp, expiresInMinutes, fullName) => {
    sentEmails.push({ toEmail, otp, expiresInMinutes, fullName });
    return { sent: true };
  };

  // 1. Unknown email still returns 200 without leaking existence or sending mail
  const unknownRes = await invokeEncrypted("/api/v1/auth/forgot-password", {
    email: "missing@example.com",
  });
  assert.strictEqual(unknownRes.status, 200);
  assert.strictEqual(unknownRes.body.success, true);
  assert.strictEqual(unknownRes.body.data.devDebug, undefined);
  assert.strictEqual(sentEmails.length, 0);

  // 2. Registered email generates 6-digit OTP and dispatches email
  config.nodeEnv = "development";
  const forgotRes1 = await invokeEncrypted("/api/v1/auth/forgot-password", {
    email: "otp.user@example.com",
  });
  assert.strictEqual(forgotRes1.status, 200);
  assert.strictEqual(sentEmails.length, 1);
  const firstOtp = sentEmails[0].otp;
  assert.match(firstOtp, /^\d{6}$/);
  assert.strictEqual(forgotRes1.body.data.devDebug.otp, firstOtp);
  assert.strictEqual(forgotRes1.body.data.expiresInMinutes, 10);

  // 3. Resending OTP invalidates the previous OTP and hides devDebug in production
  config.nodeEnv = "production";
  const forgotRes2 = await invokeEncrypted("/api/v1/auth/forgot-password", {
    email: "otp.user@example.com",
  });
  assert.strictEqual(forgotRes2.status, 200);
  assert.strictEqual(forgotRes2.body.data.devDebug, undefined);
  assert.strictEqual(sentEmails.length, 2);
  const latestOtp = sentEmails[1].otp;

  if (firstOtp !== latestOtp) {
    const oldVerify = await invokeEncrypted("/api/v1/auth/verify-reset-otp", {
      email: "otp.user@example.com",
      otp: firstOtp,
    });
    assert.strictEqual(oldVerify.status, 400);
    assert.match(oldVerify.body.message, /invalid or expired otp/i);
  }

  // 4. Rejects non-6-digit OTP with 422
  const badFormatRes = await invokeEncrypted("/api/v1/auth/verify-reset-otp", {
    email: "otp.user@example.com",
    otp: "12ab",
  });
  assert.strictEqual(badFormatRes.status, 422);

  // 5. Rejects wrong OTP and increments attempt count
  const attemptsBeforeWrong = otpRows[otpRows.length - 1].attempts;
  const wrongOtp = latestOtp === "000000" ? "111111" : "000000";
  const wrongVerify = await invokeEncrypted("/api/v1/auth/verify-reset-otp", {
    email: "otp.user@example.com",
    otp: wrongOtp,
  });
  assert.strictEqual(wrongVerify.status, 400);
  assert.strictEqual(otpRows[otpRows.length - 1].attempts, attemptsBeforeWrong + 1);

  // 6. Valid OTP verifies without consuming it
  const validVerify = await invokeEncrypted("/api/v1/auth/verify-reset-otp", {
    email: "otp.user@example.com",
    otp: latestOtp,
  });
  assert.strictEqual(validVerify.status, 200);
  assert.strictEqual(validVerify.body.data.verified, true);
  assert.strictEqual(otpRows[otpRows.length - 1].is_used, 0);

  // 7. Rejects confirmPassword mismatch
  const mismatchRes = await invokeEncrypted("/api/v1/auth/reset-password", {
    email: "otp.user@example.com",
    otp: latestOtp,
    newPassword: "NewPassword123!",
    confirmPassword: "DifferentPassword123!",
  });
  assert.strictEqual(mismatchRes.status, 422);

  // 8. Resets password successfully and consumes OTP
  const resetRes = await invokeEncrypted("/api/v1/auth/reset-password", {
    email: "otp.user@example.com",
    otp: latestOtp,
    newPassword: "NewPassword123!",
    confirmPassword: "NewPassword123!",
  });
  assert.strictEqual(resetRes.status, 200);
  assert.strictEqual(resetRes.body.success, true);
  const updatedUser = users.get("otp.user@example.com");
  assert.strictEqual(await bcrypt.compare("NewPassword123!", updatedUser.password_hash), true);
  assert.strictEqual(otpRows[otpRows.length - 1].is_used, 1);

  // 9. Reusing the same OTP fails
  const reuseRes = await invokeEncrypted("/api/v1/auth/reset-password", {
    email: "otp.user@example.com",
    otp: latestOtp,
    newPassword: "AnotherPassword123!",
  });
  assert.strictEqual(reuseRes.status, 400);
});

test("Locks out OTP after max failed attempts", async (t) => {
  const user = { id: 99, email: "lock@example.com", fullName: "Lock User", password_hash: "x" };
  const row = {
    id: 1,
    user_id: 99,
    token_hash: hashOtp(99, "654321"),
    expires_at: new Date(Date.now() + 10 * 60 * 1000),
    is_used: 0,
    attempts: 0,
  };

  const origFindByEmail = userDao.findByEmail;
  const origFindLatest = passwordResetDao.findLatestActiveByUserId;
  const origRecordFailed = passwordResetDao.recordFailedAttempt;
  const origMaxAttempts = config.passwordReset.maxAttempts;

  t.after(() => {
    userDao.findByEmail = origFindByEmail;
    passwordResetDao.findLatestActiveByUserId = origFindLatest;
    passwordResetDao.recordFailedAttempt = origRecordFailed;
    config.passwordReset.maxAttempts = origMaxAttempts;
  });

  config.passwordReset.maxAttempts = 3;
  userDao.findByEmail = async () => user;
  passwordResetDao.findLatestActiveByUserId = async () => (row.is_used === 0 ? row : null);
  passwordResetDao.recordFailedAttempt = async (id, maxAttempts) => {
    row.attempts += 1;
    if (row.attempts >= maxAttempts) row.is_used = 1;
  };

  for (let i = 0; i < 3; i++) {
    const res = await invokeEncrypted(
      "/api/v1/auth/verify-reset-otp",
      {
        email: "lock@example.com",
        otp: "111111",
      },
      "10.0.0.2",
    );
    assert.strictEqual(res.status, 400);
  }
  assert.strictEqual(row.is_used, 1);

  // Even the real OTP is now rejected
  const afterLock = await invokeEncrypted(
    "/api/v1/auth/verify-reset-otp",
    {
      email: "lock@example.com",
      otp: "654321",
    },
    "10.0.0.2",
  );
  assert.strictEqual(afterLock.status, 400);
});
