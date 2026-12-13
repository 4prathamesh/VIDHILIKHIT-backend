const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const {
  getKeyPair,
  getPublicKeyPem,
  decryptRequestPayload,
  encryptResponsePayload,
} = require('../src/utils/apiEncryption');

function encryptRequest(payload, publicKey) {
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const wrappedKey = crypto.publicEncrypt(
    {
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    key,
  );
  return {
    key,
    wrappedKey: wrappedKey.toString('base64'),
    envelope: {
      iv: iv.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
    },
  };
}

test('hybrid API encryption round-trips requests and responses with per-request keys', () => {
  const publicKey = getPublicKeyPem();
  const pair = getKeyPair();
  const first = encryptRequest({ sample: 'request' }, publicKey);
  const unwrappedKey = crypto.privateDecrypt(
    {
      key: pair.privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    Buffer.from(first.wrappedKey, 'base64'),
  );
  assert.deepEqual(JSON.parse(decryptRequestPayload(first.envelope, unwrappedKey)), {
    sample: 'request',
  });

  const responseEnvelope = encryptResponsePayload({ success: true }, first.key);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    first.key,
    Buffer.from(responseEnvelope.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(responseEnvelope.tag, 'base64'));
  const response = Buffer.concat([
    decipher.update(Buffer.from(responseEnvelope.ciphertext, 'base64')),
    decipher.final(),
  ]);
  assert.deepEqual(JSON.parse(response.toString('utf8')), { success: true });

  const second = encryptRequest({ sample: 'another request' }, publicKey);
  assert.notDeepEqual(first.key, second.key);
});

test('AES-GCM rejects a modified request tag', () => {
  const encrypted = encryptRequest({ sample: 'tamper check' }, getPublicKeyPem());
  encrypted.envelope.tag = Buffer.alloc(16).toString('base64');
  assert.throws(() => decryptRequestPayload(encrypted.envelope, encrypted.key));
});
