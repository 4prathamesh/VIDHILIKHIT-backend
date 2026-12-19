const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

module.exports = {
  port: parseInt(process.env.PORT, 10) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME || 'vidhilikhit_db',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'vidhilikhit_jwt_secret_default_key',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
  },
  passwordReset: {
    expiresInMinutes: parseInt(process.env.PASSWORD_RESET_OTP_EXPIRES_MINUTES || process.env.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES, 10) || 10,
    maxAttempts: parseInt(process.env.PASSWORD_RESET_OTP_MAX_ATTEMPTS, 10) || 5,
    frontendUrl: process.env.APP_FRONTEND_URL || 'http://localhost:3000',
  },
  oauth: {
    google: {
      clientId: process.env.GOOGLE_WEB_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '',
      get webClientId() {
        return this.clientId;
      },
      androidClientId: process.env.GOOGLE_ANDROID_CLIENT_ID || '',
      iosClientId: process.env.GOOGLE_IOS_CLIENT_ID || '',
      allowedClientIds: (process.env.GOOGLE_ALLOWED_CLIENT_IDS || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:5000/api/v1/auth/oauth/google/callback',
    },
  },
  apiEncryption: {
    privateKey: process.env.API_ENCRYPTION_PRIVATE_KEY || '',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || '"Vidhilikhit Support" <official@vidhilikhit.net>',
    contactReceiverEmail: process.env.CONTACT_RECEIVER_EMAIL || 'official@vidhilikhit.net',
  },
};

