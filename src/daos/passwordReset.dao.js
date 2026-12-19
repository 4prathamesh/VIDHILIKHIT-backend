const { query, withTransaction } = require('../config/db');

class PasswordResetDao {
  /**
   * Invalidates all unused password reset OTPs for a user before issuing a new one.
   * @param {number|string} userId
   */
  async invalidateActiveOtps(userId) {
    await query(
      `UPDATE password_resets SET is_used = 1 WHERE user_id = ? AND is_used = 0`,
      [userId]
    );
  }

  /**
   * Replaces any active OTP for the user and stores the new hashed OTP with expiration.
   * @param {number|string} userId
   * @param {string} otpHash
   * @param {number} expiresInMinutes
   */
  async createResetOtp(userId, otpHash, expiresInMinutes = 10) {
    return await withTransaction(async (conn) => {
      await conn.query(
        `UPDATE password_resets SET is_used = 1 WHERE user_id = ? AND is_used = 0`,
        [userId]
      );
      await conn.query(
        `INSERT INTO password_resets (user_id, token_hash, expires_at, is_used, attempts)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), 0, 0)`,
        [userId, otpHash, expiresInMinutes]
      );
    });
  }

  /**
   * Finds the latest active (unexpired and unused) OTP record for a user.
   * @param {number|string} userId
   * @returns {Promise<Object|null>}
   */
  async findLatestActiveByUserId(userId) {
    const rows = await query(
      `SELECT id, user_id, token_hash, expires_at, is_used, attempts, created_at
       FROM password_resets
       WHERE user_id = ?
         AND is_used = 0
         AND expires_at > NOW()
       ORDER BY id DESC
       LIMIT 1`,
      [userId]
    );
    return rows[0] || null;
  }

  /**
   * Increments failed verification attempts and invalidates the OTP once maxAttempts is reached.
   * @param {number|string} id
   * @param {number} maxAttempts
   */
  async recordFailedAttempt(id, maxAttempts = 5) {
    await query(
      `UPDATE password_resets
       SET attempts = attempts + 1,
           is_used = CASE WHEN attempts + 1 >= ? THEN 1 ELSE is_used END
       WHERE id = ?`,
      [maxAttempts, id]
    );
  }

  /**
   * In a transaction, updates the user's password and marks the OTP record as used.
   * @param {number|string} userId
   * @param {string} newPasswordHash
   * @param {number|string} tokenId
   */
  async consumeOtpAndUpdatePassword(userId, newPasswordHash, tokenId) {
    return await withTransaction(async (conn) => {
      await conn.query(
        `UPDATE users SET password_hash = ? WHERE id = ?`,
        [newPasswordHash, userId]
      );

      await conn.query(
        `UPDATE password_resets SET is_used = 1 WHERE (user_id = ? AND is_used = 0) OR id = ?`,
        [userId, tokenId]
      );
    });
  }
}

module.exports = new PasswordResetDao();
