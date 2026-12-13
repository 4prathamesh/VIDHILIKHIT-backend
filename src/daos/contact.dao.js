const crypto = require('crypto');
const { query } = require('../config/db');

class ContactDao {
  generateInquiryId() {
    return `inq_${crypto.randomBytes(4).toString('hex')}`;
  }

  /**
   * Inserts a new Contact Us inquiry into contact_inquiries.
   */
  async createInquiry({ userId = null, fullName, email, subject, message, ipAddress = null }) {
    const inquiryId = this.generateInquiryId();
    await query(
      `INSERT INTO contact_inquiries
       (inquiry_id, user_id, full_name, email, subject, message, email_status, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [inquiryId, userId, fullName, email, subject, message, ipAddress]
    );
    return {
      inquiryId,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Updates email dispatch status for an inquiry.
   */
  async updateEmailStatus(inquiryId, status) {
    await query(
      `UPDATE contact_inquiries SET email_status = ? WHERE inquiry_id = ?`,
      [status, inquiryId]
    );
  }
}

module.exports = new ContactDao();
