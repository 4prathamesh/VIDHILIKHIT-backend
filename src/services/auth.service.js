// Assumption: AuthService provides full spec compatibility while preserving backwards compatibility fields.
const bcrypt = require("bcryptjs");
const { OAuth2Client } = require("google-auth-library");
const userDao = require("../daos/user.dao");
const profileDao = require("../daos/profile.dao");
const passwordResetDao = require("../daos/passwordReset.dao");
const emailService = require("./email.service");
const {
  signToken,
  signTokens,
  generateOtp,
  hashOtp,
  safeEqualHex,
} = require("../utils/token");
const config = require("../config/env");

class AuthService {
  constructor() {
    this.googleOAuthClient = new OAuth2Client();
  }

  /**
   * Registers a new user and creates their default 'self' birth details profile.
   */
  async register(data) {
    const {
      fullName,
      email,
      password,
      gender = "male",
      dob = "1995-03-15",
      tob = "10:30:00",
      tobChoice = "exact",
      pob = "Mumbai, Maharashtra, India",
      latitude = 19.076,
      longitude = 72.8777,
      timeZone = "Asia/Kolkata",
      mobileNumber,
      termsAccepted,
      birthDetails = {},
    } = data;

    const effectiveFullName = fullName || data.name || "User";
    const effectiveMobile = mobileNumber || data.phone || data.mobile || null;
    const effectiveTimeZone = timeZone || data.timezone || "Asia/Kolkata";
    const effectiveTermsAccepted =
      termsAccepted !== undefined ? termsAccepted : data.terms_accepted;

    // Check if termsAccepted is explicitly rejected
    if (effectiveTermsAccepted === false) {
      const err = new Error(
        "Account creation rejected: Terms and conditions must be accepted.",
      );
      err.statusCode = 400;
      throw err;
    }

    // Check if email already registered
    const existing = await userDao.findByEmail(email);
    if (existing) {
      const err = new Error(
        "An account with this email address already exists.",
      );
      err.statusCode = 409;
      throw err;
    }

    const saltRounds = 12;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const effectiveDob = birthDetails.dob || dob;
    const effectiveTobChoice = birthDetails.tobChoice || tobChoice;
    const rawTob = birthDetails.tobTime || birthDetails.tob || tob;
    const effectiveTob = effectiveTobChoice === "not_sure" ? null : rawTob;
    const effectiveGender = birthDetails.gender || gender;
    const effectivePob = birthDetails.pob || pob;

    const userPayload = {
      fullName: effectiveFullName,
      email,
      mobileNumber: effectiveMobile,
      passwordHash,
      gender: effectiveGender,
      avatarUrl: `https://cdn.vidhilikhit.com/avatars/${gender === "female" ? "default_female.jpg" : "default_male.jpg"}`,
      termsAccepted: effectiveTermsAccepted !== false,
      authProvider: "local",
      providerId: null,
    };

    const profilePayload = {
      dob: effectiveDob,
      tob: effectiveTob || "12:00:00",
      tobChoice: effectiveTobChoice,
      gender: effectiveGender,
      pob: effectivePob,
      latitude: parseFloat(latitude) || 19.076,
      longitude: parseFloat(longitude) || 72.8777,
      timeZone: effectiveTimeZone,
    };

    const userId = await userDao.createUserWithProfile(
      userPayload,
      profilePayload,
    );
    const userProfile = await userDao.findUserWithProfileById(userId);

    const tokens = signTokens({
      userId: userProfile.id,
      publicId: userProfile.publicId,
      email: userProfile.email,
    });

    const isNotSure = effectiveTobChoice === "not_sure";
    const formattedDob =
      typeof userProfile.dob === "string"
        ? userProfile.dob.slice(0, 10)
        : userProfile.dob
          ? new Date(userProfile.dob).toISOString().slice(0, 10)
          : effectiveDob;

    return {
      user: {
        id: userProfile.publicId,
        fullName: userProfile.fullName,
        email: userProfile.email,
        gender: userProfile.gender,
        avatar: userProfile.avatar,
        mobileNumber: userProfile.mobileNumber,
        termsAccepted: Boolean(userProfile.termsAccepted),
        authProvider: userProfile.authProvider || "local",
        birthDetails: {
          dob: formattedDob,
          tob: isNotSure ? null : userProfile.tob,
          tobTime: isNotSure ? null : userProfile.tob,
          tobChoice: userProfile.tobChoice,
          gender: userProfile.gender,
          pob: userProfile.pob,
          latitude: Number(userProfile.latitude),
          longitude: Number(userProfile.longitude),
          timeZone: userProfile.timeZone || effectiveTimeZone,
        },
        activeProfileId: userProfile.activeProfileId,
      },
      tokens,
      token: tokens.accessToken,
    };
  }

  /**
   * Logs in a user with email or mobile number and password, returning tokens.
   */
  async login(identifierOrPayload, passwordArg) {
    let identifier = identifierOrPayload;
    let password = passwordArg;
    if (identifierOrPayload && typeof identifierOrPayload === "object") {
      identifier =
        identifierOrPayload.email ||
        identifierOrPayload.mobileNumber ||
        identifierOrPayload.mobile ||
        identifierOrPayload.phone ||
        identifierOrPayload.identifier;
      password = identifierOrPayload.password;
    }

    const cleanIdentifier = String(identifier || "").trim();
    const isEmail = cleanIdentifier.includes("@");
    const user = isEmail
      ? await userDao.findByEmail(cleanIdentifier)
      : await userDao.findByMobileNumber(cleanIdentifier);

    if (!user) {
      const err = new Error("Invalid email or password.");
      err.statusCode = 401;
      throw err;
    }

    if (!user.password_hash) {
      const err = new Error(
        `This account was created using ${user.auth_provider}. Please sign in with ${user.auth_provider}.`,
      );
      err.statusCode = 400;
      throw err;
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      const err = new Error("Invalid email or password.");
      err.statusCode = 401;
      throw err;
    }

    const fullProfile = await userDao.findUserWithProfileById(user.id);
    const tokens = signTokens({
      userId: user.id,
      publicId: user.publicId,
      email: user.email,
    });

    return {
      user: {
        id: fullProfile.publicId,
        fullName: fullProfile.fullName,
        email: fullProfile.email,
        gender: fullProfile.gender,
        avatar: fullProfile.avatar,
        mobileNumber: fullProfile.mobileNumber,
        authProvider: fullProfile.authProvider || "local",
        termsAccepted: Boolean(fullProfile.termsAccepted),
        activeProfileId: fullProfile.activeProfileId,
        birthDetails: {
          dob: fullProfile.dob,
          tob: fullProfile.tobChoice === "not_sure" ? null : fullProfile.tob,
          tobTime:
            fullProfile.tobChoice === "not_sure" ? null : fullProfile.tob,
          tobChoice: fullProfile.tobChoice,
          gender: fullProfile.gender,
          pob: fullProfile.pob,
        },
      },
      tokens,
      token: tokens.accessToken,
    };
  }

  /**
   * Initiates password recovery by sending a 6-digit OTP to email.
   */
  async forgotPassword(email) {
    const cleanEmail = String(email || "").toLowerCase().trim();
    const user = await userDao.findByEmail(cleanEmail);
    const genericMessage =
      "If the provided email is registered, a 6-digit password reset OTP has been sent to your email.";

    if (!user) {
      return {
        message: genericMessage,
      };
    }

    const otp = generateOtp();
    const otpHash = hashOtp(user.id, otp);
    const expiresInMinutes = config.passwordReset.expiresInMinutes;

    await passwordResetDao.createResetOtp(user.id, otpHash, expiresInMinutes);

    emailService
      .sendPasswordResetOtpEmail(
        user.email,
        otp,
        expiresInMinutes,
        user.fullName,
      )
      .catch((err) => {
        console.warn("Email dispatch warning:", err.message);
      });

    const responseData = {
      message: genericMessage,
      expiresInMinutes,
    };

    if (config.nodeEnv !== "production") {
      responseData.devDebug = {
        otp,
        expiresInMinutes,
      };
    }

    return responseData;
  }

  /**
   * Validates the latest active OTP for an email without consuming it.
   */
  async _validateActiveOtp(email, otp) {
    const invalidError = () => {
      const err = new Error("Invalid or expired OTP.");
      err.statusCode = 400;
      return err;
    };

    const cleanEmail = String(email || "").toLowerCase().trim();
    const user = await userDao.findByEmail(cleanEmail);
    if (!user) {
      throw invalidError();
    }

    const maxAttempts = config.passwordReset.maxAttempts;
    const activeRecord = await passwordResetDao.findLatestActiveByUserId(user.id);
    if (!activeRecord || activeRecord.attempts >= maxAttempts) {
      throw invalidError();
    }

    const providedHash = hashOtp(user.id, otp);
    if (!safeEqualHex(activeRecord.token_hash, providedHash)) {
      await passwordResetDao.recordFailedAttempt(activeRecord.id, maxAttempts);
      throw invalidError();
    }

    return { user, activeRecord };
  }

  /**
   * Checks whether the submitted 6-digit OTP is valid (for multi-step mobile UX).
   */
  async verifyResetOtp(email, otp) {
    await this._validateActiveOtp(email, otp);
    return {
      verified: true,
      message: "OTP verified successfully.",
    };
  }

  /**
   * Resets password using a verified 6-digit email OTP.
   */
  async resetPassword(email, otp, newPassword) {
    const { user, activeRecord } = await this._validateActiveOtp(email, otp);

    const saltRounds = 12;
    const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);

    await passwordResetDao.consumeOtpAndUpdatePassword(
      user.id,
      newPasswordHash,
      activeRecord.id,
    );

    return {
      message:
        "Password has been reset successfully. You may now log in with your new password.",
    };
  }

  /**
   * Changes the password for an authenticated local user after verifying their current password.
   */
  async changePassword(userId, currentPassword, newPassword) {
    const user = await userDao.findByIdWithPassword(userId);
    if (!user) {
      const err = new Error("User not found.");
      err.statusCode = 404;
      throw err;
    }

    if (!user.password_hash) {
      const err = new Error(
        `This account was created using ${user.authProvider || "an external provider"} and does not have a local password to change.`,
      );
      err.statusCode = 400;
      throw err;
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isMatch) {
      const err = new Error("Current password is incorrect.");
      err.statusCode = 401;
      throw err;
    }

    const isSamePassword = await bcrypt.compare(newPassword, user.password_hash);
    if (isSamePassword) {
      const err = new Error(
        "New password must be different from current password.",
      );
      err.statusCode = 422;
      throw err;
    }

    const saltRounds = 12;
    const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);
    await userDao.updatePassword(user.id, newPasswordHash);

    return {
      message: "Password changed successfully.",
    };
  }

  /**
   * Generates Google OAuth consent screen redirect URL.
   */
  getGoogleAuthUrl() {
    if (!config.oauth.google.clientId || !config.oauth.google.clientSecret) {
      const err = new Error(
        "Google OAuth credentials are not configured in environment variables.",
      );
      err.statusCode = 500;
      throw err;
    }

    const rootUrl = "https://accounts.google.com/o/oauth2/v2/auth";
    const options = {
      redirect_uri: config.oauth.google.redirectUri,
      client_id: config.oauth.google.clientId,
      access_type: "offline",
      response_type: "code",
      prompt: "consent",
      scope: [
        "https://www.googleapis.com/auth/userinfo.profile",
        "https://www.googleapis.com/auth/userinfo.email",
      ].join(" "),
    };

    const qs = new URLSearchParams(options);
    return `${rootUrl}?${qs.toString()}`;
  }

  /**
   * Handles Google OAuth callback code exchange.
   */
  async handleGoogleCallback(code) {
    if (!config.oauth.google.clientId || !config.oauth.google.clientSecret) {
      const err = new Error(
        "Google OAuth credentials are not configured in environment variables.",
      );
      err.statusCode = 500;
      throw err;
    }

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.oauth.google.clientId,
        client_secret: config.oauth.google.clientSecret,
        redirect_uri: config.oauth.google.redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok) {
      const err = new Error(
        tokenData.error_description || "Failed to exchange authorization code.",
      );
      err.statusCode = 400;
      throw err;
    }

    const userResponse = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      },
    );

    const googleUser = await userResponse.json();
    if (!userResponse.ok || googleUser.verified_email !== true) {
      const err = new Error("Failed to fetch user profile from Google.");
      err.statusCode = 400;
      throw err;
    }

    return await this._processOAuthUser({
      provider: "google",
      providerId: googleUser.id,
      email: googleUser.email,
      emailVerified: googleUser.verified_email === true,
      name: googleUser.name || "Google User",
      profileImage: googleUser.picture || null,
    });
  }

  getAllowedGoogleClientIds() {
    const raw = [
      config.oauth.google.clientId,
      config.oauth.google.androidClientId,
      config.oauth.google.iosClientId,
      ...(config.oauth.google.allowedClientIds || []),
    ];

    return [
      ...new Set(
        raw
          .flatMap((value) => String(value || "").split(","))
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    ];
  }

  async verifyGoogleIdToken(idToken) {
    const allowedClientIds = this.getAllowedGoogleClientIds();
    if (allowedClientIds.length === 0) {
      const err = new Error(
        "Google OAuth client ID is not configured in environment variables.",
      );
      err.statusCode = 500;
      throw err;
    }

    if (typeof idToken !== "string" || !idToken.trim()) {
      const err = new Error("A Google ID token is required.");
      err.statusCode = 400;
      throw err;
    }

    let payload;
    try {
      const ticket = await this.googleOAuthClient.verifyIdToken({
        idToken: idToken.trim(),
        audience:
          allowedClientIds.length === 1
            ? allowedClientIds[0]
            : allowedClientIds,
      });
      payload = ticket && typeof ticket.getPayload === "function"
        ? ticket.getPayload()
        : null;
    } catch {
      const err = new Error(
        "Google ID token is invalid or its email is not verified.",
      );
      err.statusCode = 401;
      throw err;
    }

    const validIssuers = ["accounts.google.com", "https://accounts.google.com"];
    const tokenExpiry = Number(payload?.exp);

    if (
      !payload ||
      !allowedClientIds.includes(payload.aud) ||
      !validIssuers.includes(payload.iss) ||
      !payload.sub ||
      !payload.email ||
      !["true", true].includes(payload.email_verified) ||
      !Number.isFinite(tokenExpiry) ||
      tokenExpiry <= Math.floor(Date.now() / 1000)
    ) {
      const err = new Error(
        "Google ID token is invalid or its email is not verified.",
      );
      err.statusCode = 401;
      throw err;
    }

    return {
      provider: "google",
      providerId: payload.sub,
      email: payload.email.toLowerCase().trim(),
      emailVerified: true,
      name: payload.name || payload.given_name || "Google User",
      profileImage: payload.picture || null,
    };
  }

  async loginWithGoogleIdToken(idToken) {
    const profile = await this.verifyGoogleIdToken(idToken);
    return await this._processOAuthUser(profile);
  }

  /**
   * Internal helper to find or create an OAuth user and issue tokens.
   */
  async _processOAuthUser({
    provider,
    providerId,
    email,
    name,
    profileImage = null,
    emailVerified = true,
  }) {
    if (!emailVerified) {
      const err = new Error(
        "Google ID token is invalid or its email is not verified.",
      );
      err.statusCode = 401;
      throw err;
    }

    let user = await userDao.findByProvider(provider, providerId);

    if (!user) {
      const existingByEmail = await userDao.findByEmail(email);
      if (existingByEmail) {
        const hasDifferentProviderId =
          Boolean(existingByEmail.providerId) &&
          existingByEmail.providerId !== providerId;
        const hasDifferentProvider =
          Boolean(existingByEmail.authProvider) &&
          existingByEmail.authProvider !== "local" &&
          existingByEmail.authProvider !== provider;

        if (hasDifferentProviderId || hasDifferentProvider) {
          const err = new Error(
            "An account with this email is already linked to another login provider.",
          );
          err.statusCode = 409;
          throw err;
        }

        const linked = await userDao.linkOAuthProvider(
          existingByEmail.id,
          provider,
          providerId,
          profileImage,
        );
        if (!linked) {
          const err = new Error(
            "Could not safely link Google account to existing user.",
          );
          err.statusCode = 409;
          throw err;
        }
        user = existingByEmail;
      } else {
        const newUserId = await userDao.createUserWithProfile(
          {
            fullName: name || "OAuth User",
            email,
            mobileNumber: null,
            passwordHash: null,
            avatarUrl: profileImage || undefined,
            termsAccepted: true,
            authProvider: provider,
            providerId,
          },
          {
            tobChoice: "exact",
            tob: "12:00:00",
          },
        );
        user = await userDao.findById(newUserId);
      }
    }

    const fullProfile = await userDao.findUserWithProfileById(user.id);
    if (!fullProfile) {
      const err = new Error("Authenticated user profile could not be loaded.");
      err.statusCode = 500;
      throw err;
    }

    const tokens = signTokens({
      userId: user.id,
      publicId: user.publicId,
      email: user.email,
    });

    return {
      user: {
        id: fullProfile.publicId,
        fullName: fullProfile.fullName,
        name: fullProfile.fullName,
        email: fullProfile.email,
        profileImage: fullProfile.avatar,
        avatar: fullProfile.avatar,
        gender: fullProfile.gender,
        activeProfileId: fullProfile.activeProfileId,
        authProvider: fullProfile.authProvider || provider,
        provider: fullProfile.authProvider || provider,
        termsAccepted: Boolean(fullProfile.termsAccepted),
      },
      tokens,
      token: tokens.accessToken,
      accessToken: tokens.accessToken,
    };
  }

  /**
   * Retrieves current authenticated user profile and their active profile.
   */
  async getMe(userId) {
    const user = await userDao.findUserWithProfileById(userId);
    if (!user) {
      const err = new Error("User not found.");
      err.statusCode = 404;
      throw err;
    }

    const activeProfile = await profileDao.getActiveProfile(userId);

    return {
      user: {
        id: user.publicId,
        fullName: user.fullName,
        email: user.email,
        gender: user.gender,
        avatar: user.avatar,
        mobileNumber: user.mobileNumber,
        authProvider: user.authProvider || "local",
        termsAccepted: Boolean(user.termsAccepted),
        activeProfileId:
          user.activeProfileId ||
          (activeProfile ? activeProfile.publicId : null),
        createdAt: user.createdAt,
      },
      activeProfile: activeProfile
        ? {
            id: activeProfile.publicId,
            name: activeProfile.name,
            relationship: activeProfile.relationship,
            gender: activeProfile.gender,
            dob: activeProfile.dob,
            tob:
              activeProfile.tobChoice === "not_sure" ? null : activeProfile.tob,
            tobChoice: activeProfile.tobChoice,
            pob: activeProfile.pob,
            latitude: Number(activeProfile.latitude),
            longitude: Number(activeProfile.longitude),
            timeZone: activeProfile.timeZone,
            avatarUrl: activeProfile.avatarUrl,
          }
        : null,
    };
  }
}

module.exports = new AuthService();
