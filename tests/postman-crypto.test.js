const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const vm = require("node:vm");
const {
  SHARED_CRYPTO_HELPERS,
  RSA_OAEP_HELPERS,
} = require("../src/scripts/postmanCrypto");
const {
  getKeyPair,
  getPublicKeyPem,
  decryptRequestPayload,
  encryptResponsePayload,
} = require("../src/utils/apiEncryption");

function createCryptoJsSandboxShim() {
  function toBuf(wa) {
    const out = Buffer.alloc(wa.sigBytes);
    for (let i = 0; i < wa.sigBytes; i++) {
      out[i] = (wa.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
    }
    return out;
  }
  function toWa(buf) {
    const words = [];
    for (let i = 0; i < buf.length; i += 4) {
      words.push(
        ((buf[i] || 0) << 24) |
          ((buf[i + 1] || 0) << 16) |
          ((buf[i + 2] || 0) << 8) |
          (buf[i + 3] || 0),
      );
    }
    return { words, sigBytes: buf.length };
  }

  return {
    mode: { ECB: "ECB" },
    pad: { NoPadding: "NoPadding" },
    lib: {
      WordArray: {
        create: (words, sigBytes) => ({ words, sigBytes }),
        random: (n) => toWa(crypto.randomBytes(n)),
      },
    },
    SHA256: (wa) => toWa(crypto.createHash("sha256").update(toBuf(wa)).digest()),
    AES: {
      encrypt: (blockWa, keyWa) => {
        const cipher = crypto.createCipheriv("aes-256-ecb", toBuf(keyWa), null);
        cipher.setAutoPadding(false);
        const encrypted = Buffer.concat([cipher.update(toBuf(blockWa)), cipher.final()]);
        return { ciphertext: toWa(encrypted) };
      },
    },
  };
}

test("Postman pure-JS RSA-OAEP-256 and AES-256-GCM interoperate with backend apiEncryption", () => {
  const ctx = vm.createContext({
    CryptoJS: createCryptoJsSandboxShim(),
    BigInt,
    Uint8Array,
    Math,
    JSON,
    String,
    Error,
    Number,
    parseInt,
    encodeURIComponent,
    decodeURIComponent,
    escape,
    unescape,
    btoa: (bin) => Buffer.from(bin, "binary").toString("base64"),
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
  });

  vm.runInContext(
    `${SHARED_CRYPTO_HELPERS}\n${RSA_OAEP_HELPERS}\n` +
      `this.wrapAndEncrypt = function(pem, payloadObj) {
        var aesKey = wordArrayToBytes(CryptoJS.lib.WordArray.random(32));
        var iv = wordArrayToBytes(CryptoJS.lib.WordArray.random(12));
        var wrapped = rsaOaepSha256Encrypt(pem, aesKey);
        var env = aes256GcmEncrypt(aesKey, iv, utf8Encode(JSON.stringify(payloadObj)));
        return { aesKeyHex: bytesToHex(aesKey), wrappedB64: bytesToBase64(wrapped), envelope: env };
      };
      this.decryptResp = function(aesKeyHex, envelope) {
        var bytes = aes256GcmDecrypt(hexToBytes(aesKeyHex), envelope);
        return JSON.parse(utf8Decode(bytes));
      };`,
    ctx,
  );

  const pem = getPublicKeyPem();
  const samplePayload = {
    fullName: "आर्यन शर्मा / Aarav",
    idToken: "sample-google-token",
    nested: { dob: "1995-08-25", numbers: [1, 2, 3] },
  };

  const clientOut = ctx.wrapAndEncrypt(pem, samplePayload);

  // Backend unwraps AES key with RSA-OAEP-256 and decrypts payload with AES-256-GCM
  const unwrappedKey = crypto.privateDecrypt(
    {
      key: getKeyPair().privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    Buffer.from(clientOut.wrappedB64, "base64"),
  );
  assert.equal(unwrappedKey.length, 32);

  const decryptedReq = JSON.parse(decryptRequestPayload(clientOut.envelope, unwrappedKey));
  assert.deepEqual(decryptedReq, samplePayload);

  // Backend encrypts response with AES-256-GCM; Postman script decrypts and verifies auth tag
  const serverResp = { success: true, message: "Login successful", unicode: "मराठी ✓" };
  const serverEnv = encryptResponsePayload(serverResp, unwrappedKey);
  const clientResp = ctx.decryptResp(clientOut.aesKeyHex, serverEnv);
  assert.deepEqual(clientResp, serverResp);

  // Tampered tag must be rejected
  const tampered = { ...serverEnv, tag: Buffer.alloc(16).toString("base64") };
  assert.throws(() => ctx.decryptResp(clientOut.aesKeyHex, tampered), /tag mismatch/);
});
