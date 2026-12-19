// Assumption: AuthController handles register, login, forgot-password, reset-password, and OAuth endpoints per spec.
const authService = require("../services/auth.service");
const { success } = require("../utils/response");

class AuthController {
  async register(req, res, next) {
    try {
      const result = await authService.register(req.body);
      return success(res, result, "User registered successfully", 201);
    } catch (err) {
      next(err);
    }
  }

  async login(req, res, next) {
    try {
      const { email, mobileNumber, mobile, phone, identifier, password } = req.body;
      const loginIdentifier = email || mobileNumber || mobile || phone || identifier;
      const result = await authService.login(loginIdentifier, password);
      return success(res, result, "Login successful", 200);
    } catch (err) {
      next(err);
    }
  }

  async forgotPassword(req, res, next) {
    try {
      const { email } = req.body;
      const result = await authService.forgotPassword(email);
      return success(res, result, result.message, 200);
    } catch (err) {
      next(err);
    }
  }

  async verifyResetOtp(req, res, next) {
    try {
      const { email, otp } = req.body;
      const result = await authService.verifyResetOtp(email, otp);
      return success(res, { verified: result.verified }, result.message, 200);
    } catch (err) {
      next(err);
    }
  }

  async resetPassword(req, res, next) {
    try {
      const { email, otp, newPassword } = req.body;
      const result = await authService.resetPassword(email, otp, newPassword);
      return success(res, null, result.message, 200);
    } catch (err) {
      next(err);
    }
  }

  async changePassword(req, res, next) {
    try {
      const { currentPassword, newPassword } = req.body;
      const result = await authService.changePassword(
        req.user.userId,
        currentPassword,
        newPassword,
      );
      return success(res, null, result.message, 200);
    } catch (err) {
      next(err);
    }
  }

  async googleAuth(req, res, next) {
    try {
      const authUrl = authService.getGoogleAuthUrl();
      if (
        req.headers.accept &&
        req.headers.accept.includes("application/json")
      ) {
        return success(res, { authUrl }, "Google OAuth authorization URL", 200);
      }
      return res.redirect(authUrl);
    } catch (err) {
      next(err);
    }
  }

  async googleCallback(req, res, next) {
    try {
      const { code } = req.query;
      if (!code) {
        return res
          .status(400)
          .json({ success: false, message: "Missing authorization code." });
      }

      const result = await authService.handleGoogleCallback(code);
      return success(res, result, "Google authentication successful.", 200);
    } catch (err) {
      next(err);
    }
  }

  async googleTokenAuth(req, res, next) {
    try {
      const idToken =
        req.body && typeof req.body.idToken === "string"
          ? req.body.idToken.trim()
          : "";

      if (!idToken) {
        return res.status(400).json({
          success: false,
          message: "A Google ID token is required.",
          timestamp: new Date().toISOString(),
        });
      }

      const result = await authService.loginWithGoogleIdToken(idToken);

      return success(res, result, "Google login successful", 200);
    } catch (err) {
      next(err);
    }
  }

  async getMe(req, res, next) {
    try {
      const userId = req.user.userId || req.user.id;
      const result = await authService.getMe(userId);
      return success(res, result, "User profile retrieved successfully", 200);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new AuthController();
