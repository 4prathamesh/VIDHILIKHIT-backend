// Assumption: Tokens object contains accessToken (JWT 24h) and refreshToken (random 64-char hex or 7d JWT).
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config/env');

/**
 * Signs a JWT access token.
 * @param {Object} payload - User identification payload.
 * @returns {string} - Signed JWT token string.
 */
function signToken(payload) {
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
}

/**
 * Generates both accessToken and refreshToken matching the spec.
 * @param {Object} payload
 * @returns {{ accessToken: string, refreshToken: string }}
 */
function signTokens(payload) {
  const accessToken = jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
  const refreshToken = crypto.randomBytes(32).toString('hex');
  return { accessToken, refreshToken };
}

/**
 * Verifies a JWT token.
 * @param {string} token - The raw JWT token string.
 * @returns {Object} - Decoded payload.
 */
function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret);
}

/**
 * Generates a cryptographically strong random token (64 hex chars).
 * @returns {string}
 */
function generateRandomToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Computes the SHA-256 hash of a string.
 * @param {string} rawString
 * @returns {string}
 */
function hashString(rawString) {
  return crypto.createHash('sha256').update(rawString).digest('hex');
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 * @returns {string}
 */
function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Computes a keyed HMAC-SHA256 hash for a user-scoped OTP (64 hex chars).
 * @param {number|string} userId
 * @param {string} otp
 * @returns {string}
 */
function hashOtp(userId, otp) {
  return crypto
    .createHmac('sha256', config.jwt.secret)
    .update(`${userId}:${String(otp).trim()}`)
    .digest('hex');
}

/**
 * Constant-time comparison for equal-length hex digest strings.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = {
  signToken,
  signTokens,
  verifyToken,
  generateRandomToken,
  hashString,
  generateOtp,
  hashOtp,
  safeEqualHex,
};
