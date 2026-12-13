const express = require('express');
const contactController = require('../controllers/contact.controller');
const validate = require('../middlewares/validate.middleware');
const { contactRateLimiter } = require('../middlewares/rateLimit.middleware');
const { submitContactSchema } = require('../validations/contact.validation');
const { verifyToken } = require('../utils/token');

const router = express.Router();

function optionalAuthenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      req.user = verifyToken(token);
    } catch {
      // Allow public contact submission even if an expired/invalid token was sent
    }
  }
  next();
}

/**
 * @route   POST /api/v1/contact
 * @desc    Submit a Contact Us inquiry (Full Name, Email Address, Subject, Message)
 * @access  Public / Optional Bearer JWT
 */
router.post(
  '/',
  contactRateLimiter,
  optionalAuthenticate,
  validate(submitContactSchema),
  (req, res, next) => contactController.submitInquiry(req, res, next)
);

module.exports = router;
