/**
 * Generates self-contained Postman Collection v2.1 pre-request and test scripts
 * implementing RSA-OAEP-256 key wrapping and AES-256-GCM payload encryption/decryption
 * using only Postman sandbox primitives (CryptoJS, BigInt, atob, btoa).
 */

const SHARED_CRYPTO_HELPERS = `
function utf8Encode(str) {
  var utf8 = unescape(encodeURIComponent(str));
  var out = new Uint8Array(utf8.length);
  for (var i = 0; i < utf8.length; i++) out[i] = utf8.charCodeAt(i);
  return out;
}

function utf8Decode(bytes) {
  var bin = "";
  for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return decodeURIComponent(escape(bin));
}

function bytesToBase64(bytes) {
  var bin = "";
  for (var i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  var bin = atob(b64);
  var out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToHex(bytes) {
  var hex = "";
  for (var i = 0; i < bytes.length; i++) {
    var h = bytes[i].toString(16);
    hex += h.length === 1 ? "0" + h : h;
  }
  return hex;
}

function hexToBytes(hex) {
  var out = new Uint8Array(hex.length / 2);
  for (var i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

function bytesToWordArray(bytes) {
  var words = [];
  for (var i = 0; i < bytes.length; i += 4) {
    words.push(
      ((bytes[i] || 0) << 24) |
      ((bytes[i + 1] || 0) << 16) |
      ((bytes[i + 2] || 0) << 8) |
      (bytes[i + 3] || 0)
    );
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}

function wordArrayToBytes(wa) {
  var out = new Uint8Array(wa.sigBytes);
  for (var i = 0; i < wa.sigBytes; i++) {
    out[i] = (wa.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  }
  return out;
}

function sha256Bytes(bytes) {
  return wordArrayToBytes(CryptoJS.SHA256(bytesToWordArray(bytes)));
}

function aesEcbBlock(keyWa, blockBytes) {
  var enc = CryptoJS.AES.encrypt(bytesToWordArray(blockBytes), keyWa, {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.NoPadding
  });
  return wordArrayToBytes(enc.ciphertext).subarray(0, 16);
}

function bytesToBigInt(bytes) {
  var hex = bytesToHex(bytes);
  return hex ? BigInt("0x" + hex) : 0n;
}

function bigIntToBytes(val, len) {
  var hex = val.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  while (hex.length < len * 2) hex = "00" + hex;
  return hexToBytes(hex.slice(hex.length - len * 2));
}

function gf128Mul(x, y) {
  var R = 0xe1n << 120n;
  var z = 0n;
  var v = y;
  for (var i = 127; i >= 0; i--) {
    if ((x >> BigInt(i)) & 1n) z ^= v;
    var lsb = v & 1n;
    v >>= 1n;
    if (lsb) v ^= R;
  }
  return z;
}

function ghash(H, ctBytes) {
  var y = 0n;
  for (var i = 0; i < ctBytes.length; i += 16) {
    var block = new Uint8Array(16);
    var slice = ctBytes.subarray(i, Math.min(i + 16, ctBytes.length));
    block.set(slice);
    y = gf128Mul(y ^ bytesToBigInt(block), H);
  }
  var lenBlock = new Uint8Array(16);
  var bitLen = BigInt(ctBytes.length) * 8n;
  for (var b = 0; b < 8; b++) {
    lenBlock[15 - b] = Number((bitLen >> BigInt(b * 8)) & 0xffn);
  }
  return gf128Mul(y ^ bytesToBigInt(lenBlock), H);
}

function gctr(keyWa, j0, dataBytes) {
  var out = new Uint8Array(dataBytes.length);
  var counter = new Uint8Array(j0);
  for (var offset = 0; offset < dataBytes.length; offset += 16) {
    var cVal = ((counter[12] << 24) | (counter[13] << 16) | (counter[14] << 8) | counter[15]) >>> 0;
    cVal = (cVal + 1) >>> 0;
    counter[12] = (cVal >>> 24) & 0xff;
    counter[13] = (cVal >>> 16) & 0xff;
    counter[14] = (cVal >>> 8) & 0xff;
    counter[15] = cVal & 0xff;
    var ks = aesEcbBlock(keyWa, counter);
    var end = Math.min(offset + 16, dataBytes.length);
    for (var i = offset; i < end; i++) {
      out[i] = dataBytes[i] ^ ks[i - offset];
    }
  }
  return out;
}

function aes256GcmEncrypt(keyBytes, ivBytes, plaintextBytes) {
  var keyWa = bytesToWordArray(keyBytes);
  var H = bytesToBigInt(aesEcbBlock(keyWa, new Uint8Array(16)));
  var j0 = new Uint8Array(16);
  j0.set(ivBytes, 0);
  j0[15] = 1;
  var ciphertext = gctr(keyWa, j0, plaintextBytes);
  var s = bigIntToBytes(ghash(H, ciphertext), 16);
  var ekJ0 = aesEcbBlock(keyWa, j0);
  var tag = new Uint8Array(16);
  for (var i = 0; i < 16; i++) tag[i] = ekJ0[i] ^ s[i];
  return {
    iv: bytesToBase64(ivBytes),
    ciphertext: bytesToBase64(ciphertext),
    tag: bytesToBase64(tag)
  };
}

function aes256GcmDecrypt(keyBytes, envelope) {
  var ivBytes = base64ToBytes(envelope.iv);
  var ctBytes = base64ToBytes(envelope.ciphertext);
  var tagBytes = base64ToBytes(envelope.tag);
  var keyWa = bytesToWordArray(keyBytes);
  var H = bytesToBigInt(aesEcbBlock(keyWa, new Uint8Array(16)));
  var j0 = new Uint8Array(16);
  j0.set(ivBytes, 0);
  j0[15] = 1;
  var s = bigIntToBytes(ghash(H, ctBytes), 16);
  var ekJ0 = aesEcbBlock(keyWa, j0);
  var diff = 0;
  for (var i = 0; i < 16; i++) diff |= (ekJ0[i] ^ s[i]) ^ tagBytes[i];
  if (diff !== 0) throw new Error("AES-256-GCM authentication tag mismatch");
  return gctr(keyWa, j0, ctBytes);
}
`;

const RSA_OAEP_HELPERS = `
function readDerNode(bytes, offset) {
  var tag = bytes[offset++];
  var len = bytes[offset++];
  if (len & 0x80) {
    var num = len & 0x7f;
    len = 0;
    for (var i = 0; i < num; i++) len = (len << 8) | bytes[offset++];
  }
  return { tag: tag, end: offset + len, value: bytes.subarray(offset, offset + len) };
}

function parseSpkiRsaPem(pem) {
  var b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\\s+/g, "");
  var der = base64ToBytes(b64);
  var spki = readDerNode(der, 0);
  var alg = readDerNode(spki.value, 0);
  var bitStr = readDerNode(spki.value, alg.end);
  var rsaSeq = readDerNode(bitStr.value.subarray(1), 0);
  var modNode = readDerNode(rsaSeq.value, 0);
  var expNode = readDerNode(rsaSeq.value, modNode.end);
  var modBytes = modNode.value;
  while (modBytes.length > 0 && modBytes[0] === 0) modBytes = modBytes.subarray(1);
  return {
    n: bytesToBigInt(modBytes),
    e: bytesToBigInt(expNode.value),
    k: modBytes.length
  };
}

function mgf1Sha256(seed, maskLen) {
  var out = new Uint8Array(maskLen);
  var offset = 0;
  var counter = 0;
  while (offset < maskLen) {
    var input = new Uint8Array(seed.length + 4);
    input.set(seed, 0);
    input[seed.length] = (counter >>> 24) & 0xff;
    input[seed.length + 1] = (counter >>> 16) & 0xff;
    input[seed.length + 2] = (counter >>> 8) & 0xff;
    input[seed.length + 3] = counter & 0xff;
    var hash = sha256Bytes(input);
    var copyLen = Math.min(hash.length, maskLen - offset);
    out.set(hash.subarray(0, copyLen), offset);
    offset += copyLen;
    counter++;
  }
  return out;
}

function modPow(base, exp, mod) {
  var res = 1n;
  var b = base % mod;
  var e = exp;
  while (e > 0n) {
    if (e & 1n) res = (res * b) % mod;
    e >>= 1n;
    b = (b * b) % mod;
  }
  return res;
}

function rsaOaepSha256Encrypt(pem, msgBytes) {
  var key = parseSpkiRsaPem(pem);
  var hLen = 32;
  var k = key.k;
  if (msgBytes.length > k - 2 * hLen - 2) throw new Error("Message too long for RSA-OAEP");
  var lHash = sha256Bytes(new Uint8Array(0));
  var dbLen = k - hLen - 1;
  var db = new Uint8Array(dbLen);
  db.set(lHash, 0);
  db[dbLen - msgBytes.length - 1] = 1;
  db.set(msgBytes, dbLen - msgBytes.length);
  var seed = wordArrayToBytes(CryptoJS.lib.WordArray.random(hLen));
  var dbMask = mgf1Sha256(seed, dbLen);
  var maskedDB = new Uint8Array(dbLen);
  for (var i = 0; i < dbLen; i++) maskedDB[i] = db[i] ^ dbMask[i];
  var seedMask = mgf1Sha256(maskedDB, hLen);
  var maskedSeed = new Uint8Array(hLen);
  for (var j = 0; j < hLen; j++) maskedSeed[j] = seed[j] ^ seedMask[j];
  var em = new Uint8Array(k);
  em[0] = 0;
  em.set(maskedSeed, 1);
  em.set(maskedDB, 1 + hLen);
  var c = modPow(bytesToBigInt(em), key.e, key.n);
  return bigIntToBytes(c, k);
}
`;

function getPreRequestScriptLines() {
  const script = `
var resolvedUrl = pm.request.url.toString();
var resolvedPath = "/" + pm.request.url.path.map(function (p) { return pm.variables.replaceIn(p); }).join("/");
var isV1Api = resolvedUrl.indexOf("/api/v1/") !== -1 || resolvedPath.indexOf("/api/v1/") === 0;
var isPublicKeyBootstrap = resolvedPath.indexOf("/encryption/public-key") !== -1;

pm.variables.set("_expectEncryptedResponse", "false");
pm.variables.unset("_reqAesKeyHex");
pm.variables.unset("_decryptedResponse");

if (!isV1Api || isPublicKeyBootstrap || pm.request.method === "OPTIONS") {
  return;
}

${SHARED_CRYPTO_HELPERS}
${RSA_OAEP_HELPERS}

function applyEncryption(publicKeyPem) {
  var aesKeyBytes = wordArrayToBytes(CryptoJS.lib.WordArray.random(32));
  var wrappedKey = rsaOaepSha256Encrypt(publicKeyPem, aesKeyBytes);

  pm.request.headers.upsert({ key: "X-Encrypted-Key", value: bytesToBase64(wrappedKey) });
  pm.variables.set("_reqAesKeyHex", bytesToHex(aesKeyBytes));
  pm.variables.set("_expectEncryptedResponse", "true");

  if (pm.request.body && pm.request.body.mode === "raw" && pm.request.body.raw && pm.request.body.raw.trim()) {
    var expandedBody = pm.variables.replaceIn(pm.request.body.raw);
    var parsed = JSON.parse(expandedBody);
    var ivBytes = wordArrayToBytes(CryptoJS.lib.WordArray.random(12));
    var envelope = aes256GcmEncrypt(aesKeyBytes, ivBytes, utf8Encode(JSON.stringify(parsed)));
    pm.request.body.raw = JSON.stringify(envelope);
    pm.request.headers.upsert({ key: "Content-Type", value: "application/json" });
  }
}

var baseUrl = pm.variables.replaceIn("{{baseUrl}}").replace(/\\/$/, "");
var publicKeyUrl = baseUrl + "/encryption/public-key";
var cachedPem = pm.collectionVariables.get("_apiPublicKeyPem");
var cachedForUrl = pm.collectionVariables.get("_apiPublicKeyUrl");

if (cachedPem && cachedForUrl === publicKeyUrl) {
  applyEncryption(cachedPem);
} else {
  pm.sendRequest({ url: publicKeyUrl, method: "GET" }, function (err, res) {
    if (err || !res || res.code !== 200) {
      throw new Error("Could not fetch API encryption public key from " + publicKeyUrl);
    }
    var json = res.json();
    var pem = json && json.data && json.data.publicKey;
    if (!pem) throw new Error("Public key missing in /encryption/public-key response");
    pm.collectionVariables.set("_apiPublicKeyPem", pem);
    pm.collectionVariables.set("_apiPublicKeyUrl", publicKeyUrl);
    applyEncryption(pem);
  });
}
`.trim();

  return script.split("\n");
}

function getCollectionTestScriptLines() {
  const script = `
${SHARED_CRYPTO_HELPERS}

pm.test("Response time is acceptable (< 5000ms)", function () {
  pm.expect(pm.response.responseTime).to.be.below(5000);
});

var expectEncrypted = pm.variables.get("_expectEncryptedResponse") === "true";
var aesKeyHex = pm.variables.get("_reqAesKeyHex");
var contentType = (pm.response.headers.get("Content-Type") || "").toLowerCase();

if (expectEncrypted && aesKeyHex && contentType.indexOf("application/json") !== -1) {
  var envelope = null;
  try {
    envelope = pm.response.json();
  } catch (e) {
    envelope = null;
  }

  if (envelope && envelope.iv && envelope.ciphertext && envelope.tag) {
    var plainBytes = aes256GcmDecrypt(hexToBytes(aesKeyHex), envelope);
    var decryptedText = utf8Decode(plainBytes);
    var decryptedJson = JSON.parse(decryptedText);

    pm.variables.set("_decryptedResponse", decryptedText);
    console.log("Decrypted API Response [" + pm.request.method + " " + pm.request.url.getPath() + "]:", decryptedJson);

    pm.visualizer.set(
      '<pre style="white-space:pre-wrap;font-family:monospace;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:6px;">{{prettyJson}}</pre>',
      { prettyJson: JSON.stringify(decryptedJson, null, 2) }
    );

    pm.test("Encrypted API response decrypted cleanly", function () {
      pm.expect(decryptedJson).to.be.an("object");
    });

    if (decryptedJson && decryptedJson.message === "Invalid encrypted key.") {
      pm.collectionVariables.unset("_apiPublicKeyPem");
    }
  } else if (envelope && envelope.message === "Invalid encrypted key.") {
    pm.collectionVariables.unset("_apiPublicKeyPem");
  }
} else if (contentType.indexOf("application/json") !== -1) {
  try {
    var plainJson = pm.response.json();
    pm.variables.set("_decryptedResponse", JSON.stringify(plainJson));
  } catch (e) {
    // ignore non-json
  }
}
`.trim();

  return script.split("\n");
}

module.exports = {
  SHARED_CRYPTO_HELPERS,
  RSA_OAEP_HELPERS,
  getPreRequestScriptLines,
  getCollectionTestScriptLines,
};
