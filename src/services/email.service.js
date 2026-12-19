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
   * Sends password reset email with a 6-digit OTP.
   * @param {string} toEmail
   * @param {string} otp
   * @param {number} [expiresInMinutes]
   * @param {string} [fullName]
   */
  async sendPasswordResetOtpEmail(
    toEmail,
    otp,
    expiresInMinutes = config.passwordReset.expiresInMinutes,
    fullName = 'User'
  ) {
    const safeName = stripHeaderBreaks(fullName || 'User');

    if (config.nodeEnv !== 'production') {
      console.log(`\n======================================================`);
      console.log(`🔑 PASSWORD RESET OTP REQUEST FOR: ${toEmail}`);
      console.log(`🔢 OTP Code: ${otp}`);
      console.log(`⏳ Expires in: ${expiresInMinutes} minutes`);
      console.log(`======================================================\n`);
    }

    try {
      const transporter = await this.getTransporter();
      const info = await transporter.sendMail({
        from: config.smtp.from,
        to: toEmail,
        subject: 'Your Password Reset OTP - Vidhilikhit',
        text: [
          `Hello ${safeName},`,
          '',
          `Your Vidhilikhit password reset OTP is: ${otp}`,
          '',
          `This OTP will expire in ${expiresInMinutes} minutes. Do not share this code with anyone.`,
          '',
          'If you did not request a password reset, please ignore this email.',
        ].join('\n'),
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
            <h2 style="margin-bottom: 8px;">Password Reset OTP</h2>
            <p>Hello ${escapeHtml(safeName)},</p>
            <p>Use the 6-digit verification code below to reset your Vidhilikhit account password:</p>
            <div style="margin: 24px 0; text-align: center;">
              <span style="display: inline-block; padding: 14px 28px; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1e1b4b; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px;">${escapeHtml(otp)}</span>
            </div>
            <p>This OTP is valid for <strong>${escapeHtml(expiresInMinutes)} minutes</strong> and can only be used once.</p>
            <p style="color: #6b7280; font-size: 13px;">For your security, never share this OTP with anyone. If you did not request a password reset, you can safely ignore this email.</p>
          </div>
        `,
      });

      if (info && nodemailer.getTestMessageUrl && nodemailer.getTestMessageUrl(info)) {
        console.log('📬 Preview URL: %s', nodemailer.getTestMessageUrl(info));
      }
      return { sent: true };
    } catch (err) {
      console.warn('Email dispatch warning (continuing execution):', err.message);
      return { sent: false };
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

