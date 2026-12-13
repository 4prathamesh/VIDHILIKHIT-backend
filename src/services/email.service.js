const nodemailer = require('nodemailer');
const config = require('../config/env');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

class EmailService {
  constructor() {
    this.transporter = null;
  }

  /**
   * Initializes or returns the nodemailer transporter.
   */
  async getTransporter() {
    if (this.transporter) return this.transporter;

    if (config.smtp.host && config.smtp.user && config.smtp.pass) {
      this.transporter = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        auth: {
          user: config.smtp.user,
          pass: config.smtp.pass,
        },
      });
    } else if (config.nodeEnv === 'production') {
      // Production SMTP configuration fallback if partial env vars are supplied
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT, 10) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    } else {
      // In development / test, create a fake ethereal test account or fallback to console
      try {
        const testAccount = await nodemailer.createTestAccount();
        this.transporter = nodemailer.createTransport({
          host: 'smtp.ethereal.email',
          port: 587,
          secure: false,
          auth: {
            user: testAccount.user,
            pass: testAccount.pass,
          },
        });
      } catch (e) {
        // Fallback dummy transport
        this.transporter = {
          sendMail: async (mailOptions) => {
            console.log('📧 [Mock Email Service] Email dispatch:', mailOptions);
            return { messageId: 'mock-email-id' };
          },
        };
      }
    }
    return this.transporter;
  }

  /**
   * Sends password reset email with the raw token.
   * @param {string} toEmail
   * @param {string} rawToken
   */
  async sendPasswordResetEmail(toEmail, rawToken) {
    const resetUrl = `${config.passwordReset.frontendUrl}/reset-password?token=${rawToken}`;

    console.log(`\n======================================================`);
    console.log(`🔑 PASSWORD RESET REQUEST FOR: ${toEmail}`);
    console.log(`🔗 Reset URL: ${resetUrl}`);
    console.log(`🎟️ Raw Reset Token: ${rawToken}`);
    console.log(`⏳ Expires in: ${config.passwordReset.expiresInMinutes} minutes`);
    console.log(`======================================================\n`);

    try {
      const transporter = await this.getTransporter();
      const info = await transporter.sendMail({
        from: '"Vidhilikhit Support" <no-reply@vidhilikhit.com>',
        to: toEmail,
        subject: 'Password Reset Request - Vidhilikhit',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2>Password Reset Request</h2>
            <p>You requested to reset your password. Click the link below or copy the token to reset your password:</p>
            <p><a href="${resetUrl}" style="display:inline-block;padding:10px 20px;background:#4F46E5;color:#fff;text-decoration:none;border-radius:5px;">Reset Password</a></p>
            <p>Or use this token directly in API requests:</p>
            <code>${rawToken}</code>
            <p>This token will expire in ${config.passwordReset.expiresInMinutes} minutes.</p>
            <p>If you did not request this, please ignore this email.</p>
          </div>
        `,
      });

      if (info && nodemailer.getTestMessageUrl && nodemailer.getTestMessageUrl(info)) {
        console.log('📬 Preview URL: %s', nodemailer.getTestMessageUrl(info));
      }
    } catch (err) {
      console.warn('Email dispatch warning (continuing execution):', err.message);
    }
  }

  /**
   * Dispatches a Contact Us inquiry email to the configured support inbox.
   * @param {{ inquiryId: string, fullName: string, email: string, subject: string, message: string }} inquiry
   * @returns {Promise<{ sent: boolean, previewUrl: string | null }>}
   */
  async sendContactInquiryEmail({ inquiryId, fullName, email, subject, message }) {
    const safeSubject = stripHeaderBreaks(subject);
    const safeEmail = stripHeaderBreaks(email);
    const safeName = stripHeaderBreaks(fullName);

    try {
      const transporter = await this.getTransporter();
      const info = await transporter.sendMail({
        from: config.smtp.from,
        to: config.smtp.contactReceiverEmail,
        replyTo: safeEmail,
        subject: `[Vidhilikhit Contact] ${safeSubject} (${inquiryId})`,
        text: [
          `Inquiry ID: ${inquiryId}`,
          `Full Name: ${safeName}`,
          `Email: ${safeEmail}`,
          `Subject: ${safeSubject}`,
          '',
          'Message:',
          message,
        ].join('\n'),
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937;">
            <h2 style="margin-bottom: 12px;">New Contact Inquiry (${escapeHtml(inquiryId)})</h2>
            <p><strong>Full Name:</strong> ${escapeHtml(safeName)}</p>
            <p><strong>Email Address:</strong> ${escapeHtml(safeEmail)}</p>
            <p><strong>Subject:</strong> ${escapeHtml(safeSubject)}</p>
            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
            <p><strong>Message:</strong></p>
            <div style="white-space: pre-wrap; background: #f9fafb; padding: 12px; border-radius: 6px;">${escapeHtml(message)}</div>
          </div>
        `,
      });

      const previewUrl =
        info && nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) || null : null;
      if (previewUrl) {
        console.log('📬 Contact Inquiry Preview URL: %s', previewUrl);
      }
      return { sent: true, previewUrl };
    } catch (err) {
      console.warn('Contact email dispatch warning:', err.message);
      return { sent: false, previewUrl: null };
    }
  }
}

module.exports = new EmailService();
module.exports.escapeHtml = escapeHtml;
module.exports.stripHeaderBreaks = stripHeaderBreaks;

