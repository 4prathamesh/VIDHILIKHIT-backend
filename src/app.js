const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const routes = require("./routes");
const errorHandler = require("./middlewares/errorHandler.middleware");
const i18nMiddleware = require("./middlewares/i18n.middleware");
const apiEncryptionMiddleware = require("./middlewares/apiEncryption.middleware");
const { googleLoginRateLimiter } = require("./middlewares/rateLimit.middleware");
const authController = require("./controllers/auth.controller");
const { getPublicKeyPem } = require("./utils/apiEncryption");
const { error } = require("./utils/response");

const app = express();
app.set("trust proxy", 1);

// Security and utility middlewares
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Root route
app.get("/", (req, res) => {
  res.json({
    message: "Welcome to Vidhilikhit Birth Details API",
    docs: "/api/v1/health",
  });
});

// Backward compatibility & convenience URL rewrite for requests without /api/v1 prefix
app.use((req, res, next) => {
  if (
    !req.url.startsWith("/api/v1") &&
    (req.url.startsWith("/auth") ||
      req.url.startsWith("/me") ||
      req.url.startsWith("/profiles") ||
      req.url.startsWith("/home") ||
      req.url.startsWith("/kundali") ||
      req.url.startsWith("/matchmaking") ||
      req.url.startsWith("/guidance") ||
      req.url.startsWith("/reports") ||
      req.url.startsWith("/numerology") ||
      req.url.startsWith("/i18n") ||
      req.url.startsWith("/bot") ||
      req.url.startsWith("/locations") ||
      req.url.startsWith("/contact") ||
      req.url.startsWith("/users"))
  ) {
    req.url = "/api/v1" + req.url;
  }
  next();
});

// Public key bootstrap endpoint; all other v1 JSON APIs use encrypted envelopes.
app.get("/api/v1/encryption/public-key", (req, res, next) => {
  try {
    return res.json({
      success: true,
      data: {
        algorithm: "AES-256-GCM",
        keyWrapping: "RSA-OAEP-256",
        publicKey: getPublicKeyPem(),
      },
    });
  } catch (err) {
    return next(err);
  }
});

app.use("/api/v1", apiEncryptionMiddleware);
app.use(i18nMiddleware);

// Native mobile Google ID token authentication endpoint (supports plain JSON and optional AES-256 envelope)
app.post(
  "/api/auth/google",
  (req, res, next) => {
    if (req.get("x-encrypted-key")) {
      return apiEncryptionMiddleware(req, res, next);
    }
    return next();
  },
  googleLoginRateLimiter,
  authController.googleTokenAuth,
);

// API v1 routes
app.use("/api/v1", routes);

// Handle 404 for unknown endpoints
app.use((req, res) => {
  return error(
    res,
    `Endpoint not found: ${req.method} ${req.originalUrl}`,
    null,
    404,
  );
});

// Centralized error handling
app.use(errorHandler);

module.exports = app;
