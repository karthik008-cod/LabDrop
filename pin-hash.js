// Salted PIN hashing for transfers and class spaces.
// Stored format: scrypt$N$saltHex$hashHex. PINs saved before this format are plain
// SHA-256 hex; they still verify, and needsRehash() tells callers to upgrade them.
const crypto = require('crypto');

const N = 8192;
const KEY_LEN = 32;
const LEGACY_RE = /^[a-f0-9]{64}$/;
const VERIFIED_MAX = 2000;

// Hub polling and multi-file downloads re-send the PIN on every request, so a correct
// PIN is remembered (memory only, keyed with a per-process secret) to skip the slow hash.
const cacheSecret = crypto.randomBytes(32);
const verified = new Set();

function derive(pin, salt, cost) {
  return crypto.scryptSync(pin, salt, KEY_LEN, { N: cost, r: 8, p: 1 });
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${N}$${salt.toString('hex')}$${derive(String(pin), salt, N).toString('hex')}`;
}

function compare(pin, stored) {
  if (LEGACY_RE.test(stored)) {
    const digest = crypto.createHash('sha256').update(pin).digest();
    return crypto.timingSafeEqual(digest, Buffer.from(stored, 'hex'));
  }
  const [scheme, cost, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = derive(pin, Buffer.from(salt, 'hex'), Number(cost));
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

function checkPin(pin, stored) {
  if (typeof pin !== 'string' || !pin || pin.length > 64 || typeof stored !== 'string') return false;
  const key = crypto.createHmac('sha256', cacheSecret).update(`${stored}|${pin}`).digest('base64');
  if (verified.has(key)) return true;
  let ok = false;
  try { ok = compare(pin, stored); } catch (_) { ok = false; }
  if (ok) {
    if (verified.size >= VERIFIED_MAX) verified.delete(verified.values().next().value);
    verified.add(key);
  }
  return ok;
}

function needsRehash(stored) {
  return LEGACY_RE.test(String(stored || ''));
}

module.exports = { hashPin, checkPin, needsRehash };
