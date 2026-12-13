# API Payload Encryption

All `/api/v1` JSON endpoints require encrypted requests and return encrypted JSON responses. The exception is `GET /api/v1/encryption/public-key`, which exposes the backend's public key for the encryption handshake. Use HTTPS in addition to payload encryption.

## Key management

The backend uses RSA-OAEP with SHA-256 to unwrap a fresh 32-byte AES key for each request. Request and response JSON use AES-256-GCM with a fresh 12-byte IV and a 16-byte authentication tag. The AES key is never sent in plaintext and is discarded after the request.

For local development, the backend generates an ephemeral RSA keypair at startup when `API_ENCRYPTION_PRIVATE_KEY` is unset; restarting the server rotates it. Production startup requires `API_ENCRYPTION_PRIVATE_KEY`. Generate a private key with OpenSSL:

```powershell
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out api-encryption-private.pem
```

Store the PEM contents in the server's secret manager as `API_ENCRYPTION_PRIVATE_KEY`. Never commit the private key or send it to the frontend. The frontend obtains the corresponding public key from `GET /api/v1/encryption/public-key`; this endpoint returns `algorithm`, `keyWrapping`, and `publicKey`.

## Wire format

For each API call, the frontend generates a random 32-byte AES key and wraps it using the public key with RSA-OAEP/SHA-256. Send the wrapped key as base64 in `X-Encrypted-Key`.

For requests with a body, encrypt the UTF-8 JSON string using AES-256-GCM and send this JSON envelope:

```json
{
  "iv": "base64-12-byte-nonce",
  "ciphertext": "base64-ciphertext-without-tag",
  "tag": "base64-16-byte-authentication-tag"
}
```

For GET/HEAD requests, omit the body but still send `X-Encrypted-Key`. The response body uses the same envelope shape and is decrypted with that request's AES key. Error responses produced after a valid key is unwrapped are encrypted too. Errors before a key can be unwrapped (for example, a missing or invalid `X-Encrypted-Key`) are necessarily plaintext protocol errors.

## Browser example

```js
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

function pemToBytes(pem) {
  return fromBase64(pem.replace(/-----[^-]+-----/g, "").replace(/\s/g, ""));
}

async function getApiPublicKey(apiBaseUrl) {
  const response = await fetch(`${apiBaseUrl}/api/v1/encryption/public-key`);
  const result = await response.json();
  return crypto.subtle.importKey(
    "spki",
    pemToBytes(result.data.publicKey),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
}

async function encryptedApiFetch(apiBaseUrl, path, { method = "GET", body } = {}) {
  const publicKey = await getApiPublicKey(apiBaseUrl);
  const rawAesKey = crypto.getRandomValues(new Uint8Array(32));
  const aesKey = await crypto.subtle.importKey(
    "raw", rawAesKey, { name: "AES-GCM" }, false, ["encrypt", "decrypt"],
  );
  const wrappedKey = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, rawAesKey);
  const headers = {
    "X-Encrypted-Key": toBase64(new Uint8Array(wrappedKey)),
    "Accept": "application/json",
  };
  const options = { method, headers };

  if (body !== undefined) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = new Uint8Array(await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 }, aesKey, encoder.encode(JSON.stringify(body)),
    ));
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify({
      iv: toBase64(iv),
      ciphertext: toBase64(encrypted.subarray(0, encrypted.length - 16)),
      tag: toBase64(encrypted.subarray(encrypted.length - 16)),
    });
  }

  const response = await fetch(`${apiBaseUrl}${path}`, options);
  const envelope = await response.json();
  if (!envelope?.iv || !envelope?.ciphertext || !envelope?.tag) {
    return { status: response.status, data: envelope };
  }
  const ciphertext = fromBase64(envelope.ciphertext);
  const tag = fromBase64(envelope.tag);
  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext);
  combined.set(tag, ciphertext.length);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(envelope.iv), tagLength: 128 }, aesKey, combined,
  );
  return { status: response.status, data: JSON.parse(decoder.decode(plaintext)) };
}
```

Cache the public key only until the backend key rotates. Do not cache or reuse AES keys; generate one for every request. The public key is safe to distribute, but it does not replace HTTPS, authentication, authorization, or CSRF protections.
