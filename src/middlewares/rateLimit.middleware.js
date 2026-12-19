const { rateLimit } = require("express-rate-limit");

/**
 * Creates a rate limiter for Google OAuth login attempts.
 * @param {Object} [options] - Optional overrides for windowMs and limit.
 */
function createGoogleLoginRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || 15 * 60 * 1000,
    limit: options.limit || 20,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      return res.status(429).json({
        success: false,
        message: "Too many Google login attempts. Please try again later.",
        timestamp: new Date().toISOString(),
      });
    },
  });
}

const googleLoginRateLimiter = createGoogleLoginRateLimiter();

function createContactRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || 15 * 60 * 1000,
    limit: options.limit || 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      return res.status(429).json({
        success: false,
        message: "Too many contact inquiries submitted. Please try again later.",
        timestamp: new Date().toISOString(),
      });
    },
  });
}

const contactRateLimiter = createContactRateLimiter();

function createForgotPasswordRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || 15 * 60 * 1000,
    limit: options.limit || 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      return res.status(429).json({
        success: false,
        message: "Too many password reset OTP requests. Please try again later.",
        timestamp: new Date().toISOString(),
      });
    },
  });
}

const forgotPasswordRateLimiter = createForgotPasswordRateLimiter();

function createOtpVerifyRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || 15 * 60 * 1000,
    limit: options.limit || 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      return res.status(429).json({
        success: false,
        message: "Too many OTP verification attempts. Please try again later.",
        timestamp: new Date().toISOString(),
      });
    },
  });
}

const otpVerifyRateLimiter = createOtpVerifyRateLimiter();

module.exports = {
  createGoogleLoginRateLimiter,
  googleLoginRateLimiter,
  createContactRateLimiter,
  contactRateLimiter,
  createForgotPasswordRateLimiter,
  forgotPasswordRateLimiter,
  createOtpVerifyRateLimiter,
  otpVerifyRateLimiter,
};
