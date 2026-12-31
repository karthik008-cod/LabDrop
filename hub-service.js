// ============================================================
// LabDrop — LabHub Service (Class Spaces, Community Library,
// Requests/Claims, Health Shield, Deduplicated Storage & Remix)
// ============================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let webPush = null;
try { webPush = require('web-push'); } catch (_) {}

const HUB_VALID_SUBJECTS = [
  'SE Lab',
  'OS Lab',
  'DBMS',
  'CN',
  'DSA',
  'Python / ML',
  'Web Dev',
  'Other'
];

const HUB_MAX_FILE_SIZE = 15 * 1024 * 1024; // 15 MB per file
const HUB_MAX_PACK_SIZE = 20 * 1024 * 1024; // 20 MB per pack
const HUB_MAX_FILES_PER_PACK = 20;
const HUB_INITIAL_TTL_MS = 21 * 24 * 60 * 60 * 1000; // 21 days initial lease
const HUB_SLIDING_EXTEND_MS = 30 * 24 * 60 * 60 * 1000; // +30 days on real usage
const HUB_MAX_SEMESTER_MS = 150 * 24 * 60 * 60 * 1000; // 150 days (5-month semester cap)
const HUB_QUARANTINE_TTL_MS = 24 * 60 * 60 * 1000; // 24h TTL for broken/quarantined packs
const HUB_CLAIM_TTL_MS = 20 * 60 * 1000; // 20 min upload claim window
const HUB_SPACE_TTL_MS = 150 * 24 * 60 * 60 * 1000; // 150 days for class spaces
const HUB_STORAGE_SOFT_LIMIT_BYTES = Math.floor(8.5 * 1024 * 1024 * 1024); // 8.5 GB guardrail inside 10 GB R2

const hubSpaceRateLog = new Map();
const hubRequestRateLog = new Map();
const hubPublishRateLog = new Map();
const hubRemixRateLog = new Map();
const hubEventSubscribers = new Map(); // normalizedSpaceCode -> Set<res>
const hubRequestLocks = new Map(); // requestId -> Promise tail
const hubBlobLocks = new Map();    // sha256 -> Promise tail
const hubPackLocks = new Map();    // packId -> Promise tail

async function withKeyedLock(lockMap, rawKey, fn) {
  const key = String(rawKey || '__default__');
  const prev = lockMap.get(key) || Promise.resolve();
  let release;
  const next = new Promise(resolve => { release = resolve; });
  lockMap.set(key, next);
  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (lockMap.get(key) === next) {
      lockMap.delete(key);
    }
  }
}

function normalizeSpaceCode(raw, fallback = 'PUBLIC') {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!cleaned) return fallback;
  return cleaned.slice(0, 24);
}

function normalizeSubject(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!s || s.toLowerCase() === 'auto') return 'General';
  return s.slice(0, 48);
}

function sortByOption(items, sortMode, verifiedComparator) {
  if (sortMode === 'date_desc' || sortMode === 'recent') {
    return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  if (sortMode === 'date_asc') {
    return items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }
  if (sortMode === 'name_asc') {
    return items.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }));
  }
  if (sortMode === 'name_desc') {
    return items.sort((a, b) => String(b.title || '').localeCompare(String(a.title || ''), undefined, { sensitivity: 'base' }));
  }
  return items.sort(verifiedComparator);
}

function createHubModule({
  storage,
  aiService,
  hubHealth,
  multer,
  s3Client,
  S3_BUCKET_NAME,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectsCommand,
  archiver,
  uuidv4,
  jwt,
  JWT_SECRET,
  optionalAuth,
  isSessionUsableSync,
  checkSlidingIpLimit,
  hashPin,
  checkPin,
  needsRehash,
  getFileCategory,
  sanitizeFilename,
  BLOCKED_EXTENSIONS,
  CONFIG
}) {
  const localHubBlobDir = path.join(CONFIG.UPLOAD_DIR, 'hub_blobs');
  const HUB_NOTIFICATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

  function ensureLocalBlobDir() {
    if (!fs.existsSync(localHubBlobDir)) {
      fs.mkdirSync(localHubBlobDir, { recursive: true });
    }
  }

  let vapidKeys = null;
  function initWebPushVapid() {
    if (!webPush) return null;
    if (vapidKeys) return vapidKeys;
    const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    if (envPub && envPriv) {
      vapidKeys = { publicKey: envPub, privateKey: envPriv };
    } else {
      ensureLocalBlobDir();
      const keyFile = path.join(localHubBlobDir, 'vapid_keys.json');
      try {
        if (fs.existsSync(keyFile)) {
          const loaded = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
          if (loaded && loaded.publicKey && loaded.privateKey) {
            vapidKeys = loaded;
          }
        }
      } catch (_) {}
      if (!vapidKeys) {
        vapidKeys = webPush.generateVAPIDKeys();
        try {
          fs.writeFileSync(keyFile, JSON.stringify(vapidKeys, null, 2), { mode: 0o600 });
        } catch (_) {}
      }
    }
    try {
      webPush.setVapidDetails(
        process.env.VAPID_SUBJECT || 'mailto:support@labdrop.online',
        vapidKeys.publicKey,
        vapidKeys.privateKey
      );
    } catch (err) {
      console.warn('[HubPush] VAPID init failed:', err.message);
      vapidKeys = null;
    }
    return vapidKeys;
  }
  initWebPushVapid();

  function hashDeviceSeed(rawSeed) {
    return crypto.createHmac('sha256', JWT_SECRET).update(String(rawSeed || '')).digest('hex').slice(0, 24);
  }

  function signPushAckToken(notifId, recipientKey) {
    return crypto.createHmac('sha256', JWT_SECRET).update(`ack:${notifId}:${recipientKey}`).digest('hex');
  }

  function verifyPushAckItem(item) {
    if (!item || typeof item.id !== 'string' || typeof item.recipientKey !== 'string' || typeof item.sig !== 'string') {
      return false;
    }
    const expected = signPushAckToken(item.id, item.recipientKey);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(item.sig, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  let cachedFirebaseSa = undefined;
  let cachedFcmAuth = null; // { clientEmail, accessToken, expiresAtMs }

  function loadFirebaseServiceAccount() {
    if (cachedFirebaseSa !== undefined) return cachedFirebaseSa;
    const tryParseSa = (raw) => {
      if (!raw || typeof raw !== 'string') return null;
      const trimmed = raw.trim();
      const candidates = [trimmed];
      if (trimmed && !trimmed.startsWith('{')) {
        try { candidates.push(Buffer.from(trimmed, 'base64').toString('utf8')); } catch (_) {}
      }
      for (const c of candidates) {
        try {
          const parsed = JSON.parse(c);
          if (parsed && parsed.project_id && parsed.client_email && parsed.private_key) {
            return parsed;
          }
        } catch (_) {}
      }
      return null;
    };

    let sa = tryParseSa(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (!sa) {
      const candidatePaths = [];
      if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) {
        candidatePaths.push(path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH));
      }
      candidatePaths.push(path.join(__dirname, 'firebase-service-account.json'));
      for (const dir of [__dirname, localHubBlobDir]) {
        try {
          if (fs.existsSync(dir)) {
            for (const fname of fs.readdirSync(dir)) {
              if (/firebase-adminsdk.*\.json$/i.test(fname) || fname === 'firebase-service-account.json') {
                candidatePaths.push(path.join(dir, fname));
              }
            }
          }
        } catch (_) {}
      }
      for (const p of candidatePaths) {
        try {
          if (fs.existsSync(p)) {
            sa = tryParseSa(fs.readFileSync(p, 'utf8'));
            if (sa) break;
          }
        } catch (_) {}
      }
    }
    cachedFirebaseSa = sa || null;
    if (cachedFirebaseSa) {
      console.log(`[HubFCM] Loaded Firebase Service Account for project: ${cachedFirebaseSa.project_id}`);
    }
    return cachedFirebaseSa;
  }

  function resetFirebaseServiceAccountCache() {
    cachedFirebaseSa = undefined;
    cachedFcmAuth = null;
  }

  async function getFcmAccessToken(sa) {
    if (!sa) return null;
    const nowMs = Date.now();
    if (cachedFcmAuth && cachedFcmAuth.clientEmail === sa.client_email && nowMs < cachedFcmAuth.expiresAtMs - 120000) {
      return cachedFcmAuth.accessToken;
    }
    const iat = Math.floor(nowMs / 1000);
    const exp = iat + 3600;
    const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
    const b64 = (obj) => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: tokenUri,
      iat,
      exp
    })}`;
    const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
    const assertion = `${unsigned}.${signature}`;

    const tokenRes = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(assertion)}`
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || `OAuth token exchange HTTP ${tokenRes.status}`);
    }
    cachedFcmAuth = {
      clientEmail: sa.client_email,
      accessToken: tokenData.access_token,
      expiresAtMs: nowMs + (Number(tokenData.expires_in) || 3600) * 1000
    };
    return cachedFcmAuth.accessToken;
  }

  function resolveActorKey(req) {
    if (req.user && req.user.userId) {
      return `u:${req.user.userId}`;
    }
    const devToken = String(req.headers['x-labdrop-device'] || '').trim().slice(0, 64);
    const seed = devToken || String(req.ip || 'anon');
    return `d:${hashDeviceSeed(seed)}`;
  }

  function resolveWatcherKeys(req) {
    const out = new Set();
    out.add(resolveActorKey(req));
    const headerDev = String(req.headers['x-labdrop-device'] || '').trim().slice(0, 64);
    const queryDev = (req.query && typeof req.query.deviceKey === 'string') ? req.query.deviceKey.trim().slice(0, 64) : '';
    const bodyDev = (req.body && typeof req.body.deviceKey === 'string') ? req.body.deviceKey.trim().slice(0, 64) : '';
    const devSeed = headerDev || queryDev || bodyDev;
    if (devSeed) {
      out.add(`d:${hashDeviceSeed(devSeed)}`);
    }
    return Array.from(out);
  }

  function sanitizePublicSpace(space) {
    if (!space) return null;
    return {
      id: space.id,
      spaceCode: space.spaceCode,
      name: space.name,
      description: space.description || '',
      visibility: space.visibility || 'class_pin',
      requirePin: Boolean(space.pinHash),
      allowMemberUploads: space.allowMemberUploads !== false,
      allowAnonymousDrops: space.allowAnonymousDrops !== false,
      createdAt: space.createdAt,
      lastActivityAt: space.lastActivityAt,
      expiresAt: space.expiresAt
    };
  }

  function sanitizePublicRequest(reqDoc) {
    if (!reqDoc) return null;
    const now = Date.now();
    const claimActive = Boolean(reqDoc.claim && reqDoc.claim.active && reqDoc.claim.claimExpiresAt > now);
    const status = reqDoc.status === 'FULFILLED' ? 'FULFILLED' : (claimActive ? 'CLAIMED' : 'OPEN');
    return {
      id: reqDoc.id,
      spaceCode: reqDoc.spaceCode || 'PUBLIC',
      subject: reqDoc.subject || 'Other',
      experimentLabel: reqDoc.experimentLabel || 'General',
      title: reqDoc.title,
      notes: reqDoc.notes || '',
      waitingCount: reqDoc.waitingCount || 1,
      status,
      claim: claimActive
        ? {
            active: true,
            claimLabel: reqDoc.claim.claimLabel || 'A classmate is uploading now',
            claimExpiresAt: reqDoc.claim.claimExpiresAt
          }
        : { active: false },
      fulfilledPackId: reqDoc.fulfilledPackId || '',
      reopenedFromBroken: status === 'OPEN' && Boolean(reqDoc.reopenedFromBroken),
      createdAt: reqDoc.createdAt,
      expiresAt: reqDoc.expiresAt
    };
  }

  function sanitizePublicPack(pack, viewerVote = null) {
    if (!pack) return null;
    const files = Array.isArray(pack.files) ? pack.files : [];
    return {
      id: pack.id,
      spaceCode: pack.spaceCode || 'PUBLIC',
      requestId: pack.requestId || '',
      subject: pack.subject || 'Other',
      experimentLabel: pack.experimentLabel || 'General',
      title: pack.title,
      description: pack.description || '',
      externalLink: pack.externalLink || '',
      isAnonymous: Boolean(pack.isAnonymous),
      displayAuthor: pack.isAnonymous
        ? (pack.displayAuthor || 'Anonymous Batchmate')
        : (pack.displayAuthor || 'Verified Student'),
      files: files.map(f => ({
        id: f.id,
        name: f.originalName,
        originalName: f.originalName,
        size: f.size || 0,
        mimetype: f.mimetype || 'application/octet-stream',
        category: f.category || 'file',
        healthStatus: f.healthStatus || 'ok',
        healthReason: f.healthReason || 'Verified',
        isTextEditable: hubHealth.CODE_TEXT_EXTS.has(path.extname(f.originalName || '').toLowerCase())
      })),
      totalSize: pack.totalSize || 0,
      verifiesOk: pack.verifiesOk || 0,
      flagsBroken: pack.flagsBroken || 0,
      score: pack.score || 0,
      downloads: pack.downloads || 0,
      quarantineReason: pack.quarantineReason || '',
      status: pack.status || 'ACTIVE',
      myVote: viewerVote ? viewerVote.vote : null,
      createdAt: pack.createdAt,
      lastActivityAt: pack.lastActivityAt,
      expiresAt: pack.expiresAt,
      maxExpiresAt: pack.maxExpiresAt
    };
  }

  function broadcastHubEvent(spaceCode, eventName, payload = {}) {
    const channel = normalizeSpaceCode(spaceCode, 'PUBLIC');
    const subs = hubEventSubscribers.get(channel);
    if (!subs || subs.size === 0) return;

    const encoded = JSON.stringify({ event: eventName, spaceCode: channel, ...payload });
    for (const resClient of Array.from(subs)) {
      try {
        resClient.write(`event: ${eventName}\ndata: ${encoded}\n\n`);
        if (typeof resClient.flush === 'function') resClient.flush();
      } catch (_) {
        subs.delete(resClient);
      }
    }
    if (subs.size === 0) hubEventSubscribers.delete(channel);
  }

  async function storeHubBlob(buffer, mimetype) {
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    return await withKeyedLock(hubBlobLocks, sha256, async () => {
      const existing = await storage.hubBlobs.get(sha256);
      if (existing) {
        // Verify physical blob exists cleanly if local, or reuse deduped S3 copy
        const localPath = path.join(localHubBlobDir, sha256);
        const localStillMissing = existing.storageBackend === 'local' && !fs.existsSync(localPath);
        if (!localStillMissing) {
          existing.refCount = (existing.refCount || 1) + 1;
          await storage.hubBlobs.set(sha256, existing);
          return existing;
        }
      }

      const storageKey = `hub_blobs/${sha256}`;
      let storageBackend = 'local';

      if (S3_BUCKET_NAME) {
        try {
          await s3Client.send(new PutObjectCommand({
            Bucket: S3_BUCKET_NAME,
            Key: storageKey,
            Body: buffer,
            ContentType: mimetype || 'application/octet-stream'
          }));
          storageBackend = 's3';
        } catch (s3Err) {
          console.warn('[HubBlob] S3 upload fallback to local disk:', s3Err.message);
        }
      }

      if (storageBackend === 'local') {
        ensureLocalBlobDir();
        await fs.promises.writeFile(path.join(localHubBlobDir, sha256), buffer);
      }

      const record = {
        sha256,
        size: buffer.length,
        mimeType: mimetype || 'application/octet-stream',
        storageBackend,
        storageKey,
        refCount: 1,
        createdAt: Date.now()
      };
      await storage.hubBlobs.set(sha256, record);
      return record;
    });
  }

  async function releaseHubBlob(sha256) {
    if (!sha256) return;
    return await withKeyedLock(hubBlobLocks, sha256, async () => {
      const blob = await storage.hubBlobs.get(sha256);
      if (!blob) return;

      blob.refCount = (blob.refCount || 1) - 1;
      if (blob.refCount > 0) {
        await storage.hubBlobs.set(sha256, blob);
        return;
      }

      const localPath = path.join(localHubBlobDir, sha256);
      if (fs.existsSync(localPath)) {
        try { fs.unlinkSync(localPath); } catch (_) {}
      }

      if (blob.storageBackend === 's3' && S3_BUCKET_NAME) {
        try {
          await s3Client.send(new DeleteObjectsCommand({
            Bucket: S3_BUCKET_NAME,
            Delete: { Objects: [{ Key: blob.storageKey }] }
          }));
        } catch (err) {
          console.warn(`[HubBlob] Could not delete S3 blob ${sha256}:`, err.message);
        }
      }

      await storage.hubBlobs.delete(sha256);
    });
  }

  async function openHubFileStream(fileRecord) {
    const localPath = path.join(localHubBlobDir, fileRecord.sha256 || '');
    if (fs.existsSync(localPath)) {
      return fs.createReadStream(localPath);
    }
    if (fileRecord.storageBackend === 's3' && S3_BUCKET_NAME && fileRecord.storageKey) {
      const s3Res = await s3Client.send(new GetObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: fileRecord.storageKey
      }));
      return s3Res.Body;
    }
    throw new Error('Blob missing from storage');
  }

  async function readHubFileBuffer(fileRecord) {
    const stream = await openHubFileStream(fileRecord);
    const chunks = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async function extendPackLease(pack) {
    if (!pack || pack.status !== 'ACTIVE') return pack;
    const now = Date.now();
    const targetExpiry = Math.min(pack.maxExpiresAt || (now + HUB_MAX_SEMESTER_MS), now + HUB_SLIDING_EXTEND_MS);
    if (targetExpiry > pack.expiresAt) {
      pack.expiresAt = targetExpiry;
    }
    pack.lastActivityAt = now;
    return pack;
  }

  async function cleanupExpiredHubData() {
    const now = Date.now();
    try {
      // 1. Auto-release stale request upload claims (> 20 mins)
      const allReqs = await storage.labRequests.getAll();
      for (const reqDoc of allReqs) {
        if (reqDoc.expiresAt <= now) {
          await storage.labRequests.delete(reqDoc.id);
          continue;
        }
        if (reqDoc.claim && reqDoc.claim.active && reqDoc.claim.claimExpiresAt <= now && reqDoc.status !== 'FULFILLED') {
          reqDoc.claim = { active: false, claimedByKey: '', claimLabel: '', claimedAt: 0, claimExpiresAt: 0 };
          reqDoc.status = 'OPEN';
          await storage.labRequests.set(reqDoc);
          broadcastHubEvent(reqDoc.spaceCode, 'request_updated', { request: sanitizePublicRequest(reqDoc) });
        }
      }

      // 2. Purge expired or expired-quarantined packs & decrement dedup blob refs
      const allPacks = await storage.hubPacks.getAll();
      for (const pack of allPacks) {
        if (now >= pack.expiresAt || pack.status === 'EXPIRED') {
          for (const f of (pack.files || [])) {
            await releaseHubBlob(f.sha256);
          }
          await storage.hubPacks.delete(pack.id);
        }
      }

      if (storage.hubNotifications && typeof storage.hubNotifications.deleteExpired === 'function') {
        await storage.hubNotifications.deleteExpired(now);
      }

      // 3. Global 8.5 GB safety valve eviction (quarantined first -> oldest unverified >1MB)
      const blobs = await storage.hubBlobs.getAll();
      let usedBytes = blobs.reduce((sum, b) => sum + (b.size || 0), 0);
      if (usedBytes > HUB_STORAGE_SOFT_LIMIT_BYTES) {
        const remainingPacks = (await storage.hubPacks.getAll())
          .filter(p => p.status !== 'EXPIRED')
          .sort((a, b) => {
            if (a.status === 'QUARANTINED' && b.status !== 'QUARANTINED') return -1;
            if (b.status === 'QUARANTINED' && a.status !== 'QUARANTINED') return 1;
            return (a.verifiesOk - b.verifiesOk) || ((b.totalSize || 0) - (a.totalSize || 0));
          });

        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
        for (const p of remainingPacks) {
          if (usedBytes <= HUB_STORAGE_SOFT_LIMIT_BYTES * 0.9) break;
          const isOldUnverifiedHeavy = (p.verifiesOk || 0) === 0 && (p.totalSize || 0) > 1024 * 1024 && (now - (p.lastActivityAt || p.createdAt)) > sevenDaysMs;
          if (p.status === 'QUARANTINED' || isOldUnverifiedHeavy) {
            for (const f of (p.files || [])) {
              await releaseHubBlob(f.sha256);
              usedBytes -= (f.size || 0);
            }
            await storage.hubPacks.delete(p.id);
          }
        }
      }
    } catch (err) {
      console.warn('[HubCleanup Warning]:', err.message);
    }
  }

  async function isProtectedHubS3Key(key) {
    if (!key || !key.startsWith('hub_blobs/')) return false;
    const sha = key.slice('hub_blobs/'.length).split('/')[0];
    const blob = await storage.hubBlobs.get(sha);
    return Boolean(blob && (blob.refCount || 0) > 0);
  }

  function registerRoutes(app) {
    const hubUpload = multer({
      storage: multer.memoryStorage(),
      limits: {
        fileSize: HUB_MAX_FILE_SIZE,
        files: HUB_MAX_FILES_PER_PACK
      },
      fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (BLOCKED_EXTENSIONS.has(ext)) {
          return cb(new Error(`File type "${ext}" is blocked for security reasons.`));
        }
        cb(null, true);
      }
    });

    function resolveAuthenticatedUser(req) {
      if (req.user && req.user.userId) return req.user;
      const queryTok = (req.query && typeof req.query.token === 'string') ? req.query.token.trim() : '';
      const bodyTok = (req.body && typeof req.body.token === 'string') ? req.body.token.trim() : '';
      const candidate = queryTok || bodyTok;
      if (!candidate || !jwt) return null;
      try {
        const decoded = jwt.verify(candidate, JWT_SECRET);
        if (decoded && decoded.sid && typeof isSessionUsableSync === 'function' && !isSessionUsableSync(decoded)) {
          return null;
        }
        if (decoded && decoded.userId) {
          req.user = decoded;
          return decoded;
        }
      } catch (_) {}
      return null;
    }

    function isPrivateSpace(space) {
      return Boolean(space && space.visibility !== 'public');
    }

    function verifySpacePin(req, res, space, explicitPin = null) {
      if (!space || !space.pinHash) return true;
      const candidate = String(
        explicitPin !== null ? explicitPin : (req.headers['x-space-pin'] || req.query.pin || (req.body && req.body.pin) || '')
      ).trim();
      if (!candidate) {
        res.status(401).json({ error: 'PIN required to access this class Space.', requirePin: true });
        return false;
      }
      if (!checkPin(candidate, space.pinHash)) {
        res.status(403).json({ error: 'Incorrect Space PIN.', requirePin: true });
        return false;
      }
      if (needsRehash(space.pinHash)) {
        // Class created before salted hashing: upgrade it now that the PIN is known.
        space.pinHash = hashPin(candidate);
        storage.labSpaces.set(space).catch(() => {});
      }
      return true;
    }

    async function ensureSpaceAccess(req, res, space, options = {}) {
      const user = resolveAuthenticatedUser(req);
      if (!space) return { allowed: true, user, membership: null };

      if (!isPrivateSpace(space)) {
        if (!verifySpacePin(req, res, space, options.explicitPin ?? null)) return null;
        return { allowed: true, user, membership: null };
      }

      if (!user || !user.userId) {
        res.status(401).json({
          error: 'Please log in to join or access a private class.',
          requireAuth: true
        });
        return null;
      }

      let membership = await storage.spaceMemberships.get(user.userId, space.spaceCode);
      const explicitPinProvided = Boolean(
        options.explicitPin || req.headers['x-space-pin'] || req.query.pin || (req.body && req.body.pin)
      );

      if (!membership) {
        if (!verifySpacePin(req, res, space, options.explicitPin ?? null)) return null;
        const now = Date.now();
        membership = await storage.spaceMemberships.set({
          id: uuidv4(),
          userId: user.userId,
          userEmail: user.email || '',
          spaceCode: space.spaceCode,
          role: space.creatorKey === resolveActorKey(req) ? 'creator' : 'member',
          joinedAt: now,
          lastVisitedAt: now
        });
      } else if (explicitPinProvided) {
        if (!verifySpacePin(req, res, space, options.explicitPin ?? null)) return null;
      }

      const now = Date.now();
      const seenAt = membership ? (membership.lastVisitedAt || 0) : 0;
      if (membership && (now - seenAt > 60000 || (space.lastActivityAt || 0) > seenAt)) {
        membership = await storage.spaceMemberships.set({ ...membership, lastVisitedAt: now });
      }

      return { allowed: true, user, membership };
    }

    // ---- Real-Time Hub SSE Stream ----
    app.get('/api/hub/events', optionalAuth, async (req, res) => {
      const spaceCode = normalizeSpaceCode(req.query.spaceCode, 'PUBLIC');
      if (spaceCode !== 'PUBLIC') {
        const space = await storage.labSpaces.getByCode(spaceCode);
        if (!space || space.expiresAt <= Date.now()) return res.status(404).json({ error: 'Space not found.' });
        if (!(await ensureSpaceAccess(req, res, space))) return;
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();
      res.write(`event: connected\ndata: ${JSON.stringify({ spaceCode })}\n\n`);

      if (!hubEventSubscribers.has(spaceCode)) {
        hubEventSubscribers.set(spaceCode, new Set());
      }
      hubEventSubscribers.get(spaceCode).add(res);

      const keepAlive = setInterval(() => {
        try { res.write(': ping\n\n'); } catch (_) {}
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        const set = hubEventSubscribers.get(spaceCode);
        if (set) {
          set.delete(res);
          if (set.size === 0) hubEventSubscribers.delete(spaceCode);
        }
      });
    });

    // ---- Helper: Summarize directory counts without leaking private PIN contents ----
    function buildDirectoryEntries(directorySpaces, packs, requests) {
      const now = Date.now();
      const packCounts = new Map();
      const openReqCounts = new Map();
      for (const p of packs) {
        if (p.status === 'ACTIVE' && p.expiresAt > now) {
          packCounts.set(p.spaceCode, (packCounts.get(p.spaceCode) || 0) + 1);
        }
      }
      for (const r of requests) {
        if (r.status !== 'FULFILLED' && r.expiresAt > now) {
          openReqCounts.set(r.spaceCode, (openReqCounts.get(r.spaceCode) || 0) + 1);
        }
      }
      return directorySpaces.map(sp => ({
        ...sanitizePublicSpace(sp),
        packCount: packCounts.get(sp.spaceCode) || 0,
        openRequestCount: openReqCounts.get(sp.spaceCode) || 0
      }));
    }

    async function countLivePrivateClasses(memberships, now = Date.now()) {
      if (!memberships.length) return 0;
      const spaces = await storage.labSpaces.getByCodes(memberships.map(m => m.spaceCode));
      let count = 0;
      for (const m of memberships) {
        const sp = spaces.get(String(m.spaceCode || '').toUpperCase());
        if (sp && sp.expiresAt > now && isPrivateSpace(sp)) count++;
      }
      return count;
    }

    // ---- Home page badge: how many classes this user is in (no site-wide scans) ----
    app.get('/api/hub/my-classes-count', optionalAuth, async (req, res) => {
      const user = resolveAuthenticatedUser(req);
      if (!user || !user.userId) return res.status(401).json({ error: 'Please log in.', requireAuth: true });
      try {
        const memberships = await storage.spaceMemberships.listByUser(user.userId);
        res.json({ count: await countLivePrivateClasses(memberships) });
      } catch (err) {
        res.status(500).json({ error: 'Could not count your classes.' });
      }
    });

    // ---- Hub Overview & Storage Stats ----
    app.get('/api/hub/overview', optionalAuth, async (req, res) => {
      try {
        const user = resolveAuthenticatedUser(req);
        const [packs, requests, blobs, directorySpaces, memberships] = await Promise.all([
          storage.hubPacks.getAll(),
          storage.labRequests.getAll(),
          storage.hubBlobs.getAll(),
          storage.labSpaces.listDirectory(),
          (user && user.userId) ? storage.spaceMemberships.listByUser(user.userId) : Promise.resolve([])
        ]);
        const now = Date.now();
        const activePacks = packs.filter(p => p.status === 'ACTIVE' && p.expiresAt > now);
        const quarantinedPacks = packs.filter(p => p.status === 'QUARANTINED' && p.expiresAt > now);
        const openRequests = requests.filter(r => r.status !== 'FULFILLED' && r.expiresAt > now);
        const totalBlobBytes = blobs.reduce((s, b) => s + (b.size || 0), 0);
        const listedSpaces = buildDirectoryEntries(directorySpaces, packs, requests);

        const myClassesCount = await countLivePrivateClasses(memberships, now);

        const dynamicSubjectsSet = new Set();
        for (const p of activePacks) {
          if (p.subject && p.subject !== 'Other' && p.subject !== 'General') dynamicSubjectsSet.add(p.subject);
        }
        for (const r of requests) {
          if (r.expiresAt > now && r.subject && r.subject !== 'Other' && r.subject !== 'General') dynamicSubjectsSet.add(r.subject);
        }
        const dynamicSubjects = Array.from(dynamicSubjectsSet).sort((a, b) => a.localeCompare(b));

        res.json({
          subjects: dynamicSubjects,
          activePackCount: activePacks.length,
          quarantinedCount: quarantinedPacks.length,
          openRequestCount: openRequests.length,
          publicSpaces: listedSpaces.filter(s => s.visibility === 'public'),
          listedSpaces,
          listedClassesCount: listedSpaces.length,
          myClassesCount,
          storageUsedBytes: totalBlobBytes,
          storageLimitBytes: HUB_STORAGE_SOFT_LIMIT_BYTES,
          maxPackBytes: HUB_MAX_PACK_SIZE
        });
      } catch (err) {
        res.status(500).json({ error: 'Could not load Lab Hub overview.' });
      }
    });

    // ---- List Searchable Class Spaces Directory (Public + PIN-Locked Listed Classes) ----
    app.get('/api/hub/spaces', async (req, res) => {
      try {
        const q = String(req.query.q || '').trim().toLowerCase();
        const filter = String(req.query.filter || 'all').toLowerCase();
        const directorySpaces = await storage.labSpaces.listDirectory();
        const codes = directorySpaces.map(s => s.spaceCode);
        const [packs, requests] = await Promise.all([
          storage.hubPacks.summaryForSpaces(codes),
          storage.labRequests.summaryForSpaces(codes)
        ]);
        let list = buildDirectoryEntries(directorySpaces, packs.map(p => ({ ...p, status: 'ACTIVE', expiresAt: Infinity })), requests.map(r => ({ ...r, expiresAt: Infinity })));
        if (filter === 'open') list = list.filter(s => !s.requirePin);
        else if (filter === 'pin') list = list.filter(s => s.requirePin);
        if (q) {
          list = list.filter(s =>
            (s.name || '').toLowerCase().includes(q) ||
            (s.spaceCode || '').toLowerCase().includes(q) ||
            (s.description || '').toLowerCase().includes(q)
          );
        }
        res.json({ spaces: list });
      } catch (err) {
        res.status(500).json({ error: 'Could not list Class Spaces.' });
      }
    });

    // ---- Create & Join Class Lab Spaces ----
    app.post('/api/hub/spaces', optionalAuth, async (req, res) => {
      try {
        if (!checkSlidingIpLimit(hubSpaceRateLog, resolveActorKey(req), 15 * 60 * 1000, 25)) {
          return res.status(429).json({ error: 'Too many space creation attempts. Please wait a bit.' });
        }
        const name = String(req.body.name || '').trim().slice(0, 60);
        if (!name || name.length < 3) {
          return res.status(400).json({ error: 'Space name must be at least 3 characters.' });
        }
        let code = normalizeSpaceCode(req.body.spaceCode, '');
        if (!code) {
          code = 'LAB-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        }
        if (code === 'PUBLIC' || code.length < 4) {
          return res.status(400).json({ error: 'Space code must be 4-24 alphanumeric characters (and not PUBLIC).' });
        }
        const existing = await storage.labSpaces.getByCode(code);
        if (existing && existing.expiresAt > Date.now()) {
          return res.status(409).json({ error: `Space code "${code}" already exists. Try another code.` });
        }

        const visibility = ['public', 'class_pin', 'unlisted'].includes(req.body.visibility)
          ? req.body.visibility
          : 'class_pin';
        const user = resolveAuthenticatedUser(req);
        if (visibility !== 'public' && (!user || !user.userId)) {
          return res.status(401).json({
            error: 'Please log in to create a private class space.',
            requireAuth: true
          });
        }
        const rawPin = String(req.body.pin || '').trim();
        let pinHash = null;
        if (rawPin) {
          if (!/^\d{4,6}$/.test(rawPin)) {
            return res.status(400).json({ error: 'Optional PIN must be 4-6 digits.' });
          }
          pinHash = hashPin(rawPin);
        }

        const now = Date.now();
        const space = {
          id: uuidv4(),
          spaceCode: code,
          name,
          description: String(req.body.description || '').trim().slice(0, 200),
          visibility,
          pinHash,
          creatorKey: resolveActorKey(req),
          creatorEmail: (user && user.email) ? user.email : '',
          allowMemberUploads: true,
          allowAnonymousDrops: req.body.allowAnonymousDrops !== false,
          createdAt: now,
          lastActivityAt: now,
          expiresAt: now + HUB_SPACE_TTL_MS
        };
        await storage.labSpaces.set(space);
        if (user && user.userId && visibility !== 'public') {
          await storage.spaceMemberships.set({
            id: uuidv4(),
            userId: user.userId,
            userEmail: user.email || '',
            spaceCode: code,
            role: 'creator',
            joinedAt: now,
            lastVisitedAt: now
          });
        }
        res.json({ success: true, space: sanitizePublicSpace(space) });
      } catch (err) {
        res.status(500).json({ error: 'Failed to create Class Lab Space.' });
      }
    });

    // ---- Explicit Private Class Join Endpoint (Requires Login + Optional PIN) ----
    app.post('/api/hub/spaces/:code/join', optionalAuth, async (req, res) => {
      const code = normalizeSpaceCode(req.params.code, '');
      if (!code || code === 'PUBLIC') {
        return res.json({ success: true, joined: true, space: { spaceCode: 'PUBLIC', name: 'Public Community Library', visibility: 'public', requirePin: false } });
      }
      const space = await storage.labSpaces.getByCode(code);
      if (!space || space.expiresAt <= Date.now()) {
        return res.status(404).json({ error: 'Class Lab Space not found or expired.' });
      }
      const access = await ensureSpaceAccess(req, res, space, { autoJoin: true });
      if (!access) return;
      res.json({
        success: true,
        joined: true,
        space: sanitizePublicSpace(space),
        membership: access.membership
          ? { role: access.membership.role, joinedAt: access.membership.joinedAt, lastVisitedAt: access.membership.lastVisitedAt }
          : null
      });
    });

    app.get('/api/hub/spaces/:code', optionalAuth, async (req, res) => {
      const code = normalizeSpaceCode(req.params.code, '');
      if (!code || code === 'PUBLIC') {
        return res.json({ space: { spaceCode: 'PUBLIC', name: 'Public Community Library', visibility: 'public', requirePin: false } });
      }
      const space = await storage.labSpaces.getByCode(code);
      if (!space || space.expiresAt <= Date.now()) {
        return res.status(404).json({ error: 'Class Lab Space not found or expired.' });
      }
      const access = await ensureSpaceAccess(req, res, space);
      if (!access) return;
      res.json({
        space: sanitizePublicSpace(space),
        joined: Boolean(access.membership)
      });
    });

    // ---- Authenticated User Joined Private Classes List & Leave ----
    app.get('/api/hub/my-classes', optionalAuth, async (req, res) => {
      const user = resolveAuthenticatedUser(req);
      if (!user || !user.userId) {
        return res.status(401).json({ error: 'Please log in to view your joined private classes.', requireAuth: true });
      }
      try {
        const q = String(req.query.q || '').trim().toLowerCase();
        const now = Date.now();
        const memberships = await storage.spaceMemberships.listByUser(user.userId);
        const spacesByCode = await storage.labSpaces.getByCodes(memberships.map(m => m.spaceCode));

        // Keep only live private classes; drop memberships of expired/deleted ones.
        const live = [];
        for (const m of memberships) {
          const space = spacesByCode.get(String(m.spaceCode || '').toUpperCase());
          if (!space || space.expiresAt <= now) {
            await storage.spaceMemberships.delete(user.userId, m.spaceCode);
            continue;
          }
          if (isPrivateSpace(space)) live.push({ m, space });
        }

        // Count only within this user's classes, fetching just the fields needed.
        const codes = live.map(x => x.space.spaceCode);
        const [packs, requests] = await Promise.all([
          storage.hubPacks.summaryForSpaces(codes),
          storage.labRequests.summaryForSpaces(codes)
        ]);
        const selfKey = `u:${user.userId}`;
        const seenBySpace = new Map(live.map(({ m, space }) => [space.spaceCode, m.lastVisitedAt || m.joinedAt || 0]));
        const tally = new Map(codes.map(c => [c, { files: 0, asks: 0, fresh: 0 }]));
        for (const p of packs) {
          const t = tally.get(p.spaceCode);
          if (!t) continue;
          t.files++;
          if (p.authorKey !== selfKey && (p.createdAt || 0) > seenBySpace.get(p.spaceCode)) t.fresh++;
        }
        for (const r of requests) {
          const t = tally.get(r.spaceCode);
          if (!t) continue;
          if (r.status !== 'FULFILLED') t.asks++;
          if (r.requesterKey !== selfKey && (r.createdAt || 0) > seenBySpace.get(r.spaceCode)) t.fresh++;
        }

        const joined = [];
        for (const { m, space } of live) {
          const t = tally.get(space.spaceCode);
          const entry = {
            ...sanitizePublicSpace(space),
            role: m.role || 'member',
            joinedAt: m.joinedAt || space.createdAt,
            lastVisitedAt: m.lastVisitedAt || m.joinedAt || space.lastActivityAt,
            packCount: t.files,
            openRequestCount: t.asks,
            newCount: t.fresh
          };
          if (q) {
            const match =
              (entry.name || '').toLowerCase().includes(q) ||
              (entry.spaceCode || '').toLowerCase().includes(q) ||
              (entry.description || '').toLowerCase().includes(q);
            if (!match) continue;
          }
          joined.push(entry);
        }
        // Classes with new posts first, then most recently active.
        joined.sort((a, b) =>
          ((b.newCount > 0) - (a.newCount > 0)) ||
          ((b.lastActivityAt || 0) - (a.lastActivityAt || 0))
        );

        res.json({ classes: joined, count: joined.length });
      } catch (err) {
        res.status(500).json({ error: 'Could not load your private classes.' });
      }
    });

    app.delete('/api/hub/my-classes/:code', optionalAuth, async (req, res) => {
      const user = resolveAuthenticatedUser(req);
      if (!user || !user.userId) {
        return res.status(401).json({ error: 'Please log in first.', requireAuth: true });
      }
      const code = normalizeSpaceCode(req.params.code, '');
      if (!code || code === 'PUBLIC') {
        return res.status(400).json({ error: 'Invalid class code.' });
      }
      await storage.spaceMemberships.delete(user.userId, code);
      res.json({ success: true, leftCode: code });
    });

    // ---- Lab Requests & Upload Claims (Scene 1 Fix) ----
    app.get('/api/hub/requests', optionalAuth, async (req, res) => {
      const spaceCode = normalizeSpaceCode(req.query.spaceCode, 'PUBLIC');
      if (spaceCode !== 'PUBLIC') {
        const space = await storage.labSpaces.getByCode(spaceCode);
        if (!space || space.expiresAt <= Date.now()) return res.status(404).json({ error: 'Space not found.' });
        if (!(await ensureSpaceAccess(req, res, space))) return;
      }
      const rawSubject = String(req.query.subject || '').trim();
      const subjectFilter = (rawSubject && rawSubject.toLowerCase() !== 'all') ? rawSubject.toLowerCase() : null;
      const q = String(req.query.q || '').trim().toLowerCase();
      const sort = String(req.query.sort || 'verified').toLowerCase();
      let list = await storage.labRequests.list(spaceCode);
      const availableSubjects = Array.from(new Set(list.map(r => (r.subject || '').trim()).filter(Boolean)));
      if (subjectFilter) {
        list = list.filter(r => (r.subject || '').trim().toLowerCase() === subjectFilter);
      }
      if (q) {
        list = list.filter(r =>
          (r.title || '').toLowerCase().includes(q) ||
          (r.experimentLabel || '').toLowerCase().includes(q) ||
          (r.subject || '').toLowerCase().includes(q) ||
          (r.notes || '').toLowerCase().includes(q)
        );
      }
      const mapped = list.map(sanitizePublicRequest);
      sortByOption(mapped, sort, (a, b) => {
        const aDone = a.status === 'FULFILLED' ? 1 : 0;
        const bDone = b.status === 'FULFILLED' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return ((b.waitingCount || 0) - (a.waitingCount || 0)) || ((b.createdAt || 0) - (a.createdAt || 0));
      });
      res.json({ requests: mapped, availableSubjects });
    });

    app.post('/api/hub/requests', optionalAuth, async (req, res) => {
      try {
        if (!checkSlidingIpLimit(hubRequestRateLog, resolveActorKey(req), 10 * 60 * 1000, 40)) {
          return res.status(429).json({ error: 'Too many requests posted. Please wait a few minutes.' });
        }
        const spaceCode = normalizeSpaceCode(req.body.spaceCode, 'PUBLIC');
        let space = null;
        if (spaceCode !== 'PUBLIC') {
          space = await storage.labSpaces.getByCode(spaceCode);
          if (!space || space.expiresAt <= Date.now()) return res.status(404).json({ error: 'Space not found.' });
          if (!(await ensureSpaceAccess(req, res, space))) return;
        }
        const title = String(req.body.title || '').trim().slice(0, 90);
        if (!title || title.length < 3) {
          return res.status(400).json({ error: 'Request title must be at least 3 characters.' });
        }
        const subject = normalizeSubject(req.body.subject);
        const experimentLabel = String(req.body.experimentLabel || hubHealth.extractExperimentLabel(title) || 'General').trim().slice(0, 24);
        const actorKey = resolveActorKey(req);
        const watcherKeys = resolveWatcherKeys(req);
        const now = Date.now();

        const reqDoc = {
          id: uuidv4(),
          spaceCode,
          subject,
          experimentLabel,
          title,
          notes: String(req.body.notes || '').trim().slice(0, 240),
          requesterKey: actorKey,
          waitingCount: 1,
          waitingKeys: [actorKey],
          watcherKeys,
          claim: { active: false, claimedByKey: '', claimLabel: '', claimedAt: 0, claimExpiresAt: 0 },
          fulfilledPackId: '',
          status: 'OPEN',
          createdAt: now,
          expiresAt: now + HUB_INITIAL_TTL_MS
        };
        await storage.labRequests.set(reqDoc);
        if (space) {
          space.lastActivityAt = now;
          await storage.labSpaces.set(space);
        }
        const publicReq = sanitizePublicRequest(reqDoc);
        broadcastHubEvent(spaceCode, 'request_created', { request: publicReq });
        res.json({ success: true, request: publicReq });
        notifyNewRequest(reqDoc, space, req).catch(err => {
          console.warn('[HubAlert] New request notify error:', err && err.message ? err.message : err);
        });
      } catch (err) {
        res.status(500).json({ error: 'Could not post lab request.' });
      }
    });

    app.post('/api/hub/requests/:id/wait', optionalAuth, async (req, res) => {
      await withKeyedLock(hubRequestLocks, req.params.id, async () => {
        const reqDoc = await storage.labRequests.get(req.params.id);
        if (!reqDoc || reqDoc.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Request not found.' });
        }
        if (reqDoc.spaceCode && reqDoc.spaceCode !== 'PUBLIC') {
          const space = await storage.labSpaces.getByCode(reqDoc.spaceCode);
          if (space && !(await ensureSpaceAccess(req, res, space))) return;
        }
        const actorKey = resolveActorKey(req);
        const callerWatchers = resolveWatcherKeys(req);
        const keys = Array.isArray(reqDoc.waitingKeys) ? reqDoc.waitingKeys : [];
        const existingWatchers = Array.isArray(reqDoc.watcherKeys) ? reqDoc.watcherKeys : [];
        const mergedWatchers = Array.from(new Set([...existingWatchers, ...callerWatchers]));
        const alreadyWaiting = keys.includes(actorKey);
        if (!alreadyWaiting || mergedWatchers.length !== existingWatchers.length) {
          if (!alreadyWaiting) keys.push(actorKey);
          reqDoc.waitingKeys = keys;
          reqDoc.waitingCount = keys.length;
          reqDoc.watcherKeys = mergedWatchers;
          await storage.labRequests.set(reqDoc);
        }
        const publicReq = sanitizePublicRequest(reqDoc);
        broadcastHubEvent(reqDoc.spaceCode, 'request_updated', { request: publicReq });
        res.json({ success: true, alreadyWaiting, request: publicReq });
      });
    });

    app.post('/api/hub/requests/:id/claim', optionalAuth, async (req, res) => {
      await withKeyedLock(hubRequestLocks, req.params.id, async () => {
        const reqDoc = await storage.labRequests.get(req.params.id);
        if (!reqDoc || reqDoc.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Request not found.' });
        }
        if (reqDoc.spaceCode && reqDoc.spaceCode !== 'PUBLIC') {
          const space = await storage.labSpaces.getByCode(reqDoc.spaceCode);
          if (space && !(await ensureSpaceAccess(req, res, space))) return;
        }
        if (reqDoc.status === 'FULFILLED') {
          return res.status(409).json({ error: 'This request already has uploaded files!' });
        }

        const now = Date.now();
        const actorKey = resolveActorKey(req);
        const anonymous = req.body && req.body.anonymous !== false;
        const customName = (!anonymous && req.body && req.body.displayName)
          ? String(req.body.displayName).trim().slice(0, 32)
          : '';
        const claimLabel = customName ? `${customName} is uploading now` : 'A batchmate is uploading now';
        const claimData = {
          active: true,
          claimedByKey: actorKey,
          claimLabel,
          claimedAt: now,
          claimExpiresAt: now + HUB_CLAIM_TTL_MS
        };

        const atomicRes = await storage.labRequests.claimAtomic(reqDoc.id, actorKey, claimData, now);
        if (!atomicRes.ok) {
          const msg = atomicRes.request && atomicRes.request.status === 'FULFILLED'
            ? 'This request already has uploaded files!'
            : 'Another classmate is currently uploading files for this request.';
          return res.status(409).json({ error: msg });
        }

        const publicReq = sanitizePublicRequest(atomicRes.request);
        broadcastHubEvent(atomicRes.request.spaceCode, 'request_claimed', { request: publicReq });
        res.json({ success: true, request: publicReq });
      });
    });

    async function handleReleaseClaim(req, res) {
      await withKeyedLock(hubRequestLocks, req.params.id, async () => {
        const reqDoc = await storage.labRequests.get(req.params.id);
        if (!reqDoc || reqDoc.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Request not found.' });
        }
        if (reqDoc.spaceCode && reqDoc.spaceCode !== 'PUBLIC') {
          const space = await storage.labSpaces.getByCode(reqDoc.spaceCode);
          if (space && !(await ensureSpaceAccess(req, res, space))) return;
        }
        if (reqDoc.status === 'FULFILLED') {
          return res.json({ success: true, request: sanitizePublicRequest(reqDoc) });
        }

        const actorKey = resolveActorKey(req);
        const atomicRes = await storage.labRequests.unclaimAtomic(reqDoc.id, actorKey);
        if (!atomicRes.ok) {
          return res.status(409).json({ error: 'Claim is held by another classmate.', request: sanitizePublicRequest(atomicRes.request || reqDoc) });
        }

        const publicReq = sanitizePublicRequest(atomicRes.request);
        broadcastHubEvent(atomicRes.request.spaceCode, 'request_updated', { request: publicReq });
        res.json({ success: true, request: publicReq });
      });
    }

    app.post('/api/hub/requests/:id/unclaim', optionalAuth, handleReleaseClaim);
    app.delete('/api/hub/requests/:id/claim', optionalAuth, handleReleaseClaim);

    // ---- AI Auto-Router Preview ----
    app.post('/api/hub/classify', async (req, res) => {
      try {
        const filesInfo = Array.isArray(req.body.files) ? req.body.files : [];
        const titleHint = String(req.body.title || '');
        const result = await aiService.classifyLabPack({ filesInfo, titleHint });
        res.json(result);
      } catch (err) {
        res.json(hubHealth.heuristicClassifyPack([], String(req.body.title || '')));
      }
    });

    // ---- Pre-Upload Health Inspection (Compiler + Syntax + Magic Header Preview) ----
    app.post('/api/hub/inspect', optionalAuth, async (req, res) => {
      try {
        const items = Array.isArray(req.body.files) ? req.body.files.slice(0, HUB_MAX_FILES_PER_PACK) : [];
        const normalized = items.map(item => {
          const safeName = sanitizeFilename(item && (item.name || item.originalName || 'file.txt'));
          const text = typeof (item && item.content) === 'string' ? item.content.slice(0, 260 * 1024) : '';
          return { safeName, buffer: Buffer.from(text, 'utf8') };
        });

        const results = [];
        for (const item of normalized) {
          const report = await hubHealth.inspectFileHealthAsync(item.buffer, item.safeName, normalized);
          results.push({
            name: item.safeName,
            ok: !hubHealth.isBlockingHealthStatus(report.healthStatus),
            healthStatus: report.healthStatus,
            healthReason: report.healthReason
          });
        }
        res.json({ results });
      } catch (err) {
        res.status(500).json({ error: 'Health inspection failed.' });
      }
    });

    async function sendWebPushToSubscriptions(subs, payloadObj) {
      const keys = initWebPushVapid();
      if (!webPush || !keys) {
        return { attempted: 0, sent: 0, failed: 0, purged: 0, errors: ['VAPID push keys not configured'] };
      }
      const list = Array.isArray(subs) ? subs : [];
      const sentEndpoints = new Map(); // endpoint -> { sub, ackTokens[] }
      for (const subRec of list) {
        if (!subRec || !subRec.subscription || !subRec.endpoint) continue;
        if (!sentEndpoints.has(subRec.endpoint)) {
          sentEndpoints.set(subRec.endpoint, { subscription: subRec.subscription, ackTokens: [] });
        }
        const meta = sentEndpoints.get(subRec.endpoint);
        const perKeyAck = payloadObj && payloadObj._ackByRecipientKey && payloadObj._ackByRecipientKey[subRec.recipientKey];
        if (perKeyAck && !meta.ackTokens.some(a => a.id === perKeyAck.id)) {
          meta.ackTokens.push(perKeyAck);
        }
      }
      const basePayload = { ...(payloadObj || {}) };
      delete basePayload._ackByRecipientKey;
      const summary = { attempted: 0, sent: 0, failed: 0, purged: 0, errors: [] };

      await Promise.allSettled(Array.from(sentEndpoints.entries()).map(async ([endpoint, entry]) => {
        summary.attempted += 1;
        const shortEndpoint = String(endpoint).slice(0, 64);
        const perEndpointPayload = JSON.stringify({
          ...basePayload,
          ...(entry.ackTokens.length > 0 ? { ackTokens: entry.ackTokens } : {})
        });
        try {
          const pushRes = await webPush.sendNotification(entry.subscription, perEndpointPayload, {
            TTL: 86400,
            urgency: 'high'
          });
          summary.sent += 1;
          console.log(`[HubPush] Delivered (${(pushRes && pushRes.statusCode) || 201}) -> ${shortEndpoint}...`);
        } catch (pushErr) {
          summary.failed += 1;
          const status = pushErr && pushErr.statusCode ? Number(pushErr.statusCode) : 0;
          const detail = (pushErr && (pushErr.body || pushErr.message)) ? String(pushErr.body || pushErr.message).trim().slice(0, 180) : 'Unknown push error';
          summary.errors.push(status ? `HTTP ${status}: ${detail}` : detail);
          console.warn(`[HubPush] Delivery failed (status=${status || 'net'}) -> ${shortEndpoint}... : ${detail}`);
          // Purge gone endpoints (404/410) as well as VAPID-key/auth mismatched endpoints (400/401/403) so clients cleanly re-subscribe
          if (status === 400 || status === 401 || status === 403 || status === 404 || status === 410) {
            summary.purged += 1;
            await storage.pushSubscriptions.deleteByEndpoint(endpoint);
          }
        }
      }));
      return summary;
    }

    async function sendFcmToTokens(tokenRecords, payloadObj) {
      const sa = loadFirebaseServiceAccount();
      if (!sa) {
        return { attempted: 0, sent: 0, failed: 0, purged: 0, errors: ['Firebase service account not configured'] };
      }
      const list = Array.isArray(tokenRecords) ? tokenRecords : [];
      const byToken = new Map();
      for (const rec of list) {
        if (!rec || !rec.token) continue;
        if (!byToken.has(rec.token)) byToken.set(rec.token, { ackTokens: [], ids: [] });
        const entry = byToken.get(rec.token);
        const perKeyAck = payloadObj && payloadObj._ackByRecipientKey && payloadObj._ackByRecipientKey[rec.recipientKey];
        if (perKeyAck && !entry.ackTokens.some(a => a.id === perKeyAck.id)) {
          entry.ackTokens.push(perKeyAck);
          entry.ids.push(perKeyAck.id);
        }
      }
      const summary = { attempted: 0, sent: 0, failed: 0, purged: 0, errors: [] };
      if (byToken.size === 0) return summary;

      const accessToken = await getFcmAccessToken(sa);
      const endpointUrl = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`;

      await Promise.allSettled(Array.from(byToken.entries()).map(async ([token, meta]) => {
        summary.attempted += 1;
        const shortTok = String(token).slice(0, 28);
        const messageBody = {
          message: {
            token,
            android: {
              priority: 'HIGH',
              ttl: '86400s'
            },
            data: {
              type: payloadObj.isTest ? 'LAB_PUSH_TEST' : String(payloadObj.type || 'LAB_REQUEST_UPLOADED'),
              kind: String(payloadObj.kind || 'request_fulfilled'),
              title: String(payloadObj.title || 'LabDrop Hub: Resource Uploaded'),
              message: String(payloadObj.message || 'Someone uploaded a requested lab resource!'),
              url: String(payloadObj.url || '/community.html'),
              requestId: String(payloadObj.requestId || ''),
              packId: String(payloadObj.packId || ''),
              spaceCode: String(payloadObj.spaceCode || 'PUBLIC'),
              notificationIds: JSON.stringify(meta.ids.length > 0 ? meta.ids : (payloadObj.notificationIds || [])),
              ackTokens: JSON.stringify(meta.ackTokens),
              isTest: payloadObj.isTest ? '1' : '0'
            }
          }
        };
        try {
          const res = await fetch(endpointUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(messageBody)
          });
          const resData = await res.json().catch(() => ({}));
          if (res.ok) {
            summary.sent += 1;
            console.log(`[HubFCM] Delivered -> ${shortTok}...`);
          } else {
            summary.failed += 1;
            const errMsg = (resData && resData.error && resData.error.message) || `HTTP ${res.status}`;
            const errDetails = JSON.stringify((resData && resData.error && resData.error.details) || []);
            summary.errors.push(errMsg);
            console.warn(`[HubFCM] Delivery failed (status=${res.status}) -> ${shortTok}... : ${errMsg}`);
            if (res.status === 404 || /UNREGISTERED|SENDER_ID_MISMATCH|INVALID_ARGUMENT/i.test(errDetails + ' ' + errMsg)) {
              summary.purged += 1;
              await storage.devicePushTokens.deleteByToken(token);
            }
          }
        } catch (fcmErr) {
          summary.failed += 1;
          summary.errors.push(fcmErr.message || 'Network error');
          console.warn(`[HubFCM] Delivery error -> ${shortTok}... : ${fcmErr.message}`);
        }
      }));
      return summary;
    }

    /**
     * Fan a Lab Hub alert out over Web Push (website) and Firebase Cloud Messaging (Android app).
     *  - recipientKeys: targeted alert (e.g. members of a class); also stored in each recipient's inbox
     *    so the in-app poller and Android sync job pick it up even if a push is missed.
     *  - broadcast: true -> every registered browser/device that hasn't opted out of public request alerts.
     *  - excludeKeys: never notify these (the person who triggered the event).
     */
    async function dispatchHubAlert(opts) {
      const exclude = new Set((opts.excludeKeys || []).filter(Boolean));
      const now = Date.now();
      const pushPayloadObj = {
        type: opts.type,
        kind: opts.kind,
        title: opts.title,
        message: opts.message,
        url: opts.url,
        requestId: opts.requestId || '',
        packId: opts.packId || '',
        spaceCode: opts.spaceCode || 'PUBLIC',
        tag: `labdrop-${opts.kind}-${opts.packId || opts.requestId || now}`,
        notificationIds: []
      };

      let subs = [];
      let tokens = [];
      if (opts.broadcast) {
        const optedOut = await storage.notifyPrefs.listOptOutKeys('');
        const blocked = (k) => exclude.has(k) || optedOut.has(k);
        const [allSubs, allTokens] = await Promise.all([
          storage.pushSubscriptions.listAll(),
          storage.devicePushTokens.listAll()
        ]);
        // A browser/device can be bound to several keys (account + device); skip it if any of them is blocked.
        const blockedEndpoints = new Set(allSubs.filter(x => blocked(x.recipientKey)).map(x => x.endpoint));
        const blockedTokens = new Set(allTokens.filter(x => blocked(x.recipientKey)).map(x => x.token));
        subs = allSubs.filter(x => !blockedEndpoints.has(x.endpoint));
        tokens = allTokens.filter(x => !blockedTokens.has(x.token));
        pushPayloadObj.notificationIds = [uuidv4()]; // shared id lets clients de-duplicate repeats
      } else {
        const recipientKeys = Array.from(new Set(opts.recipientKeys || [])).filter(k => k && !exclude.has(k));
        if (recipientKeys.length === 0) return;
        const ackByRecipientKey = {};
        await Promise.allSettled(recipientKeys.map(recipientKey => {
          const notifId = uuidv4();
          pushPayloadObj.notificationIds.push(notifId);
          ackByRecipientKey[recipientKey] = { id: notifId, recipientKey, sig: signPushAckToken(notifId, recipientKey) };
          return storage.hubNotifications.add({
            id: notifId,
            recipientKey,
            kind: opts.kind,
            requestId: opts.requestId || '',
            packId: opts.packId || '',
            spaceCode: opts.spaceCode || 'PUBLIC',
            subject: opts.subject || '',
            experimentLabel: opts.experimentLabel || '',
            requestTitle: opts.requestTitle || '',
            packTitle: opts.packTitle || '',
            title: opts.title,
            message: opts.message,
            url: opts.url,
            read: false,
            createdAt: now,
            expiresAt: now + HUB_NOTIFICATION_TTL_MS
          });
        }));
        pushPayloadObj._ackByRecipientKey = ackByRecipientKey;
        [subs, tokens] = await Promise.all([
          storage.pushSubscriptions.listByKeys(recipientKeys),
          storage.devicePushTokens.listByKeys(recipientKeys)
        ]);
      }

      const tasks = [];
      if (subs.length > 0 && webPush && initWebPushVapid()) {
        tasks.push(sendWebPushToSubscriptions(subs, pushPayloadObj)
          .catch(err => console.warn(`[HubPush] ${opts.kind} dispatch failed:`, err.message)));
      }
      if (tokens.length > 0 && loadFirebaseServiceAccount()) {
        tasks.push(sendFcmToTokens(tokens, pushPayloadObj)
          .catch(err => console.warn(`[HubFCM] ${opts.kind} dispatch failed:`, err.message)));
      }
      await Promise.allSettled(tasks);
      const uniqueEndpoints = new Set(subs.map(x => x.endpoint)).size;
      const uniqueTokens = new Set(tokens.map(x => x.token)).size;
      console.log(`[HubAlert] ${opts.kind} -> ${uniqueEndpoints} browser(s), ${uniqueTokens} Android device(s)`);
    }

    // Members of a private class who haven't muted it, as recipient keys.
    async function listClassAlertKeys(spaceCode) {
      const [members, muted] = await Promise.all([
        storage.spaceMemberships.listBySpace(spaceCode),
        storage.notifyPrefs.listOptOutKeys(spaceCode)
      ]);
      return members
        .map(m => `u:${m.userId}`)
        .filter(k => !muted.has(k));
    }

    function shortText(str, max) {
      const t = String(str || '').trim();
      return t.length > max ? `${t.slice(0, max - 1)}…` : t;
    }

    async function notifyNewRequest(reqDoc, space, req) {
      const isClass = reqDoc.spaceCode !== 'PUBLIC' && space;
      const where = isClass ? space.name : 'Lab Hub';
      const label = [reqDoc.subject, reqDoc.experimentLabel].filter(x => x && x !== 'General').join(' · ');
      const base = {
        type: 'LAB_REQUEST_CREATED',
        kind: isClass ? 'class_request' : 'public_request',
        title: `${shortText(where, 40)}: someone needs "${shortText(reqDoc.title, 60)}"`,
        message: `${label ? `${label}. ` : ''}Have it? Tap to share it.`,
        url: isClass
          ? `/community.html?space=${encodeURIComponent(reqDoc.spaceCode)}#reqCard_${reqDoc.id}`
          : `/community.html#reqCard_${reqDoc.id}`,
        requestId: reqDoc.id,
        spaceCode: reqDoc.spaceCode,
        subject: reqDoc.subject,
        experimentLabel: reqDoc.experimentLabel,
        requestTitle: reqDoc.title,
        excludeKeys: resolveWatcherKeys(req)
      };
      if (isClass) {
        if (!isPrivateSpace(space)) return; // open class boards behave like the public board's sub-feed
        await dispatchHubAlert({ ...base, recipientKeys: await listClassAlertKeys(reqDoc.spaceCode) });
      } else {
        await dispatchHubAlert({ ...base, broadcast: true });
      }
    }

    async function notifyClassPackPublished(pack, space, req, alreadyNotifiedKeys = []) {
      if (!space || !isPrivateSpace(space)) return;
      const label = [pack.subject, pack.experimentLabel].filter(x => x && x !== 'General').join(' · ');
      await dispatchHubAlert({
        type: 'CLASS_PACK_PUBLISHED',
        kind: 'class_pack',
        title: `New in ${shortText(space.name, 40)}: ${shortText(pack.title, 60)}`,
        message: `${pack.displayAuthor || 'A classmate'} shared ${pack.files.length} file${pack.files.length === 1 ? '' : 's'}${label ? ` for ${label}` : ''}.`,
        url: `/community.html?space=${encodeURIComponent(pack.spaceCode)}#packCard_${pack.id}`,
        packId: pack.id,
        spaceCode: pack.spaceCode,
        subject: pack.subject,
        experimentLabel: pack.experimentLabel,
        packTitle: pack.title,
        recipientKeys: await listClassAlertKeys(pack.spaceCode),
        excludeKeys: [...resolveWatcherKeys(req), ...alreadyNotifiedKeys]
      });
    }

    async function dispatchRequestFulfilledNotifications(reqDoc, pack, uploaderReq) {
      if (!reqDoc || !pack) return;
      const now = Date.now();
      const uploaderKeys = new Set(resolveWatcherKeys(uploaderReq));
      const candidates = new Set([
        reqDoc.requesterKey,
        ...(Array.isArray(reqDoc.waitingKeys) ? reqDoc.waitingKeys : []),
        ...(Array.isArray(reqDoc.watcherKeys) ? reqDoc.watcherKeys : [])
      ].filter(Boolean));

      const recipientKeys = Array.from(candidates).filter(k => !uploaderKeys.has(k));
      if (recipientKeys.length === 0) return;

      const spaceQuery = (pack.spaceCode && pack.spaceCode !== 'PUBLIC')
        ? `?space=${encodeURIComponent(pack.spaceCode)}`
        : '';
      const targetUrl = `/community.html${spaceQuery}#packCard_${pack.id}`;
      const title = `Uploaded: ${pack.title}`;
      const message = `Someone uploaded "${pack.title}" for your requested ${reqDoc.subject || 'Lab'} (${reqDoc.experimentLabel || 'General'}) resource!`;

      const createdIds = [];
      const ackByRecipientKey = {};
      await Promise.allSettled(recipientKeys.map(recipientKey => {
        const notifId = uuidv4();
        createdIds.push(notifId);
        ackByRecipientKey[recipientKey] = {
          id: notifId,
          recipientKey,
          sig: signPushAckToken(notifId, recipientKey)
        };
        return storage.hubNotifications.add({
          id: notifId,
          recipientKey,
          requestId: reqDoc.id,
          packId: pack.id,
          spaceCode: pack.spaceCode || 'PUBLIC',
          subject: reqDoc.subject || '',
          experimentLabel: reqDoc.experimentLabel || '',
          requestTitle: reqDoc.title || '',
          packTitle: pack.title || '',
          title,
          message,
          url: targetUrl,
          read: false,
          createdAt: now,
          expiresAt: now + HUB_NOTIFICATION_TTL_MS
        });
      }));

      const pushPayloadObj = {
        title,
        message,
        url: targetUrl,
        requestId: reqDoc.id,
        packId: pack.id,
        spaceCode: pack.spaceCode || 'PUBLIC',
        notificationIds: createdIds,
        _ackByRecipientKey: ackByRecipientKey
      };

      const dispatchTasks = [];
      if (webPush && initWebPushVapid()) {
        dispatchTasks.push((async () => {
          try {
            const subs = await storage.pushSubscriptions.listByKeys(recipientKeys);
            if (subs.length > 0) {
              await sendWebPushToSubscriptions(subs, pushPayloadObj);
            } else {
              console.log(`[HubPush] No web push subscriptions registered for recipientKeys (${recipientKeys.join(', ')})`);
            }
          } catch (err) {
            console.warn('[HubPush] Dispatch failed:', err.message);
          }
        })());
      }
      if (loadFirebaseServiceAccount()) {
        dispatchTasks.push((async () => {
          try {
            const tokens = await storage.devicePushTokens.listByKeys(recipientKeys);
            if (tokens.length > 0) {
              await sendFcmToTokens(tokens, pushPayloadObj);
            } else {
              console.log(`[HubFCM] No Android FCM tokens registered for recipientKeys (${recipientKeys.join(', ')})`);
            }
          } catch (err) {
            console.warn('[HubFCM] Dispatch failed:', err.message);
          }
        })());
      }
      if (dispatchTasks.length > 0) {
        await Promise.allSettled(dispatchTasks);
      }
    }

    // ---- Publish Lab Pack (Health Shield + Synchronized Fulfillment + Deduplication) ----
    app.post('/api/hub/packs', optionalAuth, (req, res) => {
      let clientAborted = false;
      req.on('aborted', () => { clientAborted = true; });
      res.on('close', () => { if (!res.writableEnded) clientAborted = true; });

      hubUpload.array('files', HUB_MAX_FILES_PER_PACK)(req, res, async (uploadErr) => {
        if (clientAborted || req.aborted || res.destroyed) {
          return;
        }
        if (uploadErr) {
          return res.status(400).json({ error: uploadErr.message || 'Upload rejected.' });
        }
        try {
          if (!checkSlidingIpLimit(hubPublishRateLog, resolveActorKey(req), 10 * 60 * 1000, 30)) {
            return res.status(429).json({ error: 'Publishing rate limit reached. Try again shortly.' });
          }
          const spaceCode = normalizeSpaceCode(req.body.spaceCode, 'PUBLIC');
          let space = null;
          if (spaceCode !== 'PUBLIC') {
            space = await storage.labSpaces.getByCode(spaceCode);
            if (!space || space.expiresAt <= Date.now()) {
              return res.status(404).json({ error: 'Target Class Space not found.' });
            }
            if (!(await ensureSpaceAccess(req, res, space))) return;
          }

          const uploaded = Array.isArray(req.files) ? req.files : [];
          if (uploaded.length === 0) {
            return res.status(400).json({ error: 'Please select at least 1 valid file to publish.' });
          }

          const totalSize = uploaded.reduce((sum, f) => sum + (f.size || f.buffer.length || 0), 0);
          if (totalSize > HUB_MAX_PACK_SIZE) {
            return res.status(413).json({
              error: `Pack exceeds ${Math.round(HUB_MAX_PACK_SIZE / (1024 * 1024))} MB limit for long-term Lab Hub storage.`
            });
          }

          // 1. Pre-Publish Health Shield Check BEFORE touching R2 (blocks corrupted AND broken syntax files)
          const normalizedUploads = uploaded.map(f => ({
            file: f,
            safeName: sanitizeFilename(f.originalname),
            buffer: f.buffer
          }));
          const healthReports = [];
          const blockedFiles = [];
          for (const item of normalizedUploads) {
            const report = await hubHealth.inspectFileHealthAsync(item.buffer, item.safeName, normalizedUploads);
            healthReports.push({ file: item.file, safeName: item.safeName, report });
            if (hubHealth.isBlockingHealthStatus(report.healthStatus)) {
              blockedFiles.push(`${item.safeName}: ${report.healthReason}`);
            }
          }

          if (blockedFiles.length > 0) {
            return res.status(400).json({
              error: `Health Shield rejected broken/corrupted file(s): ${blockedFiles.join('; ')}`,
              healthBlocked: true,
              corruptedFiles: blockedFiles
            });
          }

          // 2. AI Auto-Router Classification (when subject is Auto/empty or to infer experiment slot)
          const requestedSubject = String(req.body.subject || '').trim();
          const titleInput = String(req.body.title || '').trim().slice(0, 90);
          const autoClassified = await aiService.classifyLabPack({
            filesInfo: healthReports.map(h => ({ originalName: h.safeName, textSnippet: h.report.textSnippet })),
            titleHint: titleInput
          });

          const finalSubject = (!requestedSubject || requestedSubject.toLowerCase() === 'auto')
            ? autoClassified.subject
            : normalizeSubject(requestedSubject);
          const finalExp = String(req.body.experimentLabel || autoClassified.experimentLabel || 'General').trim().slice(0, 24);
          const finalTitle = titleInput || autoClassified.suggestedTitle;

          const targetRequestId = String(req.body.requestId || '').trim();
          const actorKey = resolveActorKey(req);

          const executeSynchronizedPublish = async () => {
            if (clientAborted || req.aborted || res.destroyed) {
              return { aborted: true };
            }

            const now = Date.now();
            if (targetRequestId) {
              const reqDoc = await storage.labRequests.get(targetRequestId);
              if (!reqDoc || reqDoc.expiresAt <= now || reqDoc.spaceCode !== spaceCode) {
                return { status: 404, error: 'Linked lab request not found or expired.' };
              }
              if (reqDoc.status === 'FULFILLED') {
                return { status: 409, error: 'This request was just fulfilled by another simultaneous upload!' };
              }
              if (reqDoc.claim && reqDoc.claim.active && reqDoc.claim.claimExpiresAt > now && reqDoc.claim.claimedByKey && reqDoc.claim.claimedByKey !== actorKey) {
                return { status: 409, error: 'Another classmate is currently uploading files for this request.' };
              }
            }

            // 3. Synchronized Deduplicated Blob Storage
            const storedFiles = [];
            for (const item of healthReports) {
              const blob = await storeHubBlob(item.file.buffer, item.file.mimetype);
              storedFiles.push({
                id: uuidv4(),
                originalName: item.safeName,
                sha256: blob.sha256,
                storageKey: blob.storageKey,
                storageBackend: blob.storageBackend,
                size: item.file.buffer.length,
                mimetype: item.file.mimetype || 'application/octet-stream',
                category: getFileCategory(item.safeName),
                healthStatus: item.report.healthStatus,
                healthReason: item.report.healthReason,
                textSnippet: item.report.textSnippet || ''
              });
            }

            // 4. Anonymous Drop Handling
            const isAnonymous = String(req.body.anonymous) !== 'false';
            const customAuthor = (!isAnonymous && req.body.authorName)
              ? String(req.body.authorName).trim().slice(0, 32)
              : '';
            const anonTagNum = (crypto.randomBytes(2).readUInt16BE(0) % 89) + 10;
            const displayAuthor = isAnonymous
              ? `Anonymous Batchmate #${anonTagNum}`
              : (customAuthor || (req.user && req.user.email ? req.user.email.split('@')[0] : 'Batch Contributor'));

            const pack = {
              id: uuidv4(),
              spaceCode,
              requestId: targetRequestId,
              subject: finalSubject,
              experimentLabel: finalExp,
              title: finalTitle,
              description: String(req.body.description || '').trim().slice(0, 300),
              externalLink: String(req.body.externalLink || '').trim().slice(0, 400),
              authorKey: actorKey,
              isAnonymous,
              displayAuthor,
              files: storedFiles,
              totalSize,
              verifiesOk: 0,
              flagsBroken: 0,
              score: storedFiles.every(f => f.healthStatus === 'ok') ? 1 : 0,
              downloads: 0,
              quarantineReason: '',
              status: 'ACTIVE',
              createdAt: now,
              lastActivityAt: now,
              maxExpiresAt: now + HUB_MAX_SEMESTER_MS,
              expiresAt: now + HUB_INITIAL_TTL_MS
            };

            if (targetRequestId) {
              const fulfillRes = await storage.labRequests.fulfillAtomic(targetRequestId, actorKey, pack.id, now);
              if (!fulfillRes.ok) {
                for (const sf of storedFiles) await releaseHubBlob(sf.sha256);
                const msg = fulfillRes.request && fulfillRes.request.status === 'FULFILLED'
                  ? 'This request was just fulfilled by another simultaneous upload!'
                  : 'Another classmate is currently uploading files for this request.';
                return { status: 409, error: msg };
              }
              await storage.hubPacks.set(pack);
              broadcastHubEvent(spaceCode, 'request_fulfilled', {
                request: sanitizePublicRequest(fulfillRes.request),
                pack: sanitizePublicPack(pack)
              });
              dispatchRequestFulfilledNotifications(fulfillRes.request, pack, req).catch(err => {
                console.warn('[HubPush] Async fulfillment notify error:', err && err.message ? err.message : err);
              });
            } else {
              await storage.hubPacks.set(pack);
            }

            if (space) {
              space.lastActivityAt = now;
              space.expiresAt = now + HUB_SPACE_TTL_MS;
              await storage.labSpaces.set(space);
            }

            const publicPack = sanitizePublicPack(pack);
            broadcastHubEvent(spaceCode, 'pack_published', { pack: publicPack });

            // Class members hear about every new upload; requesters already got the "Uploaded" alert above.
            const fulfilledReq = targetRequestId ? await storage.labRequests.get(targetRequestId).catch(() => null) : null;
            const alreadyNotified = fulfilledReq
              ? [fulfilledReq.requesterKey, ...(fulfilledReq.waitingKeys || []), ...(fulfilledReq.watcherKeys || [])]
              : [];
            notifyClassPackPublished(pack, space, req, alreadyNotified).catch(err => {
              console.warn('[HubAlert] Class upload notify error:', err && err.message ? err.message : err);
            });

            return {
              status: 200,
              body: {
                success: true,
                pack: publicPack,
                classification: autoClassified
              }
            };
          };

          const outcome = targetRequestId
            ? await withKeyedLock(hubRequestLocks, targetRequestId, executeSynchronizedPublish)
            : await executeSynchronizedPublish();

          if (!outcome || outcome.aborted || res.destroyed) return;
          if (outcome.status !== 200) {
            return res.status(outcome.status).json({ error: outcome.error });
          }
          res.json(outcome.body);
        } catch (err) {
          console.error('[HubPublish Error]:', err);
          if (!res.headersSent) res.status(500).json({ error: 'Failed to publish lab pack.' });
        }
      });
    });

    // ---- List Packs (Subject Sorted + Auto-Quarantine Separated) ----
    app.get('/api/hub/packs', optionalAuth, async (req, res) => {
      const spaceCode = normalizeSpaceCode(req.query.spaceCode, 'PUBLIC');
      if (spaceCode !== 'PUBLIC') {
        const space = await storage.labSpaces.getByCode(spaceCode);
        if (!space || space.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Class Space not found.' });
        }
        if (!(await ensureSpaceAccess(req, res, space))) return;
      }

      const rawSubject = String(req.query.subject || '').trim();
      const subjectFilter = (rawSubject && rawSubject.toLowerCase() !== 'all') ? rawSubject.toLowerCase() : null;
      const q = String(req.query.q || '').trim().toLowerCase();
      const sort = String(req.query.sort || 'verified').toLowerCase();
      const actorKey = resolveActorKey(req);

      let allPacks = await storage.hubPacks.list(spaceCode);
      const availableSubjects = Array.from(new Set(allPacks.map(p => (p.subject || '').trim()).filter(Boolean)));
      if (subjectFilter) allPacks = allPacks.filter(p => (p.subject || '').trim().toLowerCase() === subjectFilter);
      if (q) {
        allPacks = allPacks.filter(p =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.experimentLabel || '').toLowerCase().includes(q) ||
          (p.subject || '').toLowerCase().includes(q) ||
          (p.files || []).some(f => (f.originalName || '').toLowerCase().includes(q))
        );
      }

      const active = [];
      const quarantined = [];
      for (const p of allPacks) {
        const myVote = await storage.hubVotes.get(p.id, actorKey);
        const sanitized = sanitizePublicPack(p, myVote);
        if (p.status === 'QUARANTINED') quarantined.push(sanitized);
        else active.push(sanitized);
      }

      sortByOption(active, sort, (a, b) => {
        return (b.score - a.score) || (b.verifiesOk - a.verifiesOk) || (b.createdAt - a.createdAt);
      });

      res.json({ packs: active, quarantined, availableSubjects });
    });

    // ---- Download Hub Pack ZIP Bundle (MUST be before :fileId route) ----
    app.get('/api/hub/download/:packId/zip', optionalAuth, async (req, res) => {
      try {
        const pack = await storage.hubPacks.get(req.params.packId);
        if (!pack || pack.status === 'EXPIRED' || pack.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Lab pack not found or expired.' });
        }
        if (pack.spaceCode !== 'PUBLIC') {
          const space = await storage.labSpaces.getByCode(pack.spaceCode);
          if (space && !(await ensureSpaceAccess(req, res, space))) return;
        }
        const baseName = sanitizeFilename(req.query.name || pack.title || 'LabDrop_Pack').replace(/\.zip$/i, '');
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.zip"`);

        const archive = archiver('zip', { zlib: { level: 5 } });
        archive.on('error', () => {
          if (!res.headersSent) res.status(500).json({ error: 'Archive error.' });
        });
        archive.pipe(res);

        for (const f of (pack.files || [])) {
          try {
            const buf = await readHubFileBuffer(f);
            archive.append(buf, { name: f.originalName });
          } catch (_) {}
        }
        await archive.finalize();

        pack.downloads = (pack.downloads || 0) + 1;
        await extendPackLease(pack);
        await storage.hubPacks.set(pack);
      } catch (err) {
        if (!res.headersSent) res.status(500).json({ error: 'Failed to build ZIP bundle.' });
      }
    });

    // ---- Download / Inline Preview Individual File from Hub Pack ----
    app.get('/api/hub/download/:packId/:fileId', optionalAuth, async (req, res) => {
      try {
        const pack = await storage.hubPacks.get(req.params.packId);
        if (!pack || pack.status === 'EXPIRED' || pack.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Lab pack not found or expired.' });
        }
        if (pack.spaceCode !== 'PUBLIC') {
          const space = await storage.labSpaces.getByCode(pack.spaceCode);
          if (space && !(await ensureSpaceAccess(req, res, space))) return;
        }
        const fileRecord = (pack.files || []).find(f => f.id === req.params.fileId);
        if (!fileRecord) return res.status(404).json({ error: 'File not found in pack.' });

        const stream = await openHubFileStream(fileRecord);
        const isInline = req.query.inline === '1';
        const downloadName = sanitizeFilename(req.query.name || fileRecord.originalName || 'file');

        const inlineExt = path.extname(downloadName || fileRecord.originalName || '').toLowerCase();
        const inlineImgMimes = {
          '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
          '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
          '.bmp': 'image/bmp', '.ico': 'image/x-icon'
        };
        if (isInline && fileRecord.category === 'code') {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        } else if (isInline && inlineExt === '.pdf') {
          res.setHeader('Content-Type', 'application/pdf');
        } else if (isInline && inlineImgMimes[inlineExt]) {
          res.setHeader('Content-Type', inlineImgMimes[inlineExt]);
        } else {
          res.setHeader('Content-Type', fileRecord.mimetype || 'application/octet-stream');
        }
        res.setHeader('Content-Disposition', `${isInline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(downloadName)}"`);
        if (fileRecord.size) res.setHeader('Content-Length', fileRecord.size);

        stream.pipe(res);

        if (!isInline) {
          pack.downloads = (pack.downloads || 0) + 1;
          await extendPackLease(pack);
          await storage.hubPacks.set(pack);
        }
      } catch (err) {
        console.error('[HubDownload Error]:', err.message);
        if (!res.headersSent) res.status(500).json({ error: 'Could not read file from storage.' });
      }
    });

    async function syncLinkedRequestAfterVote(pack, okCount, brokenCount) {
      if (!pack.requestId) return;
      return await withKeyedLock(hubRequestLocks, pack.requestId, async () => {
        const reqDoc = await storage.labRequests.get(pack.requestId);
        if (!reqDoc || reqDoc.expiresAt <= Date.now()) return;

        if (brokenCount > okCount) {
          if (reqDoc.fulfilledPackId && reqDoc.fulfilledPackId !== pack.id) return;
          const spacePacks = await storage.hubPacks.list(pack.spaceCode);
          const healthyAlt = spacePacks.find(p =>
            p.id !== pack.id &&
            p.requestId === pack.requestId &&
            p.status === 'ACTIVE' &&
            (p.verifiesOk || 0) >= (p.flagsBroken || 0)
          );
          if (healthyAlt) {
            reqDoc.status = 'FULFILLED';
            reqDoc.fulfilledPackId = healthyAlt.id;
            reqDoc.reopenedFromBroken = false;
          } else {
            reqDoc.status = 'OPEN';
            reqDoc.fulfilledPackId = '';
            reqDoc.reopenedFromBroken = true;
            reqDoc.claim = { active: false, claimedByKey: '', claimLabel: '', claimedAt: 0, claimExpiresAt: 0 };
          }
          await storage.labRequests.set(reqDoc);
          broadcastHubEvent(pack.spaceCode, 'request_updated', { request: sanitizePublicRequest(reqDoc) });
        } else if (okCount >= brokenCount && pack.status === 'ACTIVE' && reqDoc.status === 'OPEN') {
          reqDoc.status = 'FULFILLED';
          reqDoc.fulfilledPackId = pack.id;
          reqDoc.reopenedFromBroken = false;
          reqDoc.claim = { active: false, claimedByKey: '', claimLabel: '', claimedAt: 0, claimExpiresAt: 0 };
          await storage.labRequests.set(reqDoc);
          broadcastHubEvent(pack.spaceCode, 'request_updated', { request: sanitizePublicRequest(reqDoc) });
        }
      });
    }

    // ---- Vote Working vs Broken (Synchronized Toggle/Unvote + Request Reopen + Auto-Quarantine) ----
    app.post('/api/hub/packs/:id/vote', optionalAuth, async (req, res) => {
      await withKeyedLock(hubPackLocks, req.params.id, async () => {
        const pack = await storage.hubPacks.get(req.params.id);
        if (!pack || pack.status === 'EXPIRED' || pack.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Lab pack not found.' });
        }
        if (pack.spaceCode !== 'PUBLIC') {
          const space = await storage.labSpaces.getByCode(pack.spaceCode);
          if (space && !(await ensureSpaceAccess(req, res, space))) return;
        }

        const rawVote = req.body && typeof req.body.vote === 'string' ? req.body.vote.trim().toLowerCase() : '';
        if (!['worked', 'broken', 'none', 'clear'].includes(rawVote)) {
          return res.status(400).json({ error: 'Vote must be "worked", "broken", or "none".' });
        }

        const actorKey = resolveActorKey(req);
        const existingVote = await storage.hubVotes.get(pack.id, actorKey);
        const isClear = rawVote === 'none' || rawVote === 'clear' || (existingVote && existingVote.vote === rawVote && req.body.toggle !== false);

        let myVoteDoc = null;
        if (isClear) {
          await storage.hubVotes.delete(pack.id, actorKey);
        } else {
          const reason = rawVote === 'broken' ? String(req.body.reason || 'Fails / Incorrect').trim().slice(0, 60) : '';
          myVoteDoc = {
            id: existingVote ? existingVote.id : uuidv4(),
            packId: pack.id,
            voterKey: actorKey,
            vote: rawVote,
            reason,
            createdAt: Date.now()
          };
          await storage.hubVotes.set(myVoteDoc);
        }

        const allVotes = await storage.hubVotes.listByPack(pack.id);
        const okCount = allVotes.filter(v => v.vote === 'worked').length;
        const brokenVotes = allVotes.filter(v => v.vote === 'broken');
        const brokenCount = brokenVotes.length;

        pack.verifiesOk = okCount;
        pack.flagsBroken = brokenCount;
        pack.score = (okCount * 2) - (brokenCount * 3);

        // Auto-Quarantine check: 3+ broken flags outweighing worked votes
        if (brokenCount >= 3 && brokenCount > okCount) {
          pack.status = 'QUARANTINED';
          pack.quarantineReason = brokenVotes[brokenVotes.length - 1].reason || 'Flagged broken/incorrect by batchmates';
          pack.expiresAt = Math.min(pack.expiresAt, Date.now() + HUB_QUARANTINE_TTL_MS);
        } else if (okCount >= brokenCount && pack.status === 'QUARANTINED') {
          pack.status = 'ACTIVE';
          pack.quarantineReason = '';
        }

        if (myVoteDoc && myVoteDoc.vote === 'worked') {
          await extendPackLease(pack);
        }
        await storage.hubPacks.set(pack);
        await syncLinkedRequestAfterVote(pack, okCount, brokenCount);

        const publicPack = sanitizePublicPack(pack, myVoteDoc);
        broadcastHubEvent(pack.spaceCode, pack.status === 'QUARANTINED' ? 'pack_quarantined' : 'pack_voted', { pack: publicPack });
        res.json({ success: true, pack: publicPack });
      });
    });

    // ---- 1-Click Personalize & Remix Engine ----
    app.post('/api/hub/packs/:id/remix', optionalAuth, async (req, res) => {
      try {
        if (!checkSlidingIpLimit(hubRemixRateLog, resolveActorKey(req), 10 * 60 * 1000, 30)) {
          return res.status(429).json({ error: 'Too many remix requests. Please wait a minute.' });
        }
        const pack = await storage.hubPacks.get(req.params.id);
        if (!pack || pack.status === 'EXPIRED' || pack.expiresAt <= Date.now()) {
          return res.status(404).json({ error: 'Lab pack not found or expired.' });
        }
        if (pack.spaceCode !== 'PUBLIC') {
          const space = await storage.labSpaces.getByCode(pack.spaceCode);
          if (space && !(await ensureSpaceAccess(req, res, space))) return;
        }

        const targetIds = Array.isArray(req.body.fileIds) && req.body.fileIds.length > 0
          ? new Set(req.body.fileIds)
          : null;

        const textFiles = [];
        const skippedFiles = [];
        for (const f of (pack.files || [])) {
          if (targetIds && !targetIds.has(f.id)) continue;
          const ext = path.extname(f.originalName || '').toLowerCase();
          if (!hubHealth.CODE_TEXT_EXTS.has(ext) || (f.size || 0) > 100 * 1024) {
            skippedFiles.push({ name: f.originalName, reason: 'Binary or >100 KB asset kept as original' });
            continue;
          }
          try {
            const buf = await readHubFileBuffer(f);
            textFiles.push({ id: f.id, originalName: f.originalName, content: buf.toString('utf8'), category: f.category });
          } catch (_) {}
        }

        if (textFiles.length === 0) {
          return res.status(400).json({ error: 'This pack has no editable text/code/diagram files to remix.' });
        }

        const studentName = String(req.body.studentName || '').trim().slice(0, 60);
        const rollNo = String(req.body.rollNo || '').trim().slice(0, 32);
        const customContext = String(req.body.customContext || '').trim().slice(0, 400);
        const intensity = ['light', 'moderate', 'deep'].includes(req.body.intensity)
          ? req.body.intensity
          : 'deep';

        const remixedFiles = await aiService.remixLabFiles({
          files: textFiles,
          studentName,
          rollNo,
          customContext,
          intensity,
          packTitle: pack.title,
          packSubject: pack.subject
        });

        await extendPackLease(pack);
        await storage.hubPacks.set(pack);

        res.json({
          success: true,
          packTitle: pack.title,
          remixedFiles,
          skippedFiles
        });
      } catch (err) {
        console.error('[HubRemix Error]:', err);
        res.status(500).json({ error: 'Failed to personalize lab files.' });
      }
    });

    // ---- Notifications & Web Push Subscriptions ----
    app.get('/api/hub/push/vapid-public-key', (req, res) => {
      const keys = initWebPushVapid();
      res.json({
        enabled: Boolean(keys && keys.publicKey),
        publicKey: keys ? keys.publicKey : ''
      });
    });

    app.post('/api/hub/push/subscribe', optionalAuth, async (req, res) => {
      try {
        const sub = req.body && req.body.subscription;
        if (!sub || typeof sub.endpoint !== 'string' || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
          return res.status(400).json({ error: 'Valid PushSubscription object required.' });
        }
        const keys = resolveWatcherKeys(req);
        const now = Date.now();
        const ua = String(req.headers['user-agent'] || '').slice(0, 180);
        await Promise.all(keys.map(recipientKey =>
          storage.pushSubscriptions.upsert({
            id: uuidv4(),
            recipientKey,
            endpoint: sub.endpoint,
            subscription: sub,
            userAgent: ua,
            createdAt: now,
            updatedAt: now
          })
        ));
        res.json({ success: true });
      } catch (err) {
        res.status(500).json({ error: 'Could not save notification subscription.' });
      }
    });

    app.post('/api/hub/push/unsubscribe', optionalAuth, async (req, res) => {
      try {
        const endpoint = req.body && typeof req.body.endpoint === 'string' ? req.body.endpoint : '';
        if (endpoint) await storage.pushSubscriptions.deleteByEndpoint(endpoint);
        res.json({ success: true });
      } catch (_) {
        res.status(500).json({ error: 'Failed to unsubscribe.' });
      }
    });

    // ---- Alert preferences: public "new request" alerts on/off, per-class mute ----
    app.get('/api/hub/notify-prefs', optionalAuth, async (req, res) => {
      try {
        res.json(await storage.notifyPrefs.getForKeys(resolveWatcherKeys(req)));
      } catch (_) {
        res.status(500).json({ error: 'Could not load alert settings.' });
      }
    });

    app.post('/api/hub/notify-prefs', optionalAuth, async (req, res) => {
      try {
        const body = req.body || {};
        const patch = {};
        if (typeof body.publicRequests === 'boolean') patch.publicRequests = body.publicRequests;
        if (body.spaceCode) {
          const code = normalizeSpaceCode(body.spaceCode, '');
          if (!code || code === 'PUBLIC') return res.status(400).json({ error: 'Invalid class code.' });
          // Class alerts go to account keys, so muting needs the account key too.
          if (!req.user || !req.user.userId) return res.status(401).json({ error: 'Log in to change class alerts.', requireAuth: true });
          patch.spaceCode = code;
          patch.muted = Boolean(body.muted);
        }
        const keys = resolveWatcherKeys(req);
        await storage.notifyPrefs.update(keys, patch);
        res.json(await storage.notifyPrefs.getForKeys(keys));
      } catch (_) {
        res.status(500).json({ error: 'Could not save alert settings.' });
      }
    });

    app.get('/api/hub/push/status', optionalAuth, async (req, res) => {
      try {
        const keys = resolveWatcherKeys(req);
        const [subs, fcmTokens] = await Promise.all([
          storage.pushSubscriptions.listByKeys(keys),
          storage.devicePushTokens.listByKeys(keys)
        ]);
        const uniqueEndpoints = Array.from(new Set(subs.map(s => s && s.endpoint).filter(Boolean)));
        const uniqueFcmTokens = Array.from(new Set(fcmTokens.map(t => t && t.token).filter(Boolean)));
        res.json({
          vapidEnabled: Boolean(webPush && initWebPushVapid()),
          fcmEnabled: Boolean(loadFirebaseServiceAccount()),
          subscriptionCount: uniqueEndpoints.length,
          androidTokenCount: uniqueFcmTokens.length,
          endpoints: uniqueEndpoints.map(ep => ep.slice(0, 64))
        });
      } catch (err) {
        res.status(500).json({ error: 'Could not read push subscription status.' });
      }
    });

    app.post('/api/hub/push/fcm/register', optionalAuth, async (req, res) => {
      try {
        const token = String(req.body && (req.body.fcmToken || req.body.token) || '').trim();
        if (!token || token.length < 20 || token.length > 4096) {
          return res.status(400).json({ error: 'Valid Android FCM device token required.' });
        }
        const keys = resolveWatcherKeys(req);
        const now = Date.now();
        const deviceKey = String(req.headers['x-labdrop-device'] || (req.body && req.body.deviceKey) || '').trim().slice(0, 64);
        const appVersion = String(req.body && req.body.appVersion || '').trim().slice(0, 32);
        await Promise.all(keys.map(recipientKey =>
          storage.devicePushTokens.upsert({
            id: uuidv4(),
            recipientKey,
            token,
            platform: 'android',
            appVersion,
            deviceKey,
            createdAt: now,
            updatedAt: now
          })
        ));
        res.json({ success: true, fcmEnabled: Boolean(loadFirebaseServiceAccount()), keysBound: keys.length });
      } catch (err) {
        res.status(500).json({ error: 'Could not register Android push token.' });
      }
    });

    app.post('/api/hub/push/fcm/unregister', optionalAuth, async (req, res) => {
      try {
        const token = String(req.body && (req.body.fcmToken || req.body.token) || '').trim();
        if (token) await storage.devicePushTokens.deleteByToken(token);
        res.json({ success: true });
      } catch (_) {
        res.status(500).json({ error: 'Failed to unregister Android push token.' });
      }
    });

    app.post('/api/hub/push/fcm/test', optionalAuth, async (req, res) => {
      try {
        if (!loadFirebaseServiceAccount()) {
          return res.status(503).json({ error: 'Firebase service account is not configured on the server yet.' });
        }
        const keys = resolveWatcherKeys(req);
        const tokens = await storage.devicePushTokens.listByKeys(keys);
        if (tokens.length === 0) {
          return res.status(404).json({ error: 'No Android FCM device token registered yet.', androidTokenCount: 0 });
        }
        const testPayload = {
          title: 'LabDrop FCM Push Works!',
          message: 'Instant Google FCM push alerts are active on your Android device!',
          url: '/community.html',
          isTest: true
        };
        const summary = await sendFcmToTokens(tokens, testPayload);
        res.json({ success: summary.sent > 0, androidTokenCount: tokens.length, ...summary });
      } catch (err) {
        res.status(500).json({ error: 'Failed to send test FCM push.' });
      }
    });

    app.post('/api/hub/push/test', optionalAuth, async (req, res) => {
      try {
        const keys = resolveWatcherKeys(req);
        const subs = await storage.pushSubscriptions.listByKeys(keys);
        if (subs.length === 0) {
          return res.status(404).json({
            error: 'No Web Push subscription found for this browser yet. Enable notifications first.',
            subscriptionCount: 0
          });
        }
        const delayMs = Math.min(Math.max(Number(req.body && req.body.delayMs) || 0, 0), 15000);
        const testPayload = {
          title: 'LabDrop Background Alert Works!',
          message: 'Even with LabDrop closed, uploaded lab alerts will arrive right here in your browser.',
          url: '/community.html',
          tag: `labdrop-test-${Date.now()}`,
          isTest: true
        };
        if (delayMs > 0) {
          setTimeout(() => {
            sendWebPushToSubscriptions(subs, testPayload).catch(err => {
              console.warn('[HubPush] Scheduled test push error:', err && err.message ? err.message : err);
            });
          }, delayMs);
          return res.json({
            success: true,
            scheduled: true,
            delayMs,
            subscriptionCount: subs.length
          });
        }
        const summary = await sendWebPushToSubscriptions(subs, testPayload);
        res.json({
          success: summary.sent > 0,
          scheduled: false,
          subscriptionCount: subs.length,
          ...summary
        });
      } catch (err) {
        res.status(500).json({ error: 'Failed to send test push notification.' });
      }
    });

    app.get('/api/hub/notifications', optionalAuth, async (req, res) => {
      try {
        const keys = resolveWatcherKeys(req);
        const since = Number(req.query.since || 0);
        const unreadOnly = req.query.unreadOnly === '1' || req.query.unreadOnly === 'true';
        const raw = await storage.hubNotifications.listForKeys(keys, { since, unreadOnly });

        // Deduplicate notifications sharing (requestId + packId) across user + device keys
        const grouped = new Map();
        for (const n of raw) {
          const dedupKey = `${n.requestId}:${n.packId}`;
          if (!grouped.has(dedupKey)) {
            grouped.set(dedupKey, {
              id: n.id,
              ackIds: [n.id],
              kind: n.kind || 'request_fulfilled',
              requestId: n.requestId,
              packId: n.packId,
              spaceCode: n.spaceCode,
              subject: n.subject,
              experimentLabel: n.experimentLabel,
              requestTitle: n.requestTitle,
              packTitle: n.packTitle,
              title: n.title,
              message: n.message,
              url: n.url,
              read: Boolean(n.read),
              createdAt: n.createdAt
            });
          } else {
            const entry = grouped.get(dedupKey);
            entry.ackIds.push(n.id);
            if (!n.read) entry.read = false;
          }
        }
        const unique = Array.from(grouped.values());

        res.json({
          notifications: unique,
          unreadCount: unique.filter(n => !n.read).length
        });
      } catch (err) {
        res.status(500).json({ error: 'Could not fetch notifications.' });
      }
    });

    app.post('/api/hub/notifications/ack', optionalAuth, async (req, res) => {
      try {
        const keys = resolveWatcherKeys(req);
        const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids : [];
        const updated = await storage.hubNotifications.ack(keys, ids);
        res.json({ success: true, updated });
      } catch (err) {
        res.status(500).json({ error: 'Could not acknowledge notifications.' });
      }
    });

    app.post('/api/hub/notifications/push-ack', async (req, res) => {
      try {
        const items = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 50) : [];
        let updated = 0;
        for (const item of items) {
          if (verifyPushAckItem(item)) {
            updated += await storage.hubNotifications.ack([item.recipientKey], [item.id]);
          }
        }
        res.json({ success: true, updated });
      } catch (err) {
        res.status(500).json({ error: 'Could not verify push acknowledgment.' });
      }
    });
  }

  return {
    registerRoutes,
    cleanupExpiredHubData,
    isProtectedHubS3Key
  };
}

module.exports = {
  createHubModule,
  HUB_VALID_SUBJECTS
};
