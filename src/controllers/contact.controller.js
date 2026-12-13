const contactService = require('../services/contact.service');
const { success } = require('../utils/response');

class ContactController {
  async submitInquiry(req, res, next) {
    try {
      const result = await contactService.submitInquiry(req.body, {
        userId: req.user?.userId || null,
        ipAddress: req.ip || null,
      });

      return success(
        res,
        result,
        'Your inquiry has been submitted successfully. Our team will get back to you soon.',
        201
      );
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ContactController();
