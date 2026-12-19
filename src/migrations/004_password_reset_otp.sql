-- Migration: 004_password_reset_otp.sql
-- Description: Track failed OTP verification attempts for brute-force protection on 6-digit password reset OTPs

ALTER TABLE password_resets
  ADD COLUMN IF NOT EXISTS attempts INT NOT NULL DEFAULT 0 AFTER is_used;
