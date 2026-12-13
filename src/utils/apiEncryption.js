const crypto = require('crypto');
const config = require('../config/env');

let keyPair;

function getKeyPair() {
  if (keyPair) return keyPair;

  const configuredPrivateKey = config.apiEncryption.privateKey;
  if (configuredPrivateKey) {
    const privateKey = crypto.createPrivateKey(configuredPrivateKey.replace(/\\n/g, '\n'));
    keyPair = {
      privateKey,
      publicKey: crypto.createPublicKey(privateKey),
    };
    return keyPair;
  }

  if (config.nodeEnv === 'production') {
    throw new Error('API_ENCRYPTION_PRIVATE_KEY must be configured in production.');
  }

  keyPair = crypto.generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  keyPair.privateKey = crypto.createPrivateKey(keyPair.privateKey);
  keyPair.publicKey = crypto.createPublicKey(keyPair.publicKey);
  return keyPair;
}

function getPublicKeyPem() {
  return getKeyPair().publicKey.export({ type: 'spki', format: 'pem' });
}

function decodeBase64(value, expectedLength) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('Invalid base64 value.');
  }

  const decoded = Buffer.from(value, 'base64');
  if (decoded.toString('base64') !== value || (expectedLength && decoded.length !== expectedLength)) {
    throw new Error('Invalid base64 length or encoding.');
  }
  return decoded;
}

function decryptRequestPayload(envelope, key) {
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Encrypted request envelope is required.');
  }

  const iv = decodeBase64(envelope.iv, 12);
  const ciphertext = decodeBase64(envelope.ciphertext);
  const tag = decodeBase64(envelope.tag, 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function encryptResponsePayload(payload, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  return {
    iv: iv.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

module.exports = {
  decodeBase64,
  decryptRequestPayload,
  encryptResponsePayload,
  getKeyPair,
  getPublicKeyPem,
};
