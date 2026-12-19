const express = require('express');
const authController = require('../controllers/auth.controller');
const validate = require('../middlewares/validate.middleware');
const authenticate = require('../middlewares/auth.middleware');
const {
  googleLoginRateLimiter,
  forgotPasswordRateLimiter,
  otpVerifyRateLimiter,
} = require('../middlewares/rateLimit.middleware');
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  verifyResetOtpSchema,
  resetPasswordSchema,
  changePasswordSchema,
} = require('../validations/auth.validation');

const router = express.Router();

/**
 * @route   POST /api/v1/auth/register
 * @desc    Create new user account and birth profile
 * @access  Public
 */
router.post('/register', validate(registerSchema), authController.register);

/**
 * @route   POST /api/v1/auth/login
 * @desc    Authenticate user with email and password, return JWT
 * @access  Public
 */
router.post('/login', validate(loginSchema), authController.login);

/**
 * @route   POST /api/v1/auth/forgot-password
 * @desc    Initiate password recovery by sending a 6-digit OTP via email
 * @access  Public
 */
router.post('/forgot-password', forgotPasswordRateLimiter, validate(forgotPasswordSchema), authController.forgotPassword);

/**
 * @route   POST /api/v1/auth/verify-reset-otp
 * @desc    Verify 6-digit password reset OTP before showing new password screen
 * @access  Public
 */
router.post('/verify-reset-otp', otpVerifyRateLimiter, validate(verifyResetOtpSchema), authController.verifyResetOtp);

/**
 * @route   POST /api/v1/auth/reset-password
 * @desc    Reset password using email and 6-digit OTP
 * @access  Public
 */
router.post('/reset-password', otpVerifyRateLimiter, validate(resetPasswordSchema), authController.resetPassword);

/**
 * @route   POST /api/v1/auth/change-password
 * @desc    Change password for authenticated user
 * @access  Private (Requires Bearer Token)
 */
router.post('/change-password', authenticate, validate(changePasswordSchema), authController.changePassword);

/**
 * @route   GET /api/v1/auth/oauth/google
 * @desc    Initiate Google OAuth 2.0 redirect
 * @access  Public
 */
router.get('/oauth/google', authController.googleAuth);

/**
 * @route   GET /api/v1/auth/oauth/google/callback
 * @desc    Handle Google OAuth 2.0 authorization code callback
 * @access  Public
 */
router.get('/oauth/google/callback', authController.googleCallback);

/**
 * @route   POST /api/v1/auth/oauth/google/token
 * @desc    OAuth 2.0 token/profile login for SPA, mobile, and API testing
 * @access  Public
 */
router.post('/oauth/google/token', googleLoginRateLimiter, authController.googleTokenAuth);

/**
 * @route   GET /api/v1/auth/me
 * @desc    Fetch authenticated user details and active profile
 * @access  Private (Requires Bearer Token)
 */
router.get('/me', authenticate, authController.getMe);

module.exports = router;

