# Vidhilikhit Mobile App — Auth Integration Guide (React Native)

This guide covers all authentication APIs needed by the **React Native** mobile app:
1. **API Payload Encryption** (required for all `/api/v1/*` endpoints)
2. **Login with Google** (`POST /api/auth/google`)
3. **Forgot Password — 6-Digit Email OTP Flow** (`forgot-password` → `verify-reset-otp` → `reset-password`)
4. **Change Password** (logged-in user: `POST /api/v1/auth/change-password`)

---

## Base URL & General Rules

| Environment | Base URL |
|---|---|
| Local Testing (Android Emulator) | `http://10.0.2.2:5000` |
| Production / Server | `https://<YOUR_API_DOMAIN>` *(replace with live domain)* |

**Standard Response Envelope:**
```json
{
  "success": true,
  "message": "...",
  "data": {},
  "timestamp": "2026-12-19T15:20:08.938Z"
}
```

**Authentication Header (for private endpoints):**
```
Authorization: Bearer <data.tokens.accessToken>
```

**Standard Error Status Codes:**
- `400` — Business rule / invalid OTP / missing header / malformed JSON
- `401` — Missing/expired JWT, wrong password, or invalid Google ID token
- `404` — Resource / user not found
- `409` — Conflict (e.g., email already linked to another login provider)
- `422` — Validation error (includes `errors: [{ field, message }]`)
- `429` — Rate limit exceeded

---

## 1. API Payload Encryption (Required for `/api/v1/*`)

Every **`/api/v1/*`** endpoint **requires encrypted requests and returns encrypted responses**, except:
- `GET /api/v1/encryption/public-key` (public handshake)
- `POST /api/auth/google` (accepts **plain JSON** *or* optional encrypted envelope)

### How it works
1. Fetch the backend's RSA public key once from `GET /api/v1/encryption/public-key` (cache until rotation; re-fetch if decryption fails):
   ```json
   {
     "success": true,
     "data": {
       "algorithm": "AES-256-GCM",
       "keyWrapping": "RSA-OAEP-256",
       "publicKey": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----\n"
     }
   }
   ```
2. For **every API call**, generate a **fresh random 32-byte AES key** (never reuse across requests).
3. Wrap the AES key using the RSA public key with **RSA-OAEP (SHA-256)** and send it base64-encoded in header:
   ```
   X-Encrypted-Key: <base64-wrapped-aes-key>
   ```
4. For requests with a JSON body, encrypt the UTF-8 JSON string using **AES-256-GCM** with a fresh **12-byte IV** and **16-byte authentication tag**, and send:
   ```json
   {
     "iv": "<base64-12-byte-iv>",
     "ciphertext": "<base64-ciphertext-without-tag>",
     "tag": "<base64-16-byte-auth-tag>"
   }
   ```
5. The response body uses the **same `{ iv, ciphertext, tag }` envelope** — decrypt it using that same request's AES key.
   *(Errors that happen before the key can be unwrapped, like missing `X-Encrypted-Key`, are returned as plaintext JSON.)*
6. For `GET` / `HEAD` requests, omit the body but still send `X-Encrypted-Key`.

### React Native Library Recommendation
React Native does **not** ship Web Crypto (`crypto.subtle`) by default. Use native crypto libraries (e.g., `react-native-quick-crypto` or `node-forge` for RSA-OAEP-SHA256 + AES-256-GCM, and verify 12-byte IV & 16-byte auth tag compatibility against the backend). Always use **HTTPS** in production alongside payload encryption.

---

## 2. Login with Google

### Recommended Library
- **Bare React Native / Expo Dev Client (EAS Build):** `@react-native-google-signin/google-signin`
  *(Note: does not work inside Expo Go.)*

### Public Client ID (Safe for Mobile App)
```js
webClientId: '831901723672-vs38v6lll5vrr0hnsgndeljoe0vi6kil.apps.googleusercontent.com',
```
> **Important:**
> - Always pass **`webClientId`** (the **Web** OAuth Client ID — *not* the Android Client ID) so Google returns an `idToken` that the backend can verify.
> - **Never** put `GOOGLE_CLIENT_SECRET` in the mobile app.
> - For Android release builds, share the **release keystore SHA-1** and **Google Play App Signing SHA-1** with the backend team so they can register Android OAuth clients in Google Cloud Console.

### Endpoint
- **Primary (plain JSON or optional encryption):** `POST /api/auth/google`
- **Encrypted-only alternative:** `POST /api/v1/auth/oauth/google/token`
- **Access:** Public
- **Rate limit:** 20 requests / 15 minutes per IP

### Request Body
```json
{
  "idToken": "<google_id_token_from_sdk>"
}
```
*(Send the **`idToken`**, NOT the Google `accessToken`.)*

### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Google login successful",
  "data": {
    "user": {
      "id": "usr_8dc133eb",
      "fullName": "SOHAM SOLAT",
      "name": "SOHAM SOLAT",
      "email": "sohamsolat@gmail.com",
      "profileImage": "https://lh3.googleusercontent.com/...",
      "avatar": "https://lh3.googleusercontent.com/...",
      "gender": "male",
      "activeProfileId": "prof_ba9b28dd",
      "authProvider": "google",
      "provider": "google",
      "termsAccepted": true
    },
    "tokens": {
      "accessToken": "<backend_jwt>",
      "refreshToken": "<64_char_hex>"
    },
    "token": "<backend_jwt>",
    "accessToken": "<backend_jwt>"
  },
  "timestamp": "2026-12-19T15:20:08.938Z"
}
```

### Error Responses
| Status | Message |
|---|---|
| `400` | `A Google ID token is required.` |
| `401` | `Google ID token is invalid or its email is not verified.` |
| `409` | `An account with this email is already linked to another login provider.` |
| `429` | `Too many Google login attempts. Please try again later.` |

### React Native Implementation Example
```js
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';

GoogleSignin.configure({
  webClientId: '831901723672-vs38v6lll5vrr0hnsgndeljoe0vi6kil.apps.googleusercontent.com',
  offlineAccess: false,
});

export async function loginWithGoogle(apiBaseUrl) {
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const signInResult = await GoogleSignin.signIn();
    const idToken = signInResult?.data?.idToken ?? signInResult?.idToken;

    if (!idToken) {
      throw new Error('Google Sign-In did not return an idToken.');
    }

    const response = await fetch(`${apiBaseUrl}/api/auth/google`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ idToken }),
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Google login failed.');
    }

    // Store securely (e.g., react-native-keychain / expo-secure-store)
    const { accessToken, refreshToken } = result.data.tokens;
    return { user: result.data.user, accessToken, refreshToken };
  } catch (error) {
    if (error.code === statusCodes.SIGN_IN_CANCELLED) return null;
    if (error.code === statusCodes.IN_PROGRESS) return null;
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error('Google Play Services is not available.');
    }
    throw error;
  }
}
```

### Mobile UX Note for New Google Users
- When a user signs in with Google for the first time, the backend automatically creates a default profile (`activeProfileId`) with placeholder birth details (`dob: 1995-03-15`, `tob: 12:00:00`, `Mumbai`).
- Prompt new users to enter/confirm their real birth details and save them using `PUT /api/v1/profiles/:activeProfileId` (encrypted, with Bearer JWT).

---

## 3. Forgot Password — 6-Digit Email OTP Flow

Recommended 3-screen mobile UX:
1. **Screen 1 — Forgot Password:** User enters email → call `POST /api/v1/auth/forgot-password`
2. **Screen 2 — Verify OTP:** User enters 6-digit OTP from email → call `POST /api/v1/auth/verify-reset-otp`
3. **Screen 3 — New Password:** User enters new password → call `POST /api/v1/auth/reset-password`

> All 3 endpoints are under `/api/v1/*` and **require encrypted envelopes** (`X-Encrypted-Key` + `{ iv, ciphertext, tag }`).

### Security Rules (Built into Backend)
- OTP is always a **6-digit numeric code** (`100000`–`999999`).
- OTP expires in **10 minutes** and is **single-use**.
- Requesting a new OTP ("Resend OTP") automatically invalidates any previous unused OTP.
- **Max 5 failed attempts** per OTP before it is locked/invalidated (user must request a new OTP).
- **Rate limits:**
  - `forgot-password`: **5 requests / 15 min** per IP
  - `verify-reset-otp` & `reset-password`: **10 requests / 15 min** per IP

---

### Step 3.1 — Send OTP (`POST /api/v1/auth/forgot-password`)
- **Access:** Public (encrypted)
- **Request (before encryption):**
  ```json
  {
    "email": "user@example.com"
  }
  ```
- **Success Response (`200 OK`, after decryption):**
  ```json
  {
    "success": true,
    "message": "If the provided email is registered, a 6-digit password reset OTP has been sent to your email.",
    "data": {
      "message": "If the provided email is registered, a 6-digit password reset OTP has been sent to your email.",
      "expiresInMinutes": 10
    },
    "timestamp": "2026-12-19T15:20:08.938Z"
  }
  ```
  - Always returns `200` even for unregistered emails (prevents email enumeration).
  - `data.expiresInMinutes` is optional (returned for registered emails only; safe to show a 10-minute countdown timer).
  - In **non-production** (`development`), `data.devDebug` contains `{ otp, expiresInMinutes }` for QA testing. It is **never** sent in `production`.
- **Errors:**
  - `422` — Missing or invalid `email`
  - `429` — `Too many password reset OTP requests. Please try again later.`

---

### Step 3.2 — Verify OTP (`POST /api/v1/auth/verify-reset-otp`)
*(Does **not** consume the OTP — lets you validate the code before navigating to the New Password screen.)*

- **Access:** Public (encrypted)
- **Request (before encryption):**
  ```json
  {
    "email": "user@example.com",
    "otp": "123456"
  }
  ```
  - `otp` must be a **string of exactly 6 digits** (`/^\d{6}$/`).
- **Success Response (`200 OK`, after decryption):**
  ```json
  {
    "success": true,
    "message": "OTP verified successfully.",
    "data": {
      "verified": true
    },
    "timestamp": "2026-12-19T15:21:00.000Z"
  }
  ```
- **Errors:**
  - `400` — `Invalid or expired OTP.` (wrong code, expired, already used, unknown email, or locked after 5 wrong attempts)
  - `422` — Validation error (`OTP must be a valid 6-digit number.`)
  - `429` — `Too many OTP verification attempts. Please try again later.`

---

### Step 3.3 — Reset Password (`POST /api/v1/auth/reset-password`)
- **Access:** Public (encrypted)
- **Request (before encryption):**
  ```json
  {
    "email": "user@example.com",
    "otp": "123456",
    "newPassword": "NewPassword123",
    "confirmPassword": "NewPassword123"
  }
  ```
  - `email`: valid email
  - `otp`: exact 6-digit string (`/^\d{6}$/`)
  - `newPassword`: **6 to 100 characters**
  - `confirmPassword`: *optional* — if sent, must match `newPassword`
- **Success Response (`200 OK`, after decryption):**
  ```json
  {
    "success": true,
    "message": "Password has been reset successfully. You may now log in with your new password.",
    "data": null,
    "timestamp": "2026-12-19T15:22:00.000Z"
  }
  ```
  *(After success, navigate the user back to the Login screen.)*
- **Errors:**
  - `400` — `Invalid or expired OTP.`
  - `422` — Validation error (invalid email/OTP format, password < 6 chars, or `Confirm password must match new password.`)
  - `429` — `Too many OTP verification attempts. Please try again later.`

---

## 4. Change Password (Logged-In User)

Used in **Settings / Profile** when a logged-in user already knows their current password.

- **Endpoint:** `POST /api/v1/auth/change-password`
- **Access:** Private — requires **both**:
  - `Authorization: Bearer <accessToken>`
  - Encrypted envelope (`X-Encrypted-Key` + `{ iv, ciphertext, tag }`)

### Request Body (before encryption)
```json
{
  "currentPassword": "OldPassword123",
  "newPassword": "NewPassword456",
  "confirmPassword": "NewPassword456"
}
```
- `currentPassword`: required
- `newPassword`: **6 to 100 characters**, must be **different** from `currentPassword`
- `confirmPassword`: *optional* — if sent, must match `newPassword`

### Success Response (`200 OK`, after decryption)
```json
{
  "success": true,
  "message": "Password changed successfully.",
  "data": null,
  "timestamp": "2026-12-19T15:25:00.000Z"
}
```

### Error Responses
| Status | Message |
|---|---|
| `400` | `This account was created using google and does not have a local password to change.` |
| `401` | `Authentication required. Bearer token missing.` / `Access token has expired.` / `Current password is incorrect.` |
| `404` | `User not found.` |
| `422` | Validation error (`min 6 chars`, `New password must be different from current password.`, or `Confirm password must match new password.`) |

### Mobile UI Tip
- Hide the **"Change Password"** menu item in Settings when `user.authProvider === 'google'` (since Google-only accounts have no local password).
- Use `inputMode="numeric"` / `keyboardType="number-pad"` and `maxLength={6}` on the OTP screen.
- Add a resend cooldown timer (e.g., 60 seconds) on the "Resend OTP" button so users don't hit the 5-requests / 15-min rate limit.

---

## Quick Endpoint Summary

| Feature | Method & Path | Auth | Encryption | Rate Limit |
|---|---|---|---|---|
| Public Key | `GET /api/v1/encryption/public-key` | Public | None | — |
| Google Login (Mobile) | `POST /api/auth/google` | Public | Optional | 20 / 15 min |
| Google Login (v1) | `POST /api/v1/auth/oauth/google/token` | Public | Required | 20 / 15 min |
| Send Reset OTP | `POST /api/v1/auth/forgot-password` | Public | Required | 5 / 15 min |
| Verify Reset OTP | `POST /api/v1/auth/verify-reset-otp` | Public | Required | 10 / 15 min |
| Reset Password | `POST /api/v1/auth/reset-password` | Public | Required | 10 / 15 min |
| Change Password | `POST /api/v1/auth/change-password` | Bearer JWT | Required | — |
