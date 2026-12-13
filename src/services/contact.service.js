const contactDao = require('../daos/contact.dao');
const emailService = require('./email.service');

class ContactService {
  /**
   * Saves a Contact Us inquiry and dispatches notification email to support inbox.
   */
  async submitInquiry(data, context = {}) {
    const fullName = String(data.fullName || data.name || '').trim();
    const email = String(data.email || '').trim().toLowerCase();
    const subject = String(data.subject || '').trim();
    const message = String(data.message || '').trim();
    const userId = context.userId || null;
    const ipAddress = context.ipAddress || null;

    const { inquiryId, createdAt } = await contactDao.createInquiry({
      userId,
      fullName,
      email,
      subject,
      message,
      ipAddress,
    });

    const emailResult = await emailService.sendContactInquiryEmail({
      inquiryId,
      fullName,
      email,
      subject,
      message,
    });

    await contactDao
      .updateEmailStatus(inquiryId, emailResult.sent ? 'sent' : 'failed')
      .catch((err) => {
        console.warn('Could not update contact email status:', err.message);
      });

    return {
      inquiryId,
      fullName,
      email,
      subject,
      status: 'received',
      emailDispatched: emailResult.sent,
      createdAt,
    };
  }
}

module.exports = new ContactService();
