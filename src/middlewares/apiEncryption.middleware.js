const crypto = require('crypto');
const {
  decodeBase64,
  decryptRequestPayload,
  encryptResponsePayload,
  getKeyPair,
} = require('../utils/apiEncryption');

function apiEncryptionMiddleware(req, res, next) {
  if (req.method === 'OPTIONS') return next();

  const wrappedKey = req.get('x-encrypted-key');
  if (!wrappedKey) {
    return res.status(400).json({
      success: false,
      message: 'Missing X-Encrypted-Key request header.',
    });
  }

  let key;
  try {
    const encryptedKey = decodeBase64(wrappedKey);
    key = crypto.privateDecrypt(
      {
        key: getKeyPair().privateKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      encryptedKey,
    );
    if (key.length !== 32) throw new Error('AES key must be 32 bytes.');
  } catch {
    return res.status(400).json({
      success: false,
      message: 'Invalid encrypted key.',
    });
  }

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    try {
      res.set('Content-Type', 'application/json');
      return originalJson(encryptResponsePayload(body, key));
    } catch {
      return originalJson({
        success: false,
        message: 'Could not encrypt API response.',
      });
    }
  };

  if (req.body && Object.keys(req.body).length > 0) {
    try {
      const plaintext = decryptRequestPayload(req.body, key);
      req.body = JSON.parse(plaintext);
    } catch {
      return res.status(400).json({
        success: false,
        message: 'Invalid encrypted request payload.',
      });
    }
  }

  req.encryptionKey = key;
  next();
}

module.exports = apiEncryptionMiddleware;
