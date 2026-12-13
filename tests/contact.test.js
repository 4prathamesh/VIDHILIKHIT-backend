const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { PassThrough } = require("node:stream");
const test = require("node:test");
const express = require("express");
const app = require("../src/app");
const contactDao = require("../src/daos/contact.dao");
const contactService = require("../src/services/contact.service");
const emailService = require("../src/services/email.service");
const { submitContactSchema } = require("../src/validations/contact.validation");
const { createContactRateLimiter } = require("../src/middlewares/rateLimit.middleware");
const { getPublicKeyPem } = require("../src/utils/apiEncryption");
const { signToken } = require("../src/utils/token");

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
        // leave as raw string
      }
      origEnd(cb);
      resolve({ status: res.statusCode, body: parsed });
    };
    res.on("error", reject);

    expressApp(req, res);

    if (payload !== null) req.push(payload);
    req.push(null);
  });
}

async function sendEncryptedV1(url, payload, token = null) {
  const aesKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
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
  const headers = {
    "Content-Type": "application/json",
    "X-Encrypted-Key": wrappedKey.toString("base64"),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await invokeApp(app, {
    method: "POST",
    url,
    headers,
    body: {
      iv: iv.toString("base64"),
      ciphertext: ciphertext.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
    },
  });

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    aesKey,
    Buffer.from(res.body.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(res.body.tag, "base64"));
  const decrypted = JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(res.body.ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8"),
  );
  return { status: res.status, body: decrypted };
}

test("submitContactSchema validates required fields and supports name alias", () => {
  const valid = submitContactSchema.validate({
    fullName: "Aarav Mehta",
    email: "aarav@example.com",
    subject: "Report inquiry",
    message: "Please help me download my Kundali PDF report.",
  });
  assert.equal(valid.error, undefined);

  const validAlias = submitContactSchema.validate({
    name: "Pooja Sharma",
    email: "pooja@example.com",
    subject: "Payment support",
    message: "I need support with a recent payment transaction.",
  });
  assert.equal(validAlias.error, undefined);

  const badEmail = submitContactSchema.validate({
    fullName: "Aarav",
    email: "not-an-email",
    subject: "Help",
    message: "This message is long enough.",
  });
  assert.ok(badEmail.error);

  const shortMsg = submitContactSchema.validate({
    fullName: "Aarav",
    email: "aarav@example.com",
    subject: "Help",
    message: "Hi",
  });
  assert.ok(shortMsg.error);
});

test("emailService.sendContactInquiryEmail sanitizes HTML and strips header breaks", async (t) => {
  const originalGetTransporter = emailService.getTransporter;
  let capturedMail = null;
  emailService.getTransporter = async () => ({
    sendMail: async (mail) => {
      capturedMail = mail;
      return { messageId: "msg_123" };
    },
  });
  t.after(() => {
    emailService.getTransporter = originalGetTransporter;
  });

  const result = await emailService.sendContactInquiryEmail({
    inquiryId: "inq_abc12345",
    fullName: "<b>Attacker</b>\r\nBcc: evil@example.com",
    email: "sender@example.com\r\nCc: evil@example.com",
    subject: "Support\r\nSubject: Injected",
    message: "Hello <script>alert(1)</script> team",
  });

  assert.equal(result.sent, true);
  assert.equal(capturedMail.to, "official@vidhilikhit.net");
  assert.equal(capturedMail.replyTo, "sender@example.com Cc: evil@example.com");
  assert.ok(!capturedMail.subject.includes("\n"));
  assert.ok(capturedMail.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(capturedMail.html.includes("&lt;b&gt;Attacker&lt;/b&gt;"));
});

test("POST /api/v1/contact persists inquiry, dispatches email, handles validation, and forwards DB errors", async (t) => {
  const origCreate = contactDao.createInquiry;
  const origUpdateStatus = contactDao.updateEmailStatus;
  const origSendEmail = emailService.sendContactInquiryEmail;
  t.after(() => {
    contactDao.createInquiry = origCreate;
    contactDao.updateEmailStatus = origUpdateStatus;
    emailService.sendContactInquiryEmail = origSendEmail;
  });

  // 1. Validation error returns encrypted 422
  const invalidRes = await sendEncryptedV1("/api/v1/contact", {
    fullName: "A",
    email: "bad",
    subject: "",
    message: "short",
  });
  assert.equal(invalidRes.status, 422);
  assert.equal(invalidRes.body.success, false);

  // 2. Valid authenticated inquiry persists and sends email
  let savedArgs = null;
  let updatedStatus = null;
  contactDao.createInquiry = async (args) => {
    savedArgs = args;
    return { inquiryId: "inq_test0001", createdAt: "2026-12-12T16:00:00.000Z" };
  };
  contactDao.updateEmailStatus = async (id, status) => {
    updatedStatus = { id, status };
  };
  emailService.sendContactInquiryEmail = async () => ({ sent: true, previewUrl: null });

  const jwt = signToken({ userId: 101, publicId: "usr_101", email: "user@example.com" });
  const okRes = await sendEncryptedV1(
    "/api/v1/contact",
    {
      fullName: "  Aarav Mehta  ",
      email: "  Aarav@Example.COM ",
      subject: "Report inquiry",
      message: "Please help me with my personalized Kundali report.",
    },
    jwt,
  );

  assert.equal(okRes.status, 201);
  assert.equal(okRes.body.success, true);
  assert.equal(okRes.body.data.inquiryId, "inq_test0001");
  assert.equal(okRes.body.data.emailDispatched, true);
  assert.equal(savedArgs.userId, 101);
  assert.equal(savedArgs.email, "aarav@example.com");
  assert.deepEqual(updatedStatus, { id: "inq_test0001", status: "sent" });

  // 3. Email failure still returns 201 with emailDispatched: false and marks failed
  emailService.sendContactInquiryEmail = async () => ({ sent: false, previewUrl: null });
  const fallbackRes = await sendEncryptedV1("/api/v1/contact", {
    fullName: "Guest User",
    email: "guest@example.com",
    subject: "General question",
    message: "Just testing contact inquiry persistence.",
  });
  assert.equal(fallbackRes.status, 201);
  assert.equal(fallbackRes.body.data.emailDispatched, false);
  assert.deepEqual(updatedStatus, { id: "inq_test0001", status: "failed" });

  // 4. Database failure propagates as encrypted 500
  contactDao.createInquiry = async () => {
    throw new Error("DB write error");
  };
  const dbErrRes = await sendEncryptedV1("/api/v1/contact", {
    fullName: "Guest User",
    email: "guest@example.com",
    subject: "General question",
    message: "Testing database failure handling.",
  });
  assert.equal(dbErrRes.status, 500);
  assert.equal(dbErrRes.body.success, false);
});

test("createContactRateLimiter blocks excessive inquiries with HTTP 429", async () => {
  const testApp = express();
  testApp.post(
    "/api/v1/contact",
    createContactRateLimiter({ windowMs: 60_000, limit: 2 }),
    (req, res) => res.status(201).json({ success: true }),
  );

  const r1 = await invokeApp(testApp, { method: "POST", url: "/api/v1/contact" });
  const r2 = await invokeApp(testApp, { method: "POST", url: "/api/v1/contact" });
  const r3 = await invokeApp(testApp, { method: "POST", url: "/api/v1/contact" });

  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  assert.equal(r3.status, 429);
  assert.equal(r3.body.success, false);
});
