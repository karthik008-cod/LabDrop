require('dotenv').config();
// ============================================================
// LabDrop — Temporary Lab File Transfer System
// server.js — Main application entry point
// ============================================================

const express = require('express');
const multer = require('multer');
const multerS3 = require('multer-s3');
const { S3Client, GetObjectCommand, DeleteObjectsCommand, HeadObjectCommand, ListObjectVersionsCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const archiver = require('archiver');
const QRCode = require('qrcode');
const createLinkService = require('./link-service');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const storage = require('./storage');
const { hashPin, checkPin, needsRehash } = require('./pin-hash');
const mongoose = require('mongoose');
const aiService = require('./ai-service');
const hubHealth = require('./hub-health');
const { buildHubAdminStats } = require('./hub-admin-stats');
const { createHubModule } = require('./hub-service');

const JWT_SECRET = process.env.JWT_SECRET || 'labdrop-super-secret-jwt-key';

// Keep process alive across transient DNS/network dropouts (e.g. PC sleep/wake)
process.on('unhandledRejection', (reason) => {
  console.warn('[Process] Handled unhandled rejection:', reason && (reason.message || reason));
});
process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught exception:', err && (err.message || err));
});

// Initialize S3 Client
const s3Client = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
});
const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME;

// ============================================================
// Configuration
// ============================================================

const CONFIG = {
  PORT: parseInt(process.env.PORT || process.env.LABDROP_PORT || '3000', 10),
  UPLOAD_DIR: path.join(__dirname, 'uploads'),
  MAX_FILE_SIZE: parseInt(process.env.LABDROP_MAX_FILE_SIZE || String(250 * 1024 * 1024), 10), // 250 MB
  MAX_FILES_PER_TRANSFER: parseInt(process.env.LABDROP_MAX_FILES || '30', 10), // 30 files
  MAX_TOTAL_SIZE: parseInt(process.env.LABDROP_MAX_TOTAL_SIZE || String(1024 * 1024 * 1024), 10), // 1 GB (1,024 MB)
  TRANSFER_EXPIRY_MINUTES: parseInt(process.env.LABDROP_EXPIRY_MINUTES || '30', 10),
  CLEANUP_INTERVAL_MS: 60 * 1000, // Check every 1 minute
};

// Dangerous file extensions that should be blocked
const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.com', '.msi', '.scr', '.pif',
  '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.ps1',
]);


// ============================================================
// Utility: Get best local IPv4 address
// ============================================================

function getLocalIPv4() {
  const interfaces = os.networkInterfaces();
  // Prefer common interface names first
  const preferredNames = ['Wi-Fi', 'Ethernet', 'en0', 'eth0', 'wlan0'];

  for (const name of preferredNames) {
    const iface = interfaces[name];
    if (iface) {
      const v4 = iface.find(i => i.family === 'IPv4' && !i.internal);
      if (v4) return v4.address;
    }
  }

  // Fallback: pick the first external IPv4 address
  for (const name of Object.keys(interfaces)) {
    const iface = interfaces[name];
    const v4 = iface.find(i => i.family === 'IPv4' && !i.internal);
    if (v4) return v4.address;
  }

  return '127.0.0.1';
}

// ============================================================
// Utility: Sanitize filename
// ============================================================

function sanitizeFilename(filename) {
  // Remove path separators and null bytes
  let safe = filename.replace(/[/\\:\0]/g, '_');
  // Remove leading dots (prevent hidden files / dotfile tricks)
  safe = safe.replace(/^\.+/, '');
  // Collapse whitespace
  safe = safe.replace(/\s+/g, ' ').trim();
  // Fallback if empty
  if (!safe) safe = 'file';
  // Limit length
  if (safe.length > 200) {
    const ext = path.extname(safe);
    safe = safe.substring(0, 200 - ext.length) + ext;
  }
  return safe;
}

// ============================================================
// Utility: Transfer Code Allocation (Custom & Atomic Collision-Free)
// ============================================================

async function allocateTransferCode(requestedCustomCode) {
  // If user provided a custom code
  if (requestedCustomCode !== undefined && requestedCustomCode !== null) {
    const code = String(requestedCustomCode).trim().toUpperCase();
    if (code.length > 0) {
      if (code.length < 4) {
        const err = new Error('Custom transfer code must be at least 4 characters long.');
        err.statusCode = 400;
        throw err;
      }
      if (code.length > 20) {
        const err = new Error('Custom transfer code cannot exceed 20 characters.');
        err.statusCode = 400;
        throw err;
      }
      if (!/^[A-Z0-9]+$/.test(code)) {
        const err = new Error('Custom transfer code must contain only uppercase letters and numbers (alphanumeric).');
        err.statusCode = 400;
        throw err;
      }
      const existing = await storage.transfers.findByActiveCode(code);
      if (existing) {
        const err = new Error(`Transfer code "${code}" is already in use by an active transfer. Please choose another code.`);
        err.statusCode = 409;
        throw err;
      }
      return code;
    }
  }

  // Normal deterministic algorithm
  const now = Date.now();
  const d = new Date(now);
  const daysSinceEpoch = Math.floor(now / (1000 * 60 * 60 * 24));
  const dayCycle = (daysSinceEpoch % 9) + 1; // 1 to 9
  
  const startOfDay = new Date(d).setHours(0, 0, 0, 0);
  const secondsOfDay = Math.floor((now - startOfDay) / 1000);
  const timeBlock = Math.floor(secondsOfDay / 900);
  
  const timeBlockId = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}-block-${timeBlock}`;
  const sequence = await storage.transfers.getNextSequence(timeBlockId);
  let candidate = `${dayCycle}${timeBlock}${sequence}`;

  // If candidate is already taken by an active transfer (e.g. custom code collision),
  // increment it until an available code is found
  while (await storage.transfers.findByActiveCode(candidate)) {
    if (/^\d+$/.test(candidate)) {
      candidate = String(BigInt(candidate) + 1n);
    } else {
      const match = candidate.match(/^(.*?)(\d+)$/);
      if (match) {
        candidate = match[1] + String(BigInt(match[2]) + 1n);
      } else {
        candidate = candidate + '1';
      }
    }
  }

  return candidate;
}

// ============================================================
// Utility: Get file icon category
// ============================================================

function getFileCategory(filename) {
  const ext = path.extname(filename).toLowerCase();
  const imageExts = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg', '.ico', '.tiff'];
  const codeExts = ['.c', '.cpp', '.h', '.hpp', '.java', '.py', '.js', '.ts', '.rb', '.go', '.rs', '.cs', '.php', '.html', '.css', '.sql', '.sh', '.bash', '.r', '.m', '.swift', '.kt'];
  const docExts = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.odt', '.odp', '.ods', '.txt', '.rtf', '.md'];
  const dataExts = ['.csv', '.json', '.xml', '.yaml', '.yml', '.ini', '.cfg', '.log'];
  const archiveExts = ['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2'];

  if (imageExts.includes(ext)) return 'image';
  if (codeExts.includes(ext)) return 'code';
  if (docExts.includes(ext)) return 'document';
  if (dataExts.includes(ext)) return 'data';
  if (archiveExts.includes(ext)) return 'archive';
  return 'file';
}

// ============================================================
// Utility: Security & PIN Handling
// ============================================================

function generatePin() {
  // 6 digit random PIN
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function verifyPin(req, res, transfer) {
  if (!transfer.pinHash) return true; // No PIN required

  if (transfer.failedPinAttempts >= 5) {
    res.status(429).json({ error: 'Too many incorrect PIN attempts. This transfer is locked.' });
    return false;
  }

  const providedPin = req.headers['x-transfer-pin'] || req.query.pin;
  if (!providedPin) {
    res.status(401).json({ error: 'PIN required', requirePin: true });
    return false;
  }

  if (!checkPin(providedPin, transfer.pinHash)) {
    transfer.failedPinAttempts++;
    res.status(401).json({ error: 'Incorrect PIN', requirePin: true });
    return false;
  }

  return true;
}

// ============================================================
// Proximity & Geofencing Verification (Lab Radius Check)
// ============================================================

function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Earth radius in meters
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function isSameLocalSubnet(ip1, ip2) {
  if (!ip1 || !ip2) return false;
  const clean1 = String(ip1).replace(/^.*:/, '').trim();
  const clean2 = String(ip2).replace(/^.*:/, '').trim();
  if (clean1 === clean2) return true;
  if (clean1 === '127.0.0.1' || clean2 === '127.0.0.1') return true;
  const isPrivate1 = /^(192\.168|10\.|172\.(1[6-9]|2[0-9]|3[0-1]))/.test(clean1);
  const isPrivate2 = /^(192\.168|10\.|172\.(1[6-9]|2[0-9]|3[0-1]))/.test(clean2);
  if (isPrivate1 && isPrivate2) return true; // Both on private lab LAN / Hotspot
  const p1 = clean1.split('.');
  const p2 = clean2.split('.');
  if (p1.length === 4 && p2.length === 4) {
    return p1[0] === p2[0] && p1[1] === p2[1] && p1[2] === p2[2];
  }
  return false;
}

function checkTransferProximity(req, transfer) {
  if (!transfer.proximity || !transfer.proximity.enabled) {
    return { ok: true, reason: 'No proximity lock required.' };
  }

  const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
  if (isSameLocalSubnet(clientIp, transfer.proximity.senderIp)) {
    return { ok: true, reason: 'Verified on same local lab Wi-Fi.' };
  }

  const rLat = parseFloat(req.headers['x-receiver-lat'] || req.query.lat || req.body?.lat);
  const rLon = parseFloat(req.headers['x-receiver-lon'] || req.query.lon || req.body?.lon);

  if (transfer.proximity.lat && transfer.proximity.lon && !isNaN(rLat) && !isNaN(rLon)) {
    const dist = calculateHaversineDistance(transfer.proximity.lat, transfer.proximity.lon, rLat, rLon);
    const radius = transfer.proximity.radius || 25;
    if (dist <= radius) {
      return { ok: true, distance: Math.round(dist), radius, reason: `Nearby verified (${Math.round(dist)}m from sender).` };
    } else {
      return { ok: false, distance: Math.round(dist), radius, reason: `You are ${Math.round(dist)}m away. This transfer is locked to within ${radius}m of the lab.` };
    }
  }

  // Location required but not provided
  return { ok: false, requiresGps: true, radius: transfer.proximity.radius || 25, reason: 'Location verification required.' };
}

// ============================================================
// Ensure uploads directory exists
// ============================================================

if (!fs.existsSync(CONFIG.UPLOAD_DIR)) {
  fs.mkdirSync(CONFIG.UPLOAD_DIR, { recursive: true });
}

// ============================================================
// Express app setup
// ============================================================

const compression = require('compression');

const app = express();
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-transfer-pin, x-receiver-lat, x-receiver-lon, x-space-pin, x-labdrop-device');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});
app.use(compression({
  filter: (req, res) => {
    // Never gzip live streams: compression buffers SSE writes, so AI chat tokens arrived in bursts
    if (req.path && (req.path.endsWith('/events') || req.path.endsWith('/stream'))) {
      return false;
    }
    return compression.filter(req, res);
  }
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Trust proxy so req.ip returns the actual client IP instead of Render's load balancer IP
app.set('trust proxy', true);

// ============================================================
// State (Analytics)
// ============================================================

let analytics = {
  uniqueDevices: new Set(),
  totalTransfersCreated: 0,
  totalFilesUploaded: 0,
  totalDownloads: 0
};

let analyticsLoaded = false;

const RESET_MIGRATION_VERSION = 'v4_genuine_real_visitors_clean';

// Initialize analytics from DB (wait until MongoDB is connected so restarts never overwrite historical totals with 0)
async function initAnalytics() {
  try {
    const connected = await storage.ensureDbConnected(12000);
    if (!connected || !storage.isDbConnected()) {
      console.warn('[System] MongoDB not ready yet; deferring analytics initialization...');
      setTimeout(initAnalytics, 5000);
      return;
    }
    const stats = await storage.analytics.get();
    analytics.totalTransfersCreated = stats.totalTransfersCreated || 0;
    analytics.totalFilesUploaded = stats.totalFilesUploaded || 0;
    analytics.totalDownloads = stats.totalDownloads || 0;

    // Filter and sanitize unique devices to only valid recent client devices
    const rawDevs = Array.isArray(stats.uniqueDevices) ? stats.uniqueDevices : [];
    const validDevs = rawDevs.filter(d => typeof d === 'string' && /^v2_[a-z0-9]{10,40}$/i.test(d));
    analytics.uniqueDevices = new Set(validDevs);
    analyticsLoaded = true;

    if (stats.resetMigration !== RESET_MIGRATION_VERSION) {
      console.log('[System] Applying genuine visitor calibration...');
      await storage.analytics.set({
        id: 'global',
        totalTransfersCreated: analytics.totalTransfersCreated,
        totalFilesUploaded: analytics.totalFilesUploaded,
        totalDownloads: analytics.totalDownloads,
        uniqueDevices: Array.from(analytics.uniqueDevices),
        resetMigration: RESET_MIGRATION_VERSION
      });
      console.log('[System] Genuine visitor calibration applied. Unique devices set to:', analytics.uniqueDevices.size);
    }
  } catch (err) {
    console.error('Failed to load analytics from DB', err);
  }
}
initAnalytics();

let analyticsSaveTimeout = null;
function scheduleAnalyticsSave() {
  if (analyticsSaveTimeout) return;
  analyticsSaveTimeout = setTimeout(async () => {
    analyticsSaveTimeout = null;
    if (!analyticsLoaded || !storage.isDbConnected()) return;
    try {
      await storage.analytics.set({
        id: 'global',
        totalTransfersCreated: analytics.totalTransfersCreated,
        totalFilesUploaded: analytics.totalFilesUploaded,
        totalDownloads: analytics.totalDownloads,
        uniqueDevices: Array.from(analytics.uniqueDevices),
        resetMigration: RESET_MIGRATION_VERSION
      });
    } catch (err) {
      console.error('Failed to save analytics', err);
    }
  }, 5000); // Debounce save every 5 seconds
}

// Canonical Domain 301 Redirect Middleware:
// Automatically forward any old *.onrender.com deployments or non-custom domains to https://labdrop.online
app.use((req, res, next) => {
  const host = (req.headers.host || '').toLowerCase();

  // Keep local development intact
  if (host.includes('localhost') || host.includes('127.0.0.1') || host.startsWith('192.168.') || host.startsWith('10.')) {
    return next();
  }

  // If traffic hits an onrender.com subdomain or old deployment, redirect 301 permanently to official domain
  if (host.includes('onrender.com') || (process.env.RENDER && host !== 'labdrop.online' && host !== 'www.labdrop.online')) {
    return res.redirect(301, `https://labdrop.online${req.originalUrl}`);
  }

  next();
});

// Security & SEO Headers Middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Android App Links: lets labdrop.online/space/CODE (class invite links) open directly in the
// LabDrop app. Defaults to the release signing cert (CN=LabDrop); override with
// ANDROID_APP_CERT_SHA256 (comma-separated "AB:CD:..." fingerprints) if the key changes.
const DEFAULT_ANDROID_CERT_SHA256 = 'E1:47:4B:FC:D1:9D:67:17:53:23:1B:A6:C1:F9:4C:4C:3B:60:36:11:69:EA:40:73:4C:96:0A:58:C6:8E:CD:1B';
app.get('/.well-known/assetlinks.json', (req, res) => {
  const fingerprints = String(process.env.ANDROID_APP_CERT_SHA256 || DEFAULT_ANDROID_CERT_SHA256)
    .split(',')
    .map(f => f.trim().toUpperCase())
    .filter(f => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  res.type('application/json');
  res.json(fingerprints.length === 0 ? [] : [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: 'online.labdrop.app', sha256_cert_fingerprints: fingerprints }
  }]);
});

// Explicit SEO & Monetization routes for robots.txt, sitemap.xml, and ads.txt
app.get('/robots.txt', (req, res) => {
  res.type('text/plain; charset=utf-8');
  res.sendFile(path.join(__dirname, 'public', 'robots.txt'));
});

app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml; charset=utf-8');
  res.sendFile(path.join(__dirname, 'public', 'sitemap.xml'));
});

app.get('/ads.txt', (req, res) => {
  res.type('text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(path.join(__dirname, 'public', 'ads.txt'));
});

app.get('/app-ads.txt', (req, res) => {
  res.type('text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(path.join(__dirname, 'public', 'app-ads.txt'));
});

// Dynamic site configuration from environment variables
function getSupportContactEmail() {
  return (process.env.CONTACT_EMAIL || process.env.SUPPORT_EMAIL || process.env.EMAIL || 'yuvaan.creates@gmail.com').trim();
}

function getSiteConfig() {
  return {
    contactEmail: getSupportContactEmail(),
    portfolioUrl: (process.env.PORTFOLIO_URL || process.env.PORTFOLIO_LINK || process.env.PORTFOLIO || '').trim()
  };
}

app.get('/js/site-config.js', (req, res) => {
  res.type('application/javascript');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(`window.LABDROP_CONFIG = ${JSON.stringify(getSiteConfig())};`);
});

app.get('/api/config', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.json(getSiteConfig());
});

let cachedApkMeta = null;
const APP_RELEASE = {
  version: '1.4.0',
  versionCode: 28,
  minSupportedVersionCode: 1,
  releaseNotes: 'Android 16 support, Play Store compliance updates, and self-service account deletion.'
};

function buildAppReleasePayload(req) {
  const apkPath = path.join(__dirname, 'public', 'download', 'LabDrop.apk');
  if (!fs.existsSync(apkPath)) {
    cachedApkMeta = null;
    return null;
  }
  const stat = fs.statSync(apkPath);
  const cacheKey = `${stat.size}:${stat.mtimeMs}`;
  let hash = cachedApkMeta && cachedApkMeta.key === cacheKey ? cachedApkMeta.sha256 : null;
  if (!hash) {
    hash = crypto.createHash('sha256').update(fs.readFileSync(apkPath)).digest('hex');
    cachedApkMeta = { key: cacheKey, sha256: hash };
  }
  const reqHost = req && typeof req.get === 'function' ? String(req.get('host') || '') : '';
  const isLocalHostReq = /^(127\.0\.0\.1|localhost|10\.0\.2\.2|192\.168\.|10\.|172\.)/i.test(reqHost);
  const publicOrigin = (isLocalHostReq && !process.env.RENDER)
    ? `${req.protocol || 'http'}://${reqHost}`
    : (process.env.PUBLIC_URL || 'https://labdrop.online').replace(/\/+$/, '');
  return {
    available: true,
    version: APP_RELEASE.version,
    versionCode: APP_RELEASE.versionCode,
    minSupportedVersionCode: APP_RELEASE.minSupportedVersionCode,
    releaseNotes: APP_RELEASE.releaseNotes,
    sizeBytes: stat.size,
    sha256: hash,
    downloadUrl: '/download/LabDrop.apk',
    apkUrl: `${publicOrigin}/download/LabDrop.apk`
  };
}

app.get(['/version.json', '/api/app-info'], (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  try {
    const payload = buildAppReleasePayload(req);
    if (!payload) {
      return res.status(404).json({ available: false });
    }
    res.json(payload);
  } catch (err) {
    res.status(500).json({ available: false, error: 'Could not read APK metadata.' });
  }
});

// Serve static files from public/ with optimized caching & compression
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d',
  setHeaders: (res, filePath) => {
    // Images, fonts, and icons: cache immutably for 1 year (Lighthouse Best Practice)
    if (/\.(png|jpe?g|webp|svg|ico|woff2?|ttf|eot)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (filePath.endsWith('.css') || filePath.endsWith('.js')) {
      // CSS & JS assets: immediate revalidation to prevent stale caching during updates
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (filePath.endsWith('.apk')) {
      // Android APK downloads: always serve latest version with valid Android MIME type
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="LabDrop.apk"');
    } else if (filePath.endsWith('.html') || filePath.endsWith('manifest.json')) {
      // HTML documents revalidate
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    }
  }
}));

// ============================================================
// Multer configuration for file uploads
// ============================================================

const s3StorageConfig = multerS3({
  s3: s3Client,
  bucket: S3_BUCKET_NAME,
  metadata: function (req, file, cb) {
    cb(null, { fieldName: file.fieldname });
  },
  key: function (req, file, cb) {
    const fileId = uuidv4();
    const sanitized = sanitizeFilename(file.originalname);
    // Prefix with transferId (or transfer id from route params)
    const tid = req.transferId || (req.params && (req.params.id || req.params.transferId)) || 'unknown';
    cb(null, `${tid}/${fileId}__${sanitized}`);
  }
});

const upload = multer({
  storage: s3StorageConfig,
  limits: {
    fileSize: CONFIG.MAX_FILE_SIZE,
    files: CONFIG.MAX_FILES_PER_TRANSFER,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      cb(new Error(`File type "${ext}" is not allowed for security reasons.`));
      return;
    }
    cb(null, true);
  },
});

// Middleware: set transferId for legacy server-relayed upload session
app.use((req, res, next) => {
  if (req.path === '/api/upload') {
    req.transferId = uuidv4();
  } else {
    const appendMatch = req.path.match(/^\/api\/transfer\/([^/]+)\/append/);
    if (appendMatch) {
      req.transferId = appendMatch[1];
    }
  }
  next();
});

// Disk-backed multer storage for Web Share Target fallback (streams files safely to disk, preventing RAM exhaustion)
const shareTargetUploadDir = path.join(os.tmpdir(), 'labdrop-shares');
try {
  if (!fs.existsSync(shareTargetUploadDir)) {
    fs.mkdirSync(shareTargetUploadDir, { recursive: true });
  }
} catch (_) {}

const shareTargetDiskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, shareTargetUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '');
    cb(null, `share_${Date.now()}_${uuidv4()}${ext}`);
  }
});

const shareTargetUpload = multer({
  storage: shareTargetDiskStorage,
  limits: {
    fileSize: CONFIG.MAX_FILE_SIZE,
    files: CONFIG.MAX_FILES_PER_TRANSFER,
  }
});

// Temporary cache for shared files received directly by the server
const serverShareSessions = new Map();

// Periodic sweep of sessions older than 5 minutes (clean up temp files from disk)
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of serverShareSessions.entries()) {
    if (session.expiresAt && session.expiresAt < now) {
      if (session.files && Array.isArray(session.files)) {
        session.files.forEach(f => {
          if (f.filePath && fs.existsSync(f.filePath)) {
            try { fs.unlinkSync(f.filePath); } catch (_) {}
          }
        });
      }
      serverShareSessions.delete(id);
    }
  }
}, 60000);

// Fallback POST for Web Share Target (e.g. Android intent or iOS share sheet bypassing SW)
app.post('/share-target', (req, res) => {
  shareTargetUpload.any()(req, res, (err) => {
    if (res.headersSent) return;

    if (err) {
      console.warn('[ShareTarget Server Fallback] Multer error:', err.message);
      return res.redirect(303, '/?share_error=1');
    }

    try {
      const files = req.files || [];
      const text = (req.body && req.body.text) ? String(req.body.text) : '';
      const title = (req.body && req.body.title) ? String(req.body.title) : '';
      const url = (req.body && req.body.url) ? String(req.body.url) : '';

      if (files.length === 0 && !text && !url) {
        return res.redirect(303, '/?shared=1');
      }

      const sessionId = uuidv4();
      const storedFiles = files.map((f, idx) => ({
        name: sanitizeFilename(f.originalname || 'shared_file'),
        mimetype: f.mimetype || 'application/octet-stream',
        size: f.size,
        filePath: f.path,
        fileUrl: `/api/share-session/${sessionId}/file/${idx}`
      }));

      serverShareSessions.set(sessionId, {
        files: storedFiles,
        text,
        title,
        url,
        expiresAt: Date.now() + 5 * 60 * 1000 // 5 minutes
      });

      console.log(`[ShareTarget Server Fallback] Received ${files.length} file(s), text length ${text.length}. Session: ${sessionId}`);
      res.redirect(303, `/?shared_session=${sessionId}`);
    } catch (procErr) {
      console.error('[ShareTarget Server Fallback] Processing error:', procErr);
      if (!res.headersSent) {
        res.redirect(303, '/?share_error=1');
      }
    }
  });
});

app.get('/share-target', (req, res) => {
  res.redirect(303, '/?shared=1');
});

// Stream specific shared file from disk
app.get('/api/share-session/:id/file/:index', (req, res) => {
  const { id, index } = req.params;
  const session = serverShareSessions.get(id);
  if (!session || !session.files) {
    return res.status(404).json({ error: 'Share session not found or expired' });
  }
  const fileIdx = parseInt(index, 10);
  const file = session.files[fileIdx];
  if (!file || !file.filePath || !fs.existsSync(file.filePath)) {
    return res.status(404).json({ error: 'Shared file not found or expired' });
  }

  res.setHeader('Content-Type', file.mimetype || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
  res.sendFile(path.resolve(file.filePath));
});

// Retrieve and consume shared session data
app.get('/api/share-session/:id', (req, res) => {
  const sessionId = req.params.id;
  const session = serverShareSessions.get(sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Share session not found or expired' });
  }

  // Delete after a brief grace period so transient reconnects or retries don't fail
  setTimeout(() => {
    const s = serverShareSessions.get(sessionId);
    if (s && s.files) {
      s.files.forEach(f => {
        if (f.filePath && fs.existsSync(f.filePath)) {
          try { fs.unlinkSync(f.filePath); } catch (_) {}
        }
      });
    }
    serverShareSessions.delete(sessionId);
  }, 120000); // 2 minutes grace period

  res.json({
    success: true,
    files: session.files.map(f => ({
      name: f.name,
      mimetype: f.mimetype,
      size: f.size,
      fileUrl: f.fileUrl
    })),
    text: session.text,
    title: session.title,
    url: session.url
  });
});


// ============================================================
// API Routes
// ============================================================

// --- Analytics & Admin ---

// Baseline historical counters (merged prior counts)
const BASELINE_COUNTERS = {
  uniqueUsers: 240, // Calibrated starting baseline (was ~240)
  totalTransfers: 133,
  totalFiles: 216,
  totalDownloads: 151
};

// Bot / crawler / uptime monitor detection pattern
const BOT_UA_REGEX = /uptimerobot|pingdom|betterstack|statuscake|uptime|bot|crawler|spider|slurp|headless|lighthouse|inspect|checker|python|curl|wget|axios|postman|node-fetch|go-http|java|ruby|httpclient/i;

app.post('/api/analytics/visit', express.json(), async (req, res) => {
  try {
    const userAgent = req.headers['user-agent'] || '';

    // Ignore bots, crawlers, uptime monitors, and headless clients
    if (!userAgent || BOT_UA_REGEX.test(userAgent)) {
      return res.json({ success: true, ignored: true });
    }

    // Ignore prefetch or preview requests
    if (req.headers['x-purpose'] === 'preview' || req.headers['purpose'] === 'prefetch') {
      return res.json({ success: true, ignored: true });
    }

    const { deviceId } = req.body;
    // Strictly validate legitimate client deviceId format (e.g. "v2_..." generated by dialogs.js)
    if (typeof deviceId === 'string' && /^v2_[a-z0-9]{10,40}$/i.test(deviceId)) {
      if (analyticsLoaded && !analytics.uniqueDevices.has(deviceId)) {
        analytics.uniqueDevices.add(deviceId);
        scheduleAnalyticsSave();
      }
      // Record genuine daily & hourly visitor telemetry in MongoDB
      storage.dailyMetrics.recordVisit(getTodayDateStr(), deviceId, getCurrentTotals());
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed' });
  }
});

// --- Real Telemetry Helpers ---
function getTodayDateStr() {
  return new Date().toISOString().split('T')[0];
}

function getCurrentTotals(activeCount = 0) {
  const baseUnique = BASELINE_COUNTERS.uniqueUsers || 240;
  const baseTransfers = BASELINE_COUNTERS.totalTransfers || 133;
  const baseFiles = BASELINE_COUNTERS.totalFiles || 216;
  const baseDownloads = BASELINE_COUNTERS.totalDownloads || 151;

  return {
    transfers: (analyticsLoaded ? analytics.totalTransfersCreated : 0) + baseTransfers,
    files: (analyticsLoaded ? analytics.totalFilesUploaded : 0) + baseFiles,
    downloads: (analyticsLoaded ? analytics.totalDownloads : 0) + baseDownloads,
    visitors: (analyticsLoaded ? analytics.uniqueDevices.size : 0) + baseUnique,
    activeTransfers: activeCount
  };
}

// Serve the Admin Dashboard (supports /admin, /admin/stats, and ?pass=...)
app.get(['/admin', '/admin/stats'], (req, res) => {
  if (req.query.format === 'legacy') {
    const adminPass = process.env.ADMIN_PASSWORD || 'admin123';
    if (req.query.pass !== adminPass) {
      return res.status(403).send('Forbidden');
    }
    return res.send(`
      <!DOCTYPE html><html><body style="font-family:sans-serif;background:#0f1117;color:#fff;padding:2rem;">
      <h2>LabDrop Admin Stats</h2>
      <p>Transfers: ${(analyticsLoaded ? analytics.totalTransfersCreated : 0) + (BASELINE_COUNTERS.totalTransfers || 0)}</p>
      <p>Files: ${(analyticsLoaded ? analytics.totalFilesUploaded : 0) + (BASELINE_COUNTERS.totalFiles || 0)}</p>
      <p>Downloads: ${(analyticsLoaded ? analytics.totalDownloads : 0) + (BASELINE_COUNTERS.totalDownloads || 0)}</p>
      <p>Users: ${(analyticsLoaded ? analytics.uniqueDevices.size : 0) + (BASELINE_COUNTERS.uniqueUsers || 0)}</p>
      <p><a href="/admin?pass=${req.query.pass}" style="color:#FFD166;">Open Interactive Dashboard</a></p>
      </body></html>
    `);
  }
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Admin: Lab Hub counts & analysis (classes, packs, requests, alerts)
app.get('/api/admin/hub-data', async (req, res) => {
  const adminPass = process.env.ADMIN_PASSWORD || 'admin123';
  const adminKey = process.env.ADMIN_KEY || 'admin';
  const providedKey = req.query.pass || req.headers['x-admin-key'] || req.query.key;
  if (providedKey !== adminPass && providedKey !== adminKey) {
    return res.status(401).json({ error: 'Unauthorized: Invalid admin passkey.' });
  }
  try {
    const snapshot = await storage.hubAdmin.snapshot();
    res.json(buildHubAdminStats(snapshot, Date.now()));
  } catch (err) {
    console.error('[Admin Hub] Failed to build hub stats:', err);
    res.status(500).json({ error: 'Could not load Lab Hub stats.' });
  }
});

// Admin Data API for the interactive dashboard — 100% Genuine Data
app.get('/api/admin/dashboard-data', async (req, res) => {
  const adminPass = process.env.ADMIN_PASSWORD || 'admin123';
  const adminKey = process.env.ADMIN_KEY || 'admin';
  const providedKey = req.query.pass || req.headers['x-admin-key'] || req.query.key;

  if (providedKey !== adminPass && providedKey !== adminKey) {
    return res.status(401).json({ error: 'Unauthorized: Invalid admin passkey.' });
  }

  try {
    const stats = await storage.analytics.get();
    const allTransfers = await storage.transfers.getAll();
    const now = Date.now();
    const activeTransfers = allTransfers.filter(t => now < t.expiresAt && t.status !== 'EXPIRED');
    const activeFilesCount = activeTransfers.reduce((acc, t) => acc + (t.files ? t.files.length : 0), 0);
    const activeStorageBytes = activeTransfers.reduce((acc, t) => acc + (t.totalSize || 0), 0);

    const baseUnique = BASELINE_COUNTERS.uniqueUsers || 240;
    const baseTransfers = BASELINE_COUNTERS.totalTransfers || 133;
    const baseFiles = BASELINE_COUNTERS.totalFiles || 216;
    const baseDownloads = BASELINE_COUNTERS.totalDownloads || 151;

    const totalUnique = (analyticsLoaded ? analytics.uniqueDevices.size : ((stats.uniqueDevices || []).length)) + baseUnique;
    const totalTransfers = (analyticsLoaded ? analytics.totalTransfersCreated : (stats.totalTransfersCreated || 0)) + baseTransfers;
    const totalFiles = (analyticsLoaded ? analytics.totalFilesUploaded : (stats.totalFilesUploaded || 0)) + baseFiles;
    const totalDownloads = (analyticsLoaded ? analytics.totalDownloads : (stats.totalDownloads || 0)) + baseDownloads;

    // Build user lookup map for account resolution
    let userMap = {};
    try {
      const allUsers = await storage.users.find({});
      if (Array.isArray(allUsers)) {
        for (const u of allUsers) {
          userMap[u.id] = u.email;
        }
      }
    } catch (e) {
      console.warn('[Admin Dashboard] Failed to fetch users map:', e);
    }

    // Active transfers list sanitized for admin viewing
    const activeTransfersList = activeTransfers.map(t => {
      // 7-day transfers display the user account; temporary transfers leave it empty
      let account = '';
      if (t.isSavedForLater) {
        account = t.userEmail || userMap[t.userId] || 'Registered User';
      }

      return {
        id: t.id,
        shortCode: t.shortCode,
        name: t.transferName || (t.files && t.files[0] ? t.files[0].originalName : 'Untitled Transfer'),
        account,
        filesCount: (t.files || []).length,
        linksCount: (t.links || []).length,
        totalSize: t.totalSize || 0,
        downloadCount: t.downloadCount || 0,
        createdAt: t.createdAt,
        expiresAt: t.expiresAt,
        timeLeftMs: Math.max(0, t.expiresAt - now),
        isSavedForLater: !!t.isSavedForLater,
        filesSummary: (t.files || []).slice(0, 3).map(f => ({
          name: f.originalName,
          size: f.size,
          category: f.category
        }))
      };
    }).sort((a, b) => b.createdAt - a.createdAt);

    // Retrieve or initialize Today's genuine record in MongoDB
    const todayStr = getTodayDateStr();
    const todayRecord = await storage.dailyMetrics.getToday(todayStr, {
      transfers: totalTransfers,
      files: totalFiles,
      downloads: totalDownloads,
      visitors: totalUnique,
      activeTransfers: activeTransfers.length
    });

    // Retrieve all recorded daily telemetry documents from MongoDB (sorted chronologically)
    const allDaily = await storage.dailyMetrics.getAll();

    // Map 100% genuine timeseries
    const timeseries = allDaily.map(d => ({
      date: d.date,
      timestamp: d.timestamp,
      dailyTransfers: d.transfers || 0,
      cumulativeTransfers: d.cumulativeTransfers || totalTransfers,
      dailyFiles: d.files || 0,
      cumulativeFiles: d.cumulativeFiles || totalFiles,
      dailyDownloads: d.downloads || 0,
      cumulativeDownloads: d.cumulativeDownloads || totalDownloads,
      dailyVisitors: d.visitors || 0,
      cumulativeVisitors: d.cumulativeVisitors || totalUnique,
      activeTransfers: d.activeTransfers || 0,
      storageBytes: d.storageBytes || 0,
      storageMB: Number(((d.storageBytes || 0) / (1024 * 1024)).toFixed(2))
    }));

    // Build Increase-Only Series (Day-Wise and Event-Ticks)
    // Rule: Points are strictly recorded when there is an increase in the count
    // Rule: Start count from current baseline counters (e.g. Transfers: 247, Downloads: 268, Visitors: 240, Files: 376)
    const dayWise = {
      transfers: [],
      files: [],
      downloads: [],
      visitors: []
    };

    let prevT = null, prevF = null, prevD = null, prevV = null;

    allDaily.forEach((d, idx) => {
      const ts = d.timestamp;
      const tVal = d.cumulativeTransfers || totalTransfers;
      const fVal = d.cumulativeFiles || totalFiles;
      const dVal = d.cumulativeDownloads || totalDownloads;
      const vVal = d.cumulativeVisitors || totalUnique;

      if (idx === 0) {
        // Base starting point
        dayWise.transfers.push([ts, tVal]);
        dayWise.files.push([ts, fVal]);
        dayWise.downloads.push([ts, dVal]);
        dayWise.visitors.push([ts, vVal]);
        prevT = tVal; prevF = fVal; prevD = dVal; prevV = vVal;
      } else {
        if (tVal > prevT) { dayWise.transfers.push([ts, tVal]); prevT = tVal; }
        if (fVal > prevF) { dayWise.files.push([ts, fVal]); prevF = fVal; }
        if (dVal > prevD) { dayWise.downloads.push([ts, dVal]); prevD = dVal; }
        if (vVal > prevV) { dayWise.visitors.push([ts, vVal]); prevV = vVal; }
      }
    });

    // Event ticks series: granular timestamps where increases occurred
    const eventTicks = {
      transfers: [],
      files: [],
      downloads: [],
      visitors: []
    };

    if (allDaily.length > 0) {
      const firstDoc = allDaily[0];
      let runningT = firstDoc.cumulativeTransfers || (totalTransfers - (todayRecord.transfers || 0));
      let runningF = firstDoc.cumulativeFiles || (totalFiles - (todayRecord.files || 0));
      let runningD = firstDoc.cumulativeDownloads || (totalDownloads - (todayRecord.downloads || 0));
      let runningV = firstDoc.cumulativeVisitors || 240;

      eventTicks.transfers.push([firstDoc.timestamp, runningT]);
      eventTicks.files.push([firstDoc.timestamp, runningF]);
      eventTicks.downloads.push([firstDoc.timestamp, runningD]);
      eventTicks.visitors.push([firstDoc.timestamp, runningV]);

      allDaily.forEach(doc => {
        const dayStart = doc.timestamp;
        const hourly = doc.hourly || {};
        for (let h = 0; h <= 23; h++) {
          const hData = hourly[h];
          if (!hData) continue;
          const hTime = dayStart + (h * 3600 * 1000);
          let incT = false, incF = false, incD = false, incV = false;

          if ((hData.transfers || 0) > 0) {
            runningT += hData.transfers;
            incT = true;
          }
          if ((hData.files || 0) > 0) {
            runningF += hData.files;
            incF = true;
          }
          if ((hData.downloads || 0) > 0) {
            runningD += hData.downloads;
            incD = true;
          }
          if ((hData.visitors || 0) > 0) {
            runningV += hData.visitors;
            incV = true;
          }

          if (incT) eventTicks.transfers.push([hTime, runningT]);
          if (incF) eventTicks.files.push([hTime, runningF]);
          if (incD) eventTicks.downloads.push([hTime, runningD]);
          if (incV) eventTicks.visitors.push([hTime, runningV]);
        }
      });
    }

    // Build today's 24-hour intraday hourly telemetry (hours 0 to current hour)
    const currentDate = new Date();
    const currentHour = currentDate.getHours();
    const todayStart = new Date(currentDate).setHours(0, 0, 0, 0);
    const hourlyMap = todayRecord.hourly || {};

    let runT = 0, runF = 0, runD = 0, runV = 0;
    const intraday = [];

    for (let h = 0; h <= 23; h++) {
      const hData = hourlyMap[h] || { transfers: 0, files: 0, downloads: 0, visitors: 0, storageBytes: 0 };
      const isPastOrNow = h <= currentHour;
      const tCount = isPastOrNow ? (hData.transfers || 0) : 0;
      const fCount = isPastOrNow ? (hData.files || 0) : 0;
      const dCount = isPastOrNow ? (hData.downloads || 0) : 0;
      const vCount = isPastOrNow ? (hData.visitors || 0) : 0;
      const sBytes = isPastOrNow ? (hData.storageBytes || 0) : 0;

      runT += tCount;
      runF += fCount;
      runD += dCount;
      runV += vCount;

      intraday.push({
        hour: `${h.toString().padStart(2, '0')}:00`,
        timestamp: todayStart + (h * 3600 * 1000),
        transfers: tCount,
        cumulativeTransfers: runT,
        files: fCount,
        cumulativeFiles: runF,
        downloads: dCount,
        cumulativeDownloads: runD,
        visitors: vCount,
        cumulativeVisitors: runV,
        storageBytes: sBytes,
        storageMB: Number((sBytes / (1024 * 1024)).toFixed(2)),
        activeTransfers: (h === currentHour) ? activeTransfers.length : 0
      });
    }

    // Genuine trend calculations (only if real prior days exist in MongoDB)
    const lastDay = timeseries[timeseries.length - 1] || {};
    const prevDay = timeseries.length >= 2 ? timeseries[timeseries.length - 2] : null;

    const trends = {
      isDayOne: !prevDay,
      trackingStartDate: allDaily[0] ? allDaily[0].date : todayStr,
      transfers: {
        today: lastDay.dailyTransfers || 0,
        yesterday: prevDay ? prevDay.dailyTransfers : 0,
        change24h: prevDay ? (lastDay.dailyTransfers - prevDay.dailyTransfers) : 0,
        pct24h: (prevDay && prevDay.dailyTransfers) ? Number((((lastDay.dailyTransfers - prevDay.dailyTransfers) / prevDay.dailyTransfers) * 100).toFixed(1)) : 0
      },
      files: {
        today: lastDay.dailyFiles || 0,
        yesterday: prevDay ? prevDay.dailyFiles : 0,
        change24h: prevDay ? (lastDay.dailyFiles - prevDay.dailyFiles) : 0,
        pct24h: (prevDay && prevDay.dailyFiles) ? Number((((lastDay.dailyFiles - prevDay.dailyFiles) / prevDay.dailyFiles) * 100).toFixed(1)) : 0
      },
      downloads: {
        today: lastDay.dailyDownloads || 0,
        yesterday: prevDay ? prevDay.dailyDownloads : 0,
        change24h: prevDay ? (lastDay.dailyDownloads - prevDay.dailyDownloads) : 0,
        pct24h: (prevDay && prevDay.dailyDownloads) ? Number((((lastDay.dailyDownloads - prevDay.dailyDownloads) / prevDay.dailyDownloads) * 100).toFixed(1)) : 0
      },
      visitors: {
        today: lastDay.dailyVisitors || 0,
        yesterday: prevDay ? prevDay.dailyVisitors : 0,
        change24h: prevDay ? (lastDay.dailyVisitors - prevDay.dailyVisitors) : 0,
        pct24h: (prevDay && prevDay.dailyVisitors) ? Number((((lastDay.dailyVisitors - prevDay.dailyVisitors) / prevDay.dailyVisitors) * 100).toFixed(1)) : 0
      }
    };

    // Real system stats
    const mem = process.memoryUsage();
    const system = {
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      platform: process.platform,
      memoryRssMB: Math.round(mem.rss / 1024 / 1024),
      memoryHeapMB: Math.round(mem.heapUsed / 1024 / 1024),
      mongoStatus: mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected',
      activeSockets: (typeof io !== 'undefined' && io && io.engine) ? io.engine.clientsCount : 0
    };

    res.json({
      success: true,
      timestamp: now,
      isRealDataOnly: true,
      totals: {
        transfers: totalTransfers,
        files: totalFiles,
        downloads: totalDownloads,
        visitors: totalUnique,
        activeTransfers: activeTransfers.length,
        activeFiles: activeFilesCount,
        activeStorageBytes,
        todayStorageBytes: todayRecord.storageBytes || 0
      },
      trends,
      timeseries,
      increaseSeries: {
        dayWise,
        eventTicks
      },
      intraday,
      activeTransfers: activeTransfersList,
      system
    });
  } catch (err) {
    console.error('[Admin Dashboard Error]:', err);
    res.status(500).json({ error: 'Failed to load genuine admin metrics: ' + err.message });
  }
});

// --- Authentication ---

function correctEmailTypos(email) {
  let [localPart, domain] = email.split('@');
  if (!domain) return email;
  
  // Safely auto-correct common typos for major providers
  const gmailTypos = ['gmai.com', 'gamil.com', 'gmail.co', 'gmail.coom', 'gmai.coom', 'gamil.coom', 'gmail.con', 'gmial.com', 'gmaill.com', 'gmal.com', 'gma.com'];
  if (gmailTypos.includes(domain)) domain = 'gmail.com';
  
  const yahooTypos = ['yaho.com', 'yahoo.co', 'yahoo.con', 'yaho.co'];
  if (yahooTypos.includes(domain)) domain = 'yahoo.com';

  const hotmailTypos = ['hotmai.com', 'hotmal.com', 'hotmail.co', 'hotmail.con'];
  if (hotmailTypos.includes(domain)) domain = 'hotmail.com';
  
  // Note: we purposefully do NOT auto-correct "mail.com" because it is a legitimate email provider.

  return `${localPart}@${domain}`;
}


// Middleware to get user from token (optional auth)
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch (e) {
      // Invalid token, ignore
    }
  }
  // Computers logged in by QR stop working once the phone logs them out.
  if (req.user && req.user.sid) {
    linkService.isSessionUsable(req.user)
      .then((ok) => { if (!ok) req.user = undefined; next(); })
      .catch(() => { req.user = undefined; next(); });
    return;
  }
  next();
}

const linkService = createLinkService({
  jwt,
  JWT_SECRET,
  QRCode,
  storage,
  optionalAuth,
  checkSlidingIpLimit,
  publicDir: path.join(__dirname, 'public')
});

const RESET_OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESET_OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
const RESET_OTP_MAX_ATTEMPTS = 5;
const RESET_IP_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RESET_IP_MAX_REQUESTS = 10;
const FEEDBACK_IP_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const FEEDBACK_IP_MAX_REQUESTS = 12;
const resetIpRequestLog = new Map();
const feedbackIpRequestLog = new Map();

function normalizeAuthEmail(rawEmail) {
  if (!rawEmail || typeof rawEmail !== 'string') return '';
  return correctEmailTypos(rawEmail.trim().toLowerCase());
}

function hashResetSecret(email, secret) {
  return crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${email}:${String(secret || '').trim()}`)
    .digest('hex');
}

function constantTimeHexEqual(hexA, hexB) {
  if (!hexA || !hexB || typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function checkSlidingIpLimit(logMap, ipKey, windowMs, maxRequests) {
  const now = Date.now();
  const key = String(ipKey || 'unknown');
  const recent = (logMap.get(key) || []).filter(ts => (now - ts) < windowMs);
  if (recent.length >= maxRequests) {
    logMap.set(key, recent);
    return false;
  }
  recent.push(now);
  logMap.set(key, recent);
  if (logMap.size > 500) {
    for (const [k, list] of logMap.entries()) {
      if (list.every(ts => (now - ts) >= windowMs)) {
        logMap.delete(k);
      }
    }
  }
  return true;
}

function checkResetIpThrottle(ipKey) {
  return checkSlidingIpLimit(resetIpRequestLog, ipKey, RESET_IP_WINDOW_MS, RESET_IP_MAX_REQUESTS);
}

function escapeEmailHtml(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendBrevoEmail({ toEmail, toName, subject, htmlContent, textContent, replyTo }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
  const senderName = (process.env.BREVO_SENDER_NAME || 'LabDrop').trim();

  if (!apiKey || !senderEmail) {
    throw new Error('Email service is not configured on the server.');
  }

  const payload = {
    sender: { name: senderName, email: senderEmail },
    to: [{ email: toEmail, ...(toName ? { name: toName } : {}) }],
    subject,
    htmlContent,
    textContent
  };
  if (replyTo && replyTo.email) {
    payload.replyTo = {
      email: replyTo.email,
      ...(replyTo.name ? { name: replyTo.name } : {})
    };
  }

  const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey
    },
    body: JSON.stringify(payload)
  });

  if (!brevoRes.ok) {
    const errBody = await brevoRes.json().catch(() => ({}));
    console.error('[Brevo] Failed to send email:', brevoRes.status, errBody.message || errBody.code || '');
    throw new Error('Could not send email right now. Please try again shortly.');
  }
}

async function sendBrevoOtpEmail(toEmail, otp) {
  const htmlContent = `
    <div style="margin:0;padding:24px;background:#FAF5E8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1F2937;">
      <div style="max-width:460px;margin:0 auto;background:#FFFDF8;border:1.5px solid #E5DEC9;border-top:4px solid #F59E0B;border-radius:14px;padding:28px 24px;">
        <div style="font-size:20px;font-weight:800;color:#111827;margin-bottom:8px;">LabDrop Password Reset</div>
        <p style="margin:0 0 18px 0;font-size:14px;line-height:1.55;color:#4B5563;">
          Use the verification code below to reset your LabDrop account password. This code expires in <strong>10 minutes</strong>.
        </p>
        <div style="background:#FEF3C7;border:1.5px dashed #F59E0B;border-radius:10px;padding:16px;text-align:center;margin:0 0 18px 0;">
          <span style="font-family:monospace;font-size:30px;font-weight:800;letter-spacing:8px;color:#92400E;">${otp}</span>
        </div>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
          If you did not request a password reset for your LabDrop account, you can safely ignore this email. Your password will remain unchanged.
        </p>
      </div>
    </div>
  `.trim();

  const textContent = `Your LabDrop password reset code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.`;

  await sendBrevoEmail({
    toEmail,
    subject: `Your LabDrop Password Reset Code: ${otp}`,
    htmlContent,
    textContent
  });
}

async function sendOwnerSubmissionEmail({ heading, subject, rows, replyToEmail, replyToName }) {
  const ownerEmail = getSupportContactEmail();
  const rowsHtml = rows
    .filter(r => r && r.value)
    .map(r => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #EFE8D8;font-size:13px;font-weight:700;color:#6B7280;width:130px;vertical-align:top;">${escapeEmailHtml(r.label)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #EFE8D8;font-size:14px;color:#1F2937;white-space:pre-wrap;word-break:break-word;">${escapeEmailHtml(r.value)}</td>
      </tr>
    `).join('');

  const htmlContent = `
    <div style="margin:0;padding:24px;background:#FAF5E8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1F2937;">
      <div style="max-width:560px;margin:0 auto;background:#FFFDF8;border:1.5px solid #E5DEC9;border-top:4px solid #F59E0B;border-radius:14px;padding:24px;">
        <div style="font-size:19px;font-weight:800;color:#111827;margin-bottom:14px;">${escapeEmailHtml(heading)}</div>
        <table style="width:100%;border-collapse:collapse;">
          ${rowsHtml}
        </table>
      </div>
    </div>
  `.trim();

  const textContent = `${heading}\n\n` + rows
    .filter(r => r && r.value)
    .map(r => `${r.label}: ${r.value}`)
    .join('\n');

  await sendBrevoEmail({
    toEmail: ownerEmail,
    toName: 'Yuvaan Kaarthikeyaa',
    subject,
    htmlContent,
    textContent,
    replyTo: replyToEmail ? { email: replyToEmail, name: replyToName || replyToEmail } : null
  });
}

app.post('/api/register', async (req, res) => {
  try {
    let { email, password, rememberDevice } = req.body || {};
    email = normalizeAuthEmail(email);
    if (!email || !password || password.length < 6) {
      return res.status(400).json({ error: 'Valid email and a password of at least 6 characters required.' });
    }
    
    // Basic email validation
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }

    if (await storage.users.findOne({ email })) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await storage.users.insert({
      id: uuidv4(),
      email,
      passwordHash: hashedPassword,
      createdAt: Date.now()
    });

    const expiresIn = rememberDevice === false ? '12h' : '30d';
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn });
    res.json({ success: true, token, user: { id: user.id, email: user.email } });
  } catch (err) {
    console.error('Register error:', err);
    if (err && err.code === 11000) {
      return res.status(409).json({ error: 'Email already registered.' });
    }
    if (err && err.code === 'ERR_DB_UNAVAILABLE') {
      return res.status(503).json({ error: 'Database temporarily unavailable. Please try again in a few seconds.' });
    }
    res.status(500).json({ error: 'Registration failed: ' + err.message });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    let { email, password, rememberDevice } = req.body || {};
    email = normalizeAuthEmail(email);
    if (!email || typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = await storage.users.findOne({ email });
    
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const expiresIn = rememberDevice === false ? '12h' : '30d';
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn });
    res.json({ success: true, token, user: { id: user.id, email: user.email } });
  } catch (err) {
    if (err && err.code === 'ERR_DB_UNAVAILABLE') {
      return res.status(503).json({ error: 'Database temporarily unavailable. Please try again in a few seconds.' });
    }
    res.status(500).json({ error: 'Login failed.' });
  }
});

app.post('/api/forgot-password/request-otp', async (req, res) => {
  try {
    const email = normalizeAuthEmail(req.body && req.body.email);
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    if (!checkResetIpThrottle(req.ip)) {
      return res.status(429).json({ error: 'Too many password reset requests. Please try again in a few minutes.' });
    }

    const user = await storage.users.findOne({ email });
    if (!user) {
      return res.status(404).json({ error: 'No LabDrop account found for that email address.' });
    }

    const now = Date.now();
    const existing = await storage.passwordResets.get(email);
    if (existing && existing.lastSentAt && (now - existing.lastSentAt) < RESET_OTP_COOLDOWN_MS) {
      const retryAfterSeconds = Math.max(1, Math.ceil((RESET_OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000));
      return res.status(429).json({
        error: `Please wait ${retryAfterSeconds}s before requesting another code.`,
        retryAfterSeconds
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    await storage.passwordResets.upsert(email, {
      otpHash: hashResetSecret(email, otp),
      expiresAt: now + RESET_OTP_TTL_MS,
      attempts: 0,
      lastSentAt: now,
      resetTokenHash: null,
      resetTokenExpiresAt: 0
    });

    try {
      await sendBrevoOtpEmail(email, otp);
    } catch (mailErr) {
      await storage.passwordResets.delete(email);
      return res.status(502).json({ error: mailErr.message });
    }

    res.json({
      success: true,
      message: 'A 6-digit verification code has been sent to your email.',
      cooldownSeconds: Math.round(RESET_OTP_COOLDOWN_MS / 1000)
    });
  } catch (err) {
    console.error('[ForgotPassword] Request OTP error:', err);
    if (err && err.code === 'ERR_DB_UNAVAILABLE') {
      return res.status(503).json({ error: 'Database temporarily unavailable. Please try again in a few seconds.' });
    }
    res.status(500).json({ error: 'Could not start password reset.' });
  }
});

app.post('/api/forgot-password/verify-otp', async (req, res) => {
  try {
    const email = normalizeAuthEmail(req.body && req.body.email);
    const otp = String((req.body && req.body.otp) || '').trim();
    if (!email || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Please enter a valid email and 6-digit code.' });
    }

    const record = await storage.passwordResets.get(email);
    const now = Date.now();
    if (!record || !record.expiresAt || now > record.expiresAt) {
      if (record) await storage.passwordResets.delete(email);
      return res.status(400).json({ error: 'Verification code has expired or was not found. Please request a new one.' });
    }

    if ((record.attempts || 0) >= RESET_OTP_MAX_ATTEMPTS) {
      await storage.passwordResets.delete(email);
      return res.status(429).json({ error: 'Too many invalid attempts. Please request a new verification code.' });
    }

    if (!constantTimeHexEqual(record.otpHash, hashResetSecret(email, otp))) {
      const nextAttempts = (record.attempts || 0) + 1;
      if (nextAttempts >= RESET_OTP_MAX_ATTEMPTS) {
        await storage.passwordResets.delete(email);
        return res.status(429).json({ error: 'Too many invalid attempts. Please request a new verification code.' });
      }
      await storage.passwordResets.upsert(email, { ...record, attempts: nextAttempts });
      const remaining = RESET_OTP_MAX_ATTEMPTS - nextAttempts;
      return res.status(400).json({ error: `Incorrect code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.` });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    await storage.passwordResets.upsert(email, {
      ...record,
      resetTokenHash: hashResetSecret(email, resetToken),
      resetTokenExpiresAt: now + RESET_OTP_TTL_MS
    });

    res.json({ success: true, resetToken });
  } catch (err) {
    console.error('[ForgotPassword] Verify OTP error:', err);
    res.status(500).json({ error: 'Could not verify code.' });
  }
});

app.post('/api/forgot-password/reset', async (req, res) => {
  try {
    const email = normalizeAuthEmail(req.body && req.body.email);
    const resetToken = String((req.body && req.body.resetToken) || '').trim();
    const otp = String((req.body && req.body.otp) || '').trim();
    const newPassword = String((req.body && req.body.newPassword) || '');

    if (!email || newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const record = await storage.passwordResets.get(email);
    const now = Date.now();
    if (!record) {
      return res.status(400).json({ error: 'Reset session expired. Please request a new verification code.' });
    }

    const tokenValid = Boolean(
      resetToken &&
      record.resetTokenHash &&
      record.resetTokenExpiresAt &&
      now <= record.resetTokenExpiresAt &&
      constantTimeHexEqual(record.resetTokenHash, hashResetSecret(email, resetToken))
    );
    const otpValid = Boolean(
      !resetToken &&
      /^\d{6}$/.test(otp) &&
      record.expiresAt &&
      now <= record.expiresAt &&
      (record.attempts || 0) < RESET_OTP_MAX_ATTEMPTS &&
      constantTimeHexEqual(record.otpHash, hashResetSecret(email, otp))
    );

    if (!tokenValid && !otpValid) {
      return res.status(400).json({ error: 'Invalid or expired verification session. Please request a new code.' });
    }

    const user = await storage.users.findOne({ email });
    if (!user) {
      await storage.passwordResets.delete(email);
      return res.status(404).json({ error: 'Account not found.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updated = await storage.users.updatePassword(email, passwordHash);
    if (!updated) {
      return res.status(500).json({ error: 'Database unavailable. Could not update password right now.' });
    }

    await storage.passwordResets.delete(email);
    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ success: true, token, user: { id: user.id, email: user.email } });
  } catch (err) {
    console.error('[ForgotPassword] Reset error:', err);
    if (err && err.code === 'ERR_DB_UNAVAILABLE') {
      return res.status(503).json({ error: 'Database temporarily unavailable. Please try again in a few seconds.' });
    }
    res.status(500).json({ error: 'Could not reset password.' });
  }
});

// --- Frictionless User Feedback (Saves to DB + Sends Direct Brevo Email to Owner) ---
app.post('/api/feedback', async (req, res) => {
  try {
    if (!checkSlidingIpLimit(feedbackIpRequestLog, req.ip, FEEDBACK_IP_WINDOW_MS, FEEDBACK_IP_MAX_REQUESTS)) {
      return res.status(429).json({ error: 'Too many submissions. Please wait a few minutes and try again.' });
    }

    const body = req.body || {};
    const rating = String(body.rating || '').trim().slice(0, 60);
    const rawTags = Array.isArray(body.tags) ? body.tags : [];
    const tags = rawTags.map(t => String(t || '').trim().slice(0, 40)).filter(Boolean).slice(0, 10);
    const message = String(body.message || '').trim().slice(0, 2000);
    const email = body.email ? normalizeAuthEmail(String(body.email)) : '';
    const source = String(body.source || 'web').trim().slice(0, 40);

    if (!rating && tags.length === 0 && !message) {
      return res.status(400).json({ error: 'Please tap a rating, select a tag, or write a quick note.' });
    }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
    }

    const entry = {
      id: uuidv4(),
      kind: 'feedback',
      rating,
      tags,
      name: '',
      email,
      subject: '',
      message,
      source: source || 'web',
      createdAt: Date.now()
    };

    await storage.feedbackMessages.insert(entry);

    const summaryTag = rating || (tags.length ? tags[0] : 'New Note');
    await sendOwnerSubmissionEmail({
      heading: 'New LabDrop User Feedback',
      subject: `[LabDrop Feedback] ${summaryTag}`,
      rows: [
        { label: 'Experience', value: rating || '(Not selected)' },
        { label: 'Highlights', value: tags.length ? tags.join(', ') : '(None selected)' },
        { label: 'Note', value: message || '(No written comment)' },
        { label: 'Reply Email', value: email || '(Anonymous — no email provided)' },
        { label: 'Source', value: entry.source },
        { label: 'Submitted At', value: new Date(entry.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) }
      ],
      replyToEmail: email || null
    });

    res.json({ success: true, message: 'Thank you! Your feedback has been sent directly to the LabDrop team.' });
  } catch (err) {
    console.error('[Feedback] Submit error:', err);
    res.status(502).json({ error: err.message || 'Could not send feedback right now. Please try again.' });
  }
});

// --- Direct Contact / Support Submission (Saves to DB + Sends Direct Brevo Email to Owner) ---
app.post('/api/contact', async (req, res) => {
  try {
    if (!checkSlidingIpLimit(feedbackIpRequestLog, req.ip, FEEDBACK_IP_WINDOW_MS, FEEDBACK_IP_MAX_REQUESTS)) {
      return res.status(429).json({ error: 'Too many messages sent. Please wait a few minutes and try again.' });
    }

    const body = req.body || {};
    const name = String(body.name || '').trim().slice(0, 120);
    const email = body.email ? normalizeAuthEmail(String(body.email)) : '';
    const subject = String(body.subject || '').trim().slice(0, 160);
    const message = String(body.message || '').trim().slice(0, 4000);
    const source = String(body.source || 'web').trim().slice(0, 40);

    if (!message || message.length < 3) {
      return res.status(400).json({ error: 'Please write a short message so we know how to help.' });
    }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
    }

    const entry = {
      id: uuidv4(),
      kind: 'contact',
      rating: '',
      tags: [],
      name,
      email,
      subject,
      message,
      source: source || 'web',
      createdAt: Date.now()
    };

    await storage.feedbackMessages.insert(entry);

    const subjectLabel = subject || 'Support Message';
    await sendOwnerSubmissionEmail({
      heading: 'New LabDrop Contact / Support Message',
      subject: `[LabDrop Support] ${subjectLabel}`,
      rows: [
        { label: 'Name', value: name || '(Not provided)' },
        { label: 'Reply Email', value: email || '(Not provided)' },
        { label: 'Subject', value: subjectLabel },
        { label: 'Message', value: message },
        { label: 'Source', value: entry.source },
        { label: 'Submitted At', value: new Date(entry.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) }
      ],
      replyToEmail: email || null,
      replyToName: name || email || null
    });

    res.json({ success: true, message: 'Message sent! We have received your email and will respond soon.' });
  } catch (err) {
    console.error('[Contact] Submit error:', err);
    res.status(502).json({ error: err.message || 'Could not send message right now. Please try again.' });
  }
});

app.get('/api/me', optionalAuth, async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  try {
    const existing = await storage.users.findOne({ id: req.user.userId });
    if (!existing) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
  } catch (err) {
    if (!(err && err.code === 'ERR_DB_UNAVAILABLE')) {
      return res.status(500).json({ error: 'Could not verify session.' });
    }
  }
  res.json({ user: req.user });
});

// --- Account Deletion (In-app & public web URL required by Google Play) ---
const accountDeleteAttempts = new Map();
function allowAccountDeleteAttempt(ip) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const key = String(ip || 'unknown');
  if (accountDeleteAttempts.size > 500) {
    for (const [k, entry] of accountDeleteAttempts.entries()) {
      if (now - entry.resetAt > 0) accountDeleteAttempts.delete(k);
    }
  }
  const cur = accountDeleteAttempts.get(key);
  if (!cur || now > cur.resetAt) {
    accountDeleteAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= 10) return false;
  cur.count++;
  return true;
}

async function handleDeleteAccount(req, res) {
  if (!allowAccountDeleteAttempt(req.ip)) {
    return res.status(429).json({ error: 'Too many account deletion attempts. Please try again in 15 minutes.' });
  }
  try {
    const body = req.body || {};
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmed = body.confirm === true || body.confirm === 'true';
    if (!confirmed) {
      return res.status(400).json({ error: 'Please confirm that you want to permanently delete your account.' });
    }
    if (!password) {
      return res.status(400).json({ error: 'Password is required to delete your account.' });
    }

    let user = null;
    if (req.user && req.user.userId) {
      const requestedEmail = body.email ? normalizeAuthEmail(body.email) : '';
      if (requestedEmail && requestedEmail !== normalizeAuthEmail(req.user.email)) {
        return res.status(400).json({ error: 'Email does not match the signed-in account.' });
      }
      user = await storage.users.findOne({ id: req.user.userId });
    } else {
      const email = normalizeAuthEmail(body.email);
      if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
        return res.status(400).json({ error: 'Please enter a valid registered email address.' });
      }
      user = await storage.users.findOne({ email });
    }

    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    const userTransfers = await storage.transfers.find({ userId: user.id });
    let deletedTransfers = 0;
    for (const transfer of (userTransfers || [])) {
      try {
        if (S3_BUCKET_NAME && !transfer.isOffline) {
          await deleteTransferS3ObjectsPermanently(transfer.id);
        }
        const localDir = path.join(CONFIG.UPLOAD_DIR, transfer.id);
        if (fs.existsSync(localDir)) {
          fs.rmSync(localDir, { recursive: true, force: true });
        }
      } catch (err) {
        console.warn('[Account Delete] Failed to delete files for transfer', transfer.id, err && err.message);
      }
      await storage.transfers.delete(transfer.id);
      deletedTransfers++;
    }

    const actorKey = `u:${user.id}`;
    await Promise.all([
      storage.passwordResets.delete(user.email),
      storage.spaceMemberships.deleteByUser(user.id),
      storage.linkedSessions.deleteByUser(user.id),
      storage.pushSubscriptions.deleteByKey(actorKey),
      storage.devicePushTokens.deleteByKey(actorKey),
      storage.notifyPrefs.deleteByKey(actorKey),
      storage.hubNotifications.deleteByKey(actorKey),
      storage.labSpaces.scrubUser(user.id, user.email),
      storage.labRequests.scrubUser(user.id),
      storage.hubPacks.scrubUser(user.id)
    ]);

    const removed = await storage.users.deleteById(user.id);
    if (!removed) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    res.json({
      success: true,
      deletedTransfers,
      message: 'Your LabDrop account and saved data have been permanently deleted.'
    });
  } catch (err) {
    console.error('[Account Delete] Error:', err);
    if (err && err.code === 'ERR_DB_UNAVAILABLE') {
      return res.status(503).json({ error: 'Database temporarily unavailable. Please try again in a few seconds.' });
    }
    res.status(500).json({ error: 'Could not delete account right now.' });
  }
}

app.post('/api/account/delete', optionalAuth, handleDeleteAccount);
app.delete('/api/account', optionalAuth, handleDeleteAccount);

// --- User's Saved Transfers ---
app.get('/api/my-transfers', optionalAuth, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  
  const now = Date.now();
  const allUserTransfers = await storage.transfers.find({ userId: req.user.userId });
  const activeTransfers = (allUserTransfers || []).filter(t => t.status !== 'EXPIRED' && t.status !== 'PENDING' && t.expiresAt > now);

  const userTransfers = activeTransfers
    .map(t => ({
      id: t.id,
      shortCode: t.shortCode,
      transferName: t.transferName || 'Lab Files',
      createdAt: t.createdAt,
      expiresAt: t.expiresAt,
      fileCount: (t.files || []).length,
      totalSize: t.totalSize || 0,
      requirePin: !!t.pinHash,
      isSavedForLater: !!t.isSavedForLater,
      files: (t.files || []).map(f => ({
        id: f.id,
        name: f.originalName || f.name || 'Untitled File',
        size: f.size || 0,
        category: f.category || 'file',
        mimetype: f.mimetype || ''
      })),
      links: (t.links || []).map(l => (typeof l === 'string' ? l : l.url || l))
    }))
    .sort((a, b) => b.createdAt - a.createdAt); // newest first

  res.json({ transfers: userTransfers });
});

// ============================================================
// Local File Upload API (Offline / LAN Transfers)
// ============================================================

app.put('/api/upload/local/:transferId/:storageName', (req, res) => {
  const { transferId, storageName } = req.params;
  const safeTransferId = String(transferId).replace(/[^a-zA-Z0-9_-]/g, '');
  const safeStorageName = sanitizeFilename(storageName);

  const transferDir = path.join(CONFIG.UPLOAD_DIR, safeTransferId);
  if (!fs.existsSync(transferDir)) {
    fs.mkdirSync(transferDir, { recursive: true });
  }

  const filePath = path.join(transferDir, safeStorageName);
  const writeStream = fs.createWriteStream(filePath);

  req.pipe(writeStream);

  writeStream.on('finish', () => {
    res.status(200).send('OK');
  });

  writeStream.on('error', (err) => {
    console.error(`[Local Upload Error] ${filePath}:`, err);
    res.status(500).json({ error: 'Failed to write local file.' });
  });
});

// ============================================================
// Direct-to-S3 Presigned Upload API (10,000+ Concurrent Capacity)
// ============================================================

// --- 1. Initiate Direct-to-S3 Presigned Upload ---
app.post('/api/upload/initiate', optionalAuth, async (req, res) => {
  try {
    const rawFiles = Array.isArray(req.body.files) ? req.body.files : [];
    let links = [];
    if (Array.isArray(req.body.links)) {
      links = req.body.links
        .filter(link => typeof link === 'string' && link.trim() !== '')
        .slice(0, 50)
        .map(link => link.substring(0, 2000000));
    }

    if (rawFiles.length === 0 && links.length === 0) {
      return res.status(400).json({ error: 'No files or links selected.' });
    }

    if (rawFiles.length > CONFIG.MAX_FILES_PER_TRANSFER) {
      return res.status(400).json({
        error: `Too many files. Maximum is ${CONFIG.MAX_FILES_PER_TRANSFER} files per transfer.`
      });
    }

    // Validate blocked extensions and individual file sizes
    let totalSize = 0;
    for (const f of rawFiles) {
      if (!f || typeof f.name !== 'string') {
        return res.status(400).json({ error: 'Invalid file payload.' });
      }
      const ext = path.extname(f.name).toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext)) {
        return res.status(400).json({ error: `File type "${ext}" is not allowed for security reasons.` });
      }
      const size = Number(f.size) || 0;
      if (size > CONFIG.MAX_FILE_SIZE) {
        return res.status(413).json({
          error: `File "${f.name}" is too large. Maximum size is ${Math.round(CONFIG.MAX_FILE_SIZE / (1024 * 1024))}MB per file.`
        });
      }
      totalSize += size;
    }

    if (totalSize > CONFIG.MAX_TOTAL_SIZE) {
      return res.status(413).json({
        error: `Total size exceeds the ${Math.round(CONFIG.MAX_TOTAL_SIZE / (1024 * 1024))}MB limit.`
      });
    }

    const transferId = uuidv4();
    const now = Date.now();

    let shortCode;
    try {
      shortCode = await allocateTransferCode(req.body.customCode || req.body.transferCode);
    } catch (codeErr) {
      return res.status(codeErr.statusCode || 400).json({ error: codeErr.message });
    }

    let expiresAt = now + CONFIG.TRANSFER_EXPIRY_MINUTES * 60 * 1000;
    let isSavedForLater = false;
    let userId = null;
    let userEmail = null;

    if (req.user && (req.body.saveForLater === true || req.body.saveForLater === 'true')) {
      expiresAt = now + (7 * 24 * 60 * 60 * 1000); // 7 days
      isSavedForLater = true;
      userId = req.user.userId;
      userEmail = req.user.email || null;
    }

    const transferName = req.body.transferName ? String(req.body.transferName).trim().substring(0, 50) : null;
    let pin = null;
    let pinHash = null;

    if (req.body.requirePin === true) {
      if (req.body.customPin && req.body.customPin.length === 6 && /^\d+$/.test(req.body.customPin)) {
        pin = req.body.customPin;
      } else {
        pin = generatePin();
      }
      pinHash = hashPin(pin);
    }

    let folderStructure = {};
    if (req.body.folderStructure && typeof req.body.folderStructure === 'object') {
      for (const [k, v] of Object.entries(req.body.folderStructure)) {
        if (typeof k === 'string' && typeof v === 'string') {
          folderStructure[k.substring(0, 1000)] = v.substring(0, 100);
        }
      }
    }

    const requestedOffline = (req.body.isOffline === true || req.body.isOffline === 'true');
    const reqHost = (req.get('host') || '').toLowerCase();
    if (requestedOffline && (process.env.RENDER || (!reqHost.includes('localhost') && !reqHost.includes('127.0.0.1')))) {
      return res.status(400).json({
        error: 'Offline Direct Transfer is only available in the LabDrop Android App. Download it at https://labdrop.online/app.html'
      });
    }
    const isOfflineTransfer = (requestedOffline || !S3_BUCKET_NAME);

    // Generate S3 presigned PUT URLs or local upload URLs for each file
    const files = [];
    const presignedFiles = [];

    for (const f of rawFiles) {
      const fileId = uuidv4();
      const sanitized = sanitizeFilename(f.name);
      const storageName = `${fileId}__${sanitized}`;
      const s3Key = `${transferId}/${storageName}`;
      const contentType = f.type || 'application/octet-stream';

      let uploadUrl;
      if (isOfflineTransfer) {
        uploadUrl = `/api/upload/local/${transferId}/${storageName}`;
      } else {
        try {
          const putCommand = new PutObjectCommand({
            Bucket: S3_BUCKET_NAME,
            Key: s3Key,
            ContentType: contentType,
          });
          uploadUrl = await getSignedUrl(s3Client, putCommand, { expiresIn: 900 }); // 15 mins
        } catch (s3Err) {
          console.warn('[S3 Presign Warning] Could not presign URL, using local route:', s3Err.message);
          uploadUrl = `/api/upload/local/${transferId}/${storageName}`;
        }
      }

      files.push({
        id: fileId,
        originalName: sanitized,
        storageName,
        size: Number(f.size) || 0,
        mimetype: contentType,
        category: getFileCategory(sanitized),
      });

      presignedFiles.push({
        id: fileId,
        name: sanitized,
        storageName,
        uploadUrl,
        type: contentType,
        size: Number(f.size) || 0
      });
    }

    const isPending = files.length > 0;
    const initialStatus = isPending ? 'PENDING' : 'ACTIVE';

    // Proximity Lock setup
    let proximity = null;
    if (req.body.proximityLock === true || req.body.proximityLock === 'true') {
      proximity = {
        enabled: true,
        lat: req.body.senderLat ? parseFloat(req.body.senderLat) : null,
        lon: req.body.senderLon ? parseFloat(req.body.senderLon) : null,
        radius: parseInt(req.body.proximityRadius || '25', 10),
        senderIp: req.headers['x-forwarded-for'] || req.socket.remoteAddress || ''
      };
    }

    const transfer = {
      id: transferId,
      shortCode,
      transferName,
      pinHash,
      failedPinAttempts: 0,
      files,
      links,
      folderStructure,
      createdAt: now,
      expiresAt,
      totalSize,
      downloadCount: 0,
      isSavedForLater,
      isOffline: isOfflineTransfer,
      proximity,
      userId,
      userEmail,
      status: initialStatus
    };

    await storage.transfers.set(transferId, transfer);

    // If there are no files (links only), activate immediately and return QR code
    if (!isPending) {
      analytics.totalTransfersCreated++;
      scheduleAnalyticsSave();
      storage.dailyMetrics.recordTransfer(getTodayDateStr(), { filesCount: 0, storageBytes: 0, currentTotals: getCurrentTotals() });

      const protocol = req.headers['x-forwarded-proto'] || req.protocol;
      const host = req.get('host');
      let baseUrl = `${protocol}://${host}`;
      if (host.includes('localhost') || host.includes('127.0.0.1')) {
        const localIP = getLocalIPv4();
        if (localIP) baseUrl = `http://${localIP}:${CONFIG.PORT}`;
      } else {
        baseUrl = process.env.PUBLIC_URL || 'https://labdrop.online';
      }
      const transferUrl = `${baseUrl}/t/${transferId}`;
      const directUrl = `${baseUrl}/?code=${shortCode}`;

      const qrDataUrl = await QRCode.toDataURL(transferUrl, {
        width: 400,
        margin: 2,
        color: { dark: '#000000', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      });

      return res.json({
        isComplete: true,
        transferId,
        shortCode,
        transferName: transfer.transferName,
        url: directUrl,
        rawTransferUrl: transferUrl,
        directUrl,
        shortUrl: `${baseUrl}/code=${shortCode}`,
        qrCode: qrDataUrl,
        files: [],
        links,
        totalSize: 0,
        fileCount: 0,
        linkCount: links.length,
        expiresAt,
        expiryMinutes: CONFIG.TRANSFER_EXPIRY_MINUTES,
        pin,
        folderStructure
      });
    }

    res.json({
      isComplete: false,
      transferId,
      shortCode,
      files: presignedFiles,
      pin,
      expiresAt
    });
  } catch (err) {
    console.error('[Upload Initiate Error]:', err);
    res.status(500).json({ error: err.message || 'Failed to initiate transfer.' });
  }
});

// --- 2. Complete Direct-to-S3 Presigned Upload ---
app.post('/api/upload/complete', optionalAuth, async (req, res) => {
  try {
    const { transferId, pin } = req.body;
    if (!transferId) {
      return res.status(400).json({ error: 'Missing transferId.' });
    }

    const transfer = await storage.transfers.get(transferId);
    if (!transfer) {
      return res.status(404).json({ error: 'Transfer not found or expired.' });
    }

    // Verify files on local disk or S3 and update actual sizes
    for (const f of transfer.files) {
      const localPath = path.join(CONFIG.UPLOAD_DIR, transfer.id, f.storageName);
      if (transfer.isOffline || fs.existsSync(localPath)) {
        try {
          if (fs.existsSync(localPath)) {
            f.size = fs.statSync(localPath).size;
          }
        } catch (_) {}
      } else {
        try {
          const head = await s3Client.send(new HeadObjectCommand({
            Bucket: S3_BUCKET_NAME,
            Key: `${transfer.id}/${f.storageName}`
          }));
          if (head.ContentLength) {
            f.size = head.ContentLength;
          }
        } catch (err) {
          console.warn(`[Upload Complete] Note: Could not head-check ${f.storageName}:`, err.message);
          if (fs.existsSync(localPath)) {
            f.size = fs.statSync(localPath).size;
          }
        }
      }
    }

    transfer.status = 'ACTIVE';
    transfer.totalSize = transfer.files.reduce((sum, f) => sum + (f.size || 0), 0);
    await storage.transfers.set(transfer.id, transfer);

    // Update analytics
    analytics.totalTransfersCreated++;
    analytics.totalFilesUploaded += transfer.files.length;
    scheduleAnalyticsSave();
    storage.dailyMetrics.recordTransfer(getTodayDateStr(), { filesCount: transfer.files.length, storageBytes: transfer.totalSize || 0, currentTotals: getCurrentTotals() });

    // Generate QR code
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    let baseUrl = `${protocol}://${host}`;
    if (transfer.isOffline || host.includes('localhost') || host.includes('127.0.0.1')) {
      const localIP = getLocalIPv4();
      if (localIP) baseUrl = `http://${localIP}:${CONFIG.PORT}`;
    } else {
      baseUrl = process.env.PUBLIC_URL || 'https://labdrop.online';
    }
    const transferUrl = `${baseUrl}/t/${transfer.id}`;
    const directUrl = `${baseUrl}/?code=${transfer.shortCode}`;

    const qrDataUrl = await QRCode.toDataURL(transferUrl, {
      width: 400,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    });

    res.json({
      transferId: transfer.id,
      shortCode: transfer.shortCode,
      transferName: transfer.transferName,
      url: directUrl,
      rawTransferUrl: transferUrl,
      directUrl,
      shortUrl: `${baseUrl}/code=${transfer.shortCode}`,
      qrCode: qrDataUrl,
      files: transfer.files.map((f) => ({
        id: f.id,
        name: f.originalName,
        size: f.size,
        category: f.category,
      })),
      links: transfer.links || [],
      totalSize: transfer.totalSize,
      fileCount: transfer.files.length,
      linkCount: transfer.links ? transfer.links.length : 0,
      expiresAt: transfer.expiresAt,
      expiryMinutes: CONFIG.TRANSFER_EXPIRY_MINUTES,
      pin: pin || null,
      folderStructure: transfer.folderStructure || {}
    });
  } catch (err) {
    console.error('[Upload Complete Error]:', err);
    res.status(500).json({ error: err.message || 'Failed to complete transfer.' });
  }
});

// --- Legacy Server-Relayed Upload (Fallback) ---
app.post('/api/upload', optionalAuth, (req, res) => {
  const uploadHandler = upload.array('files', CONFIG.MAX_FILES_PER_TRANSFER);

  uploadHandler(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: `File too large. Maximum size is ${Math.round(CONFIG.MAX_FILE_SIZE / (1024 * 1024))}MB per file.`,
          });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({
            error: `Too many files. Maximum is ${CONFIG.MAX_FILES_PER_TRANSFER} files per transfer.`,
          });
        }
        return res.status(400).json({ error: err.message });
      }
      return res.status(400).json({ error: err.message || 'Upload failed.' });
    }

    let links = [];
    if (req.body.links) {
      try {
        const parsedLinks = JSON.parse(req.body.links);
        if (Array.isArray(parsedLinks)) {
          links = parsedLinks
            .filter(link => typeof link === 'string' && link.trim() !== '')
            .slice(0, 50)
            .map(link => link.substring(0, 2000000));
        }
      } catch (e) {
        console.warn('Failed to parse links from request:', req.body.links);
      }
    }

    if ((!req.files || req.files.length === 0) && links.length === 0) {
      return res.status(400).json({ error: 'No files or links selected.' });
    }

    const transferId = req.transferId;
    const now = Date.now();

    let shortCode;
    try {
      shortCode = await allocateTransferCode(req.body.customCode || req.body.transferCode);
    } catch (codeErr) {
      return res.status(codeErr.statusCode || 400).json({ error: codeErr.message });
    }

    let expiresAt = now + CONFIG.TRANSFER_EXPIRY_MINUTES * 60 * 1000;
    
    let isSavedForLater = false;
    let userId = null;
    let userEmail = null;

    if (req.user && (req.body.saveForLater === 'true' || req.body.saveForLater === true)) {
      expiresAt = now + (7 * 24 * 60 * 60 * 1000); // exactly 7 days
      isSavedForLater = true;
      userId = req.user.userId;
      userEmail = req.user.email || null;
    }

    const files = await Promise.all(req.files.map(async (f) => {
      // multer-s3 puts the final path in f.key: transferId/fileId__sanitized
      const keyParts = f.key.split('/');
      const filename = keyParts[keyParts.length - 1]; // fileId__sanitized
      const parts = filename.split('__');
      const fileId = parts[0];
      const sanitized = parts.slice(1).join('__');
      
      let size = f.size;
      if (size === undefined || size === 0) {
        try {
          const headData = await s3Client.send(new HeadObjectCommand({
            Bucket: S3_BUCKET_NAME,
            Key: f.key
          }));
          size = headData.ContentLength || 0;
        } catch (err) {
          console.error(`Failed to fetch file size for ${f.key}:`, err);
          size = 0;
        }
      }

      return {
        id: fileId,
        originalName: sanitized,
        storageName: filename,
        size: size,
        mimetype: f.mimetype,
        category: getFileCategory(sanitized),
      };
    }));

    const totalSize = files.reduce((sum, f) => sum + f.size, 0);

    // Enforce total transfer size limit
    if (totalSize > CONFIG.MAX_TOTAL_SIZE) {
      return res.status(413).json({ error: `Total size exceeds the ${Math.round(CONFIG.MAX_TOTAL_SIZE / (1024*1024))}MB limit.` });
    }

    const transferName = req.body.transferName ? req.body.transferName.trim().substring(0, 50) : null;
    let pin = null;
    let pinHash = null;

    if (req.body.requirePin === 'true') {
      if (req.body.customPin && req.body.customPin.length === 6) {
        pin = req.body.customPin;
      } else {
        pin = generatePin();
      }
      pinHash = hashPin(pin);
    }
    

    let folderStructure = {};
    if (req.body.folderStructure) {
      try {
        const parsedFS = JSON.parse(req.body.folderStructure);
        if (typeof parsedFS === 'object' && parsedFS !== null) {
          // Limit keys and values to reasonable string lengths for safety
          for (const [k, v] of Object.entries(parsedFS)) {
            if (typeof k === 'string' && typeof v === 'string') {
              folderStructure[k.substring(0, 1000)] = v.substring(0, 100);
            }
          }
        }
      } catch (e) {
        console.warn('Failed to parse folderStructure from request:', req.body.folderStructure);
      }
    }

    const transfer = {
      id: transferId,
      shortCode,
      transferName,
      pinHash,
      failedPinAttempts: 0,
      files,
      links,
      folderStructure,
      createdAt: now,
      expiresAt,
      totalSize,
      downloadCount: 0,
      isSavedForLater,
      userId,
      userEmail
    };

    await storage.transfers.set(transferId, transfer);
    
    // Update analytics
    analytics.totalTransfersCreated++;
    analytics.totalFilesUploaded += files.length;
    scheduleAnalyticsSave();
    storage.dailyMetrics.recordTransfer(getTodayDateStr(), { filesCount: files.length, storageBytes: totalSize || 0, currentTotals: getCurrentTotals() });

    // Generate QR code
    // Use PUBLIC_URL env var if set, otherwise infer from the request host
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    let baseUrl = `${protocol}://${host}`;
    if (host.includes('localhost') || host.includes('127.0.0.1')) {
      const localIP = getLocalIPv4();
      if (localIP) baseUrl = `http://${localIP}:${CONFIG.PORT}`;
    } else {
      baseUrl = process.env.PUBLIC_URL || 'https://labdrop.online';
    }
    const transferUrl = `${baseUrl}/t/${transferId}`;
    const directUrl = `${baseUrl}/?code=${shortCode}`;

    try {
      const qrDataUrl = await QRCode.toDataURL(transferUrl, {
        width: 400,
        margin: 2,
        color: { dark: '#000000', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      });

      res.json({
        transferId,
        shortCode,
        transferName: transfer.transferName,
        url: transferUrl,
        qrCode: qrDataUrl,
        files: files.map((f) => ({
          id: f.id,
          name: f.originalName,
          size: f.size,
          category: f.category,
        })),
        links,
        totalSize,
        fileCount: files.length,
        linkCount: links.length,
        expiresAt,
        expiryMinutes: CONFIG.TRANSFER_EXPIRY_MINUTES,
        pin: pin // Send PIN back once so desktop UI can display it
      });
    } catch (qrErr) {
      console.error('QR code generation failed:', qrErr);
      res.status(500).json({ error: 'Failed to generate QR code.' });
    }
  });
});

// --- Real-Time Transfer Event Subscribers (SSE) ---
const transferEventSubscribers = new Map(); // transferId -> Set<res>

async function resolveTransferByParam(idOrCode) {
  if (!idOrCode) return null;
  let transfer = await storage.transfers.get(idOrCode);
  if (!transfer && /^[a-z0-9]{4,20}$/i.test(idOrCode)) {
    transfer = await storage.transfers.findByActiveCode(String(idOrCode).toUpperCase());
  }
  return transfer;
}

function buildPublicTransferPayload(transfer) {
  const filesList = Array.isArray(transfer.files) ? transfer.files : [];
  const linksList = Array.isArray(transfer.links) ? transfer.links : [];
  return {
    id: transfer.id,
    shortCode: transfer.shortCode,
    transferName: transfer.transferName,
    requirePin: !!transfer.pinHash,
    isOffline: !!transfer.isOffline,
    proximity: transfer.proximity ? { enabled: true, radius: transfer.proximity.radius || 25 } : null,
    files: filesList.map((f) => ({
      id: f.id,
      name: f.originalName || f.name,
      originalName: f.originalName || f.name,
      customName: f.customName || f.originalName || f.name,
      size: f.size || 0,
      category: f.category || 'file',
      mimeType: f.mimeType || f.mimetype || 'application/octet-stream',
    })),
    links: linksList,
    folderStructure: transfer.folderStructure || {},
    totalSize: transfer.totalSize || 0,
    fileCount: filesList.length,
    linkCount: linksList.length,
    createdAt: transfer.createdAt,
    expiresAt: transfer.expiresAt,
    version: transfer.version || 0,
  };
}

function broadcastTransferUpdate(transfer, reason = 'files_added', meta = {}) {
  if (!transfer || !transfer.id) return;
  const subs = transferEventSubscribers.get(transfer.id);
  if (!subs || subs.size === 0) return;

  const payload = JSON.stringify({
    reason,
    ...meta,
    transfer: reason === 'expired' ? null : buildPublicTransferPayload(transfer),
  });

  for (const clientRes of Array.from(subs)) {
    try {
      clientRes.write(`event: ${reason}\ndata: ${payload}\n\n`);
      if (typeof clientRes.flush === 'function') clientRes.flush();
      if (reason === 'expired') {
        subs.delete(clientRes);
        try { clientRes.end(); } catch (_) {}
      }
    } catch (_) {
      subs.delete(clientRes);
    }
  }
  if (subs.size === 0) {
    transferEventSubscribers.delete(transfer.id);
  }
}

// --- Real-time transfer updates stream (SSE for receivers) ---
app.get('/api/transfer/:id/events', async (req, res) => {
  const transfer = await resolveTransferByParam(req.params.id);
  if (!transfer) {
    return res.status(404).json({ error: 'Transfer not found or has expired.' });
  }
  if (transfer.status === 'PENDING') {
    return res.status(409).json({ error: 'Transfer upload in progress.' });
  }
  if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
    return res.status(410).json({ error: 'This transfer has expired.' });
  }
  if (!verifyPin(req, res, transfer)) return;

  const proxCheck = checkTransferProximity(req, transfer);
  if (!proxCheck.ok) {
    return res.status(403).json({ error: proxCheck.reason, proximityBlocked: true });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  if (!transferEventSubscribers.has(transfer.id)) {
    transferEventSubscribers.set(transfer.id, new Set());
  }
  transferEventSubscribers.get(transfer.id).add(res);

  const initialPayload = JSON.stringify({
    reason: 'ready',
    transfer: buildPublicTransferPayload(transfer),
  });
  res.write(`retry: 1500\nevent: ready\ndata: ${initialPayload}\n\n`);
  if (typeof res.flush === 'function') res.flush();

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
      if (typeof res.flush === 'function') res.flush();
    } catch (_) {
      clearInterval(heartbeat);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = transferEventSubscribers.get(transfer.id);
    if (set) {
      set.delete(res);
      if (set.size === 0) transferEventSubscribers.delete(transfer.id);
    }
  });
});

// --- Get transfer details (used by mobile page) ---
app.get('/api/transfer/:id', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const transfer = await resolveTransferByParam(req.params.id);

  if (!transfer) {
    return res.status(404).json({ error: 'Transfer not found or has expired.' });
  }

  if (transfer.status === 'PENDING') {
    return res.status(409).json({ error: 'Transfer upload in progress. Please wait.' });
  }

  if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
    return res.status(410).json({ error: 'This transfer has expired.' });
  }

  if (!verifyPin(req, res, transfer)) return;

  const proxCheck = checkTransferProximity(req, transfer);
  if (!proxCheck.ok) {
    return res.status(403).json({
      error: proxCheck.reason,
      proximityBlocked: true,
      requiresGps: proxCheck.requiresGps || false,
      distance: proxCheck.distance || null,
      maxRadius: proxCheck.radius || 25
    });
  }

  res.json(buildPublicTransferPayload(transfer));
});

// --- Verify Proximity with Receiver Location ---
app.post('/api/transfer/:id/verify-proximity', async (req, res) => {
  const transfer = await storage.transfers.get(req.params.id);
  if (!transfer) return res.status(404).json({ error: 'Transfer not found or expired.' });
  const proxCheck = checkTransferProximity(req, transfer);
  if (!proxCheck.ok) {
    return res.status(403).json({
      success: false,
      error: proxCheck.reason,
      proximityBlocked: true,
      distance: proxCheck.distance || null,
      maxRadius: proxCheck.radius || 25
    });
  }
  res.json({
    success: true,
    distance: proxCheck.distance || 0,
    message: proxCheck.reason || 'Proximity verified.'
  });
});

// --- Download all files as ZIP ---
// NOTE: This route MUST be defined before /download/:transferId/:fileId
// otherwise Express will match "zip" as a :fileId parameter.
app.get('/download/:transferId/zip', async (req, res) => {
  const transfer = await storage.transfers.get(req.params.transferId);

  if (!transfer) {
    if (req.accepts('html')) return res.status(404).sendFile(path.join(__dirname, 'public', 'expired.html'));
    return res.status(404).json({ error: 'Transfer not found or has expired.' });
  }

  if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
    if (req.accepts('html')) return res.status(410).sendFile(path.join(__dirname, 'public', 'expired.html'));
    return res.status(410).json({ error: 'This transfer has expired.' });
  }

  if (!verifyPin(req, res, transfer)) return;

  const proxCheckZip = checkTransferProximity(req, transfer);
  if (!proxCheckZip.ok) {
    return res.status(403).json({ error: proxCheckZip.reason, proximityBlocked: true });
  }

  const fsMap = transfer.folderStructure || {};

  let filesToZip = transfer.files || [];
  if (req.query.files) {
    const selectedIds = new Set(req.query.files.split(','));
    filesToZip = (transfer.files || []).filter(f => selectedIds.has(f.id));
  }

  if (!filesToZip || filesToZip.length === 0) {
    return res.status(400).json({ error: 'No files to download in this transfer.' });
  }

  // Determine ZIP filename (query param > transferName > shortCode)
  let baseName = req.query.name ? req.query.name : (transfer.transferName || transfer.shortCode);
  baseName = sanitizeFilename(baseName);
  if (baseName.toLowerCase().endsWith('.zip')) {
    baseName = baseName.slice(0, -4);
  }
  const zipFilename = `LabDrop-${baseName}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', safeDisposition('attachment', zipFilename));

  const archive = archiver('zip', { zlib: { level: 5 } });

  archive.on('warning', (err) => {
    if (err.code === 'ENOENT') {
      console.warn('Archiver warning:', err);
    } else {
      console.error('Archiver warning:', err);
    }
  });

  archive.on('error', (err) => {
    console.error('Archive error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to create ZIP archive.' });
    }
  });

  res.on('close', () => {
    if (!res.writableEnded) {
      archive.abort();
    }
  });

  archive.pipe(res);

  const usedEntryNames = new Set();

  for (const file of filesToZip) {
    const folderName = fsMap[file.originalName];
    let entryName = file.originalName;
    if (folderName) {
       // Prevent directory traversal attacks in the ZIP structure itself
       const safeFolder = folderName.replace(/^(\.\.(\/|\\|$))+/, '');
       entryName = path.join(safeFolder, file.originalName).replace(/\\/g, '/');
    }

    // Handle duplicate entry names inside zip
    let finalEntryName = entryName;
    let counter = 1;
    const parsedPath = path.posix.parse(entryName);
    while (usedEntryNames.has(finalEntryName.toLowerCase())) {
      finalEntryName = path.posix.join(
        parsedPath.dir,
        `${parsedPath.name} (${counter})${parsedPath.ext}`
      );
      counter++;
    }
    usedEntryNames.add(finalEntryName.toLowerCase());

    // Check local disk first (for offline transfers)
    const localPath = path.join(CONFIG.UPLOAD_DIR, transfer.id, file.storageName);
    if (fs.existsSync(localPath)) {
      archive.append(fs.createReadStream(localPath), { name: finalEntryName });
      continue;
    }

    const s3Key = `${transfer.id}/${file.storageName}`;
    const command = new GetObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: s3Key,
    });

    try {
      const response = await s3Client.send(command);
      archive.append(response.Body, { name: finalEntryName });
    } catch (err) {
      console.error(`Failed to fetch file from S3 for ZIP: ${s3Key}`, err);
    }
  }

  transfer.downloadCount = (transfer.downloadCount || 0) + 1;
  await storage.transfers.set(transfer.id, transfer);
  analytics.totalDownloads++;
  scheduleAnalyticsSave();
  storage.dailyMetrics.recordDownload(getTodayDateStr(), { currentTotals: getCurrentTotals() });
  archive.finalize();
});

// --- Download a single file ---
function resolveInlineMimeType(filename, fallbackMime) {
  const ext = path.extname(filename || '').toLowerCase();
  const codeTextExtensions = [
    '.c', '.cpp', '.cc', '.cxx', '.h', '.hpp', '.java', '.py', '.js', '.mjs', '.cjs',
    '.ts', '.tsx', '.jsx', '.html', '.htm', '.css', '.scss', '.json', '.xml', '.sql',
    '.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1', '.txt', '.md', '.log', '.csv',
    '.r', '.kt', '.kts', '.rs', '.go', '.php', '.cs', '.swift', '.yaml', '.yml',
    '.ini', '.conf', '.asm', '.s', '.toml', '.env'
  ];
  const imageMimeTypes = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp',
    '.ico': 'image/x-icon'
  };
  if (codeTextExtensions.includes(ext)) return 'text/plain; charset=utf-8';
  if (imageMimeTypes[ext]) return imageMimeTypes[ext];
  if (ext === '.pdf') return 'application/pdf';
  return fallbackMime || 'application/octet-stream';
}

// Content-Disposition that works for any file name (non-English letters would otherwise crash the header).
function safeDisposition(type, name) {
  const full = String(name || 'file');
  // Plain fallback name: only characters every parser accepts (storage like B2 is strict).
  const ascii = full.replace(/[^A-Za-z0-9 ._-]/g, '_') || 'file';
  // RFC 5987: encodeURIComponent leaves ' ( ) * unescaped, which strict parsers reject.
  const encoded = encodeURIComponent(full).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

app.get('/download/:transferId/:fileId', async (req, res) => {
  const transfer = await storage.transfers.get(req.params.transferId);

  if (!transfer) {
    if (req.accepts('html')) return res.status(404).sendFile(path.join(__dirname, 'public', 'expired.html'));
    return res.status(404).json({ error: 'Transfer not found or has expired.' });
  }

  if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
    if (req.accepts('html')) return res.status(410).sendFile(path.join(__dirname, 'public', 'expired.html'));
    return res.status(410).json({ error: 'This transfer has expired.' });
  }

  if (!verifyPin(req, res, transfer)) return;

  const proxCheckFile = checkTransferProximity(req, transfer);
  if (!proxCheckFile.ok) {
    return res.status(403).json({ error: proxCheckFile.reason, proximityBlocked: true });
  }

  const file = transfer.files.find((f) => f.id === req.params.fileId);

  if (!file) {
    if (req.accepts('html')) return res.status(404).sendFile(path.join(__dirname, 'public', 'expired.html'));
    return res.status(404).json({ error: 'File not found.' });
  }

  const localFilePath = path.join(CONFIG.UPLOAD_DIR, transfer.id, file.storageName);
  if (fs.existsSync(localFilePath)) {
    const isInline = req.query.inline === '1' || req.query.preview === '1';
    let downloadFilename = req.query.name ? String(req.query.name) : file.originalName;
    const resolvedMime = isInline
      ? resolveInlineMimeType(downloadFilename || file.originalName, file.mimetype)
      : (file.mimetype || 'application/octet-stream');
    res.setHeader('Content-Type', resolvedMime);
    res.setHeader('Content-Disposition', safeDisposition(isInline ? 'inline' : 'attachment', downloadFilename));
    res.setHeader('Content-Length', fs.statSync(localFilePath).size);
    transfer.downloadCount = (transfer.downloadCount || 0) + 1;
    storage.transfers.set(transfer.id, transfer).catch(() => {});
    return fs.createReadStream(localFilePath).pipe(res);
  }

  const s3Key = `${transfer.id}/${file.storageName}`;
  const command = new GetObjectCommand({
    Bucket: S3_BUCKET_NAME,
    Key: s3Key,
  });

  // Fast path: send the browser straight to file storage with a short-lived signed link,
  // so the file does not have to pass through this server. Only for real downloads
  // (link clicks, app downloads); page scripts that fetch() a file keep the streamed path.
  const fetchMode = String(req.get('sec-fetch-mode') || '').toLowerCase();
  const wantsInline = req.query.inline === '1' || req.query.preview === '1';
  if (!wantsInline && (!fetchMode || fetchMode === 'navigate') && req.query.stream !== '1') {
    try {
      const name = req.query.name ? String(req.query.name) : (file.originalName || 'file');
      const signed = await getSignedUrl(s3Client, new GetObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: s3Key,
        ResponseContentDisposition: safeDisposition('attachment', name),
        ResponseContentType: file.mimetype || 'application/octet-stream',
      }), { expiresIn: 600 });
      transfer.downloadCount = (transfer.downloadCount || 0) + 1;
      storage.transfers.set(transfer.id, transfer).catch(() => {});
      analytics.totalDownloads++;
      scheduleAnalyticsSave();
      try { storage.dailyMetrics.recordDownload(getTodayDateStr(), { currentTotals: getCurrentTotals() }); } catch (_) {}
      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(302, signed);
    } catch (err) {
      console.error('Signed download link failed, streaming instead:', err && err.message);
    }
  }

  try {
    const response = await s3Client.send(command);
    
    const isInline = req.query.inline === '1' || req.query.preview === '1';
    let downloadFilename = req.query.name ? String(req.query.name) : file.originalName;

    if (isInline) {
      res.setHeader('Content-Type', resolveInlineMimeType(downloadFilename || file.originalName, file.mimetype));
      res.setHeader('Content-Disposition', safeDisposition('inline', downloadFilename));
    } else {
      res.setHeader('Content-Type', file.mimetype || 'application/octet-stream');
      res.setHeader('Content-Disposition', safeDisposition('attachment', downloadFilename));
    }

    if (file.size) {
      res.setHeader('Content-Length', file.size);
    }
    
    response.Body.pipe(res);
    
    if (!isInline) {
      transfer.downloadCount++;
      await storage.transfers.set(transfer.id, transfer);
      analytics.totalDownloads++;
      scheduleAnalyticsSave();
      storage.dailyMetrics.recordDownload(getTodayDateStr(), { currentTotals: getCurrentTotals() });
    }
  } catch (err) {
    console.error('S3 Download Error:', err);
    return res.status(500).json({ error: 'Download failed.' });
  }
});

// --- Check custom short code availability in real-time ---
app.get('/api/transfer/check-code/:code', async (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  if (!code || code.length < 4) {
    return res.status(400).json({ available: false, error: 'Custom code must be at least 4 characters long.' });
  }
  if (code.length > 20) {
    return res.status(400).json({ available: false, error: 'Custom code cannot exceed 20 characters.' });
  }
  if (!/^[A-Z0-9]+$/.test(code)) {
    return res.status(400).json({ available: false, error: 'Custom code must contain only letters and numbers (alphanumeric).' });
  }
  try {
    const existing = await storage.transfers.findByActiveCode(code);
    if (existing) {
      return res.json({ available: false, error: `Transfer code "${code}" is already in use.` });
    }
    return res.json({ available: true, code });
  } catch (err) {
    console.error('Error checking code availability:', err);
    return res.status(500).json({ available: false, error: 'Unable to check code availability right now.' });
  }
});

// --- Look up a transfer by short code ---
app.get('/api/transfer/code/:code', async (req, res) => {
  const shortCode = (req.params.code || '').trim().toUpperCase();
  if (!shortCode) {
    return res.status(400).json({ error: 'Transfer code is required.' });
  }

  // 1. Check for active or pending transfer
  const activeTransfer = await storage.transfers.findByActiveCode(shortCode);
  if (activeTransfer) {
    if (activeTransfer.status === 'PENDING') {
      return res.status(409).json({ error: 'Transfer upload in progress. Please wait.' });
    }
    return res.json({ id: activeTransfer.id });
  }

  // 2. Check if this code belonged to an expired transfer
  const allTransfers = await storage.transfers.getAll();
  const matched = (allTransfers || []).slice().reverse().find(t => t.shortCode === shortCode);
  if (matched && (Date.now() > matched.expiresAt || matched.status === 'EXPIRED')) {
    return res.status(410).json({ error: 'Transfer has expired.' });
  }

  res.status(404).json({ error: 'Transfer not found.' });
});

// --- Secret Admin Stats Route ---
app.get('/stats', async (req, res) => {
  const adminKey = process.env.ADMIN_KEY || 'admin';
  
  if (req.query.key !== adminKey) {
    return res.status(403).send('Forbidden: Invalid admin key.');
  }

  const allTransfers = await storage.transfers.getAll();
  const activeTransfers = allTransfers.filter(t => Date.now() < t.expiresAt && t.status !== 'EXPIRED');

  const baseUnique = BASELINE_COUNTERS.uniqueUsers || 123;
  const baseTransfers = BASELINE_COUNTERS.totalTransfers || 133;
  const baseFiles = BASELINE_COUNTERS.totalFiles || 216;
  const baseDownloads = BASELINE_COUNTERS.totalDownloads || 151;

  const mergedUnique = analytics.uniqueDevices.size + baseUnique;
  const mergedTransfers = analytics.totalTransfersCreated + baseTransfers;
  const mergedFiles = analytics.totalFilesUploaded + baseFiles;
  const mergedDownloads = analytics.totalDownloads + baseDownloads;

  res.json({
    activeTransfersInServer: activeTransfers.length,
    totalUniqueVisitors: mergedUnique,
    totalTransfersCreated: mergedTransfers,
    totalFilesUploaded: mergedFiles,
    totalDownloads: mergedDownloads,
    baselineCounters: BASELINE_COUNTERS,
    serverUptimeMinutes: Math.round(process.uptime() / 60)
  });
});

// --- Cancel/delete a transfer (from desktop UI) ---
app.get('/api/transfer/:id', optionalAuth, (req, res, next) => {
  if (req.method === 'DELETE') return next();
  // ... this is handled by the earlier route anyway, let's keep it safe.
  next();
});

app.delete('/api/transfer/:id', optionalAuth, async (req, res) => {
  const transfer = await storage.transfers.get(req.params.id);

  if (!transfer) {
    return res.status(404).json({ error: 'Transfer not found.' });
  }

  // Security check: If it's saved for later, only the owner can delete it
  if (transfer.isSavedForLater && (!req.user || transfer.userId !== req.user.userId)) {
    return res.status(403).json({ error: 'Unauthorized to delete this transfer.' });
  }

  transfer.expiresAt = Date.now() - 1000;
  transfer.status = 'EXPIRED';
  transfer.version = (transfer.version || 0) + 1;
  await storage.transfers.set(transfer.id, transfer);
  broadcastTransferUpdate(transfer, 'expired');

  res.json({ success: true, message: 'Transfer cancelled and files will be deleted shortly.' });
});

// --- Extend transfer expiry ---
app.post('/api/transfer/:id/extend', async (req, res) => {
  const transfer = await storage.transfers.get(req.params.id);

  if (!transfer) {
    return res.status(404).json({ error: 'Transfer not found.' });
  }
  
  if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
    return res.status(410).json({ error: 'Transfer already expired.' });
  }

  if (transfer.isSavedForLater) {
    return res.status(400).json({ error: 'Saved for later transfers cannot be extended.' });
  }

  const ADD_MS = 15 * 60 * 1000;
  transfer.expiresAt += ADD_MS;

  // Max cap (e.g. 2 hours from now) to prevent infinite extensions
  const MAX_EXPIRY = Date.now() + (2 * 60 * 60 * 1000);
  if (transfer.expiresAt > MAX_EXPIRY) {
    transfer.expiresAt = MAX_EXPIRY;
  }

  transfer.version = (transfer.version || 0) + 1;
  await storage.transfers.set(transfer.id, transfer); // Update storage
  broadcastTransferUpdate(transfer, 'extended');

  res.json({ success: true, expiresAt: transfer.expiresAt });
});

// --- Append Files to Active Transfer: Initiate (S3 Direct or Local Fallback) ---
app.post('/api/transfer/:id/append/initiate', optionalAuth, async (req, res) => {
  try {
    const transfer = await resolveTransferByParam(req.params.id);
    if (!transfer) {
      return res.status(404).json({ error: 'Transfer not found.' });
    }

    if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
      return res.status(410).json({ error: 'Transfer has already expired.' });
    }

    if (req.body && req.body.pin && !req.headers['x-transfer-pin']) {
      req.headers['x-transfer-pin'] = String(req.body.pin);
    }
    if (!verifyPin(req, res, transfer)) return;

    const rawFiles = Array.isArray(req.body.files) ? req.body.files : [];
    if (rawFiles.length === 0) {
      return res.status(400).json({ error: 'No files provided to append.' });
    }

    const currentFilesCount = (transfer.files || []).length;
    if (currentFilesCount + rawFiles.length > CONFIG.MAX_FILES_PER_TRANSFER) {
      return res.status(400).json({
        error: `Cannot append ${rawFiles.length} file(s). Maximum is ${CONFIG.MAX_FILES_PER_TRANSFER} files per transfer (${currentFilesCount} already in transfer).`
      });
    }

    let appendTotalSize = 0;
    for (const f of rawFiles) {
      if (!f || typeof f.name !== 'string') {
        return res.status(400).json({ error: 'Invalid file payload.' });
      }
      const ext = path.extname(f.name).toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext)) {
        return res.status(400).json({ error: `File type "${ext}" is not allowed for security reasons.` });
      }
      const size = Number(f.size) || 0;
      if (size > CONFIG.MAX_FILE_SIZE) {
        return res.status(413).json({
          error: `File "${f.name}" is too large. Maximum size is ${Math.round(CONFIG.MAX_FILE_SIZE / (1024 * 1024))}MB per file.`
        });
      }
      appendTotalSize += size;
    }

    const currentTotalSize = Number(transfer.totalSize) || 0;
    if (currentTotalSize + appendTotalSize > CONFIG.MAX_TOTAL_SIZE) {
      return res.status(413).json({
        error: `Total transfer size exceeds the ${Math.round(CONFIG.MAX_TOTAL_SIZE / (1024 * 1024))}MB limit.`
      });
    }

    const batchId = uuidv4();
    const pendingFiles = [];
    const presignedFiles = [];
    const useLocalUpload = Boolean(transfer.isOffline || !S3_BUCKET_NAME);

    for (const f of rawFiles) {
      const fileId = uuidv4();
      const sanitized = sanitizeFilename(f.name);
      const storageName = `${fileId}__${sanitized}`;
      const s3Key = `${transfer.id}/${storageName}`;
      const contentType = f.type || 'application/octet-stream';

      let uploadUrl;
      if (useLocalUpload) {
        uploadUrl = `/api/upload/local/${transfer.id}/${storageName}`;
      } else {
        try {
          const putCommand = new PutObjectCommand({
            Bucket: S3_BUCKET_NAME,
            Key: s3Key,
            ContentType: contentType,
          });
          uploadUrl = await getSignedUrl(s3Client, putCommand, { expiresIn: 900 });
        } catch (s3Err) {
          console.warn('[Append Initiate S3 Warning] Falling back to local upload route:', s3Err.message);
          uploadUrl = `/api/upload/local/${transfer.id}/${storageName}`;
        }
      }

      pendingFiles.push({
        id: fileId,
        batchId,
        originalName: sanitized,
        customName: sanitized,
        storageName,
        size: Number(f.size) || 0,
        mimetype: contentType,
        mimeType: contentType,
        category: getFileCategory(sanitized)
      });

      presignedFiles.push({
        id: fileId,
        name: sanitized,
        storageName,
        uploadUrl,
        type: contentType,
        size: Number(f.size) || 0
      });
    }

    // Keep only recent pending batches (drop stale leftover entries beyond 20 files)
    transfer.pendingAppends = (Array.isArray(transfer.pendingAppends) ? transfer.pendingAppends : []).slice(-20);
    transfer.pendingAppends.push(...pendingFiles);
    await storage.transfers.set(transfer.id, transfer);

    res.json({
      success: true,
      transferId: transfer.id,
      batchId,
      files: presignedFiles
    });
  } catch (err) {
    console.error('[Append Initiate] Error:', err);
    res.status(500).json({ error: 'Failed to initiate file append.' });
  }
});

// --- Append Files to Active Transfer: Complete (S3 Direct or Local) ---
app.post('/api/transfer/:id/append/complete', optionalAuth, async (req, res) => {
  try {
    const transfer = await resolveTransferByParam(req.params.id);
    if (!transfer) {
      return res.status(404).json({ error: 'Transfer not found.' });
    }

    if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
      return res.status(410).json({ error: 'Transfer has already expired.' });
    }

    if (req.body && req.body.pin && !req.headers['x-transfer-pin']) {
      req.headers['x-transfer-pin'] = String(req.body.pin);
    }
    if (!verifyPin(req, res, transfer)) return;

    const allPending = Array.isArray(transfer.pendingAppends) ? transfer.pendingAppends : [];
    const requestedFileIds = Array.isArray(req.body && req.body.fileIds) ? new Set(req.body.fileIds) : null;
    const requestedBatchId = (req.body && typeof req.body.batchId === 'string') ? req.body.batchId : null;

    let pendingList = allPending;
    let remainingPending = [];
    if (requestedFileIds && requestedFileIds.size > 0) {
      pendingList = allPending.filter(f => requestedFileIds.has(f.id));
      remainingPending = allPending.filter(f => !requestedFileIds.has(f.id));
    } else if (requestedBatchId) {
      pendingList = allPending.filter(f => !f.batchId || f.batchId === requestedBatchId);
      remainingPending = allPending.filter(f => f.batchId && f.batchId !== requestedBatchId);
    }

    if (pendingList.length === 0) {
      return res.status(400).json({ error: 'No pending files to append.' });
    }

    const existingIds = new Set((transfer.files || []).map(f => f.id));
    const verifiedAppendedFiles = [];
    for (const f of pendingList) {
      if (existingIds.has(f.id)) continue;
      const localPath = path.join(CONFIG.UPLOAD_DIR, transfer.id, f.storageName);
      if (transfer.isOffline || !S3_BUCKET_NAME || fs.existsSync(localPath)) {
        try {
          if (fs.existsSync(localPath)) {
            f.size = fs.statSync(localPath).size;
          }
        } catch (_) {}
      } else {
        try {
          const head = await s3Client.send(new HeadObjectCommand({
            Bucket: S3_BUCKET_NAME,
            Key: `${transfer.id}/${f.storageName}`
          }));
          if (typeof head.ContentLength === 'number') {
            f.size = head.ContentLength;
          }
        } catch (err) {
          console.warn(`[Append Complete] Head check note for ${f.storageName}:`, err.message);
        }
      }
      verifiedAppendedFiles.push({
        id: f.id,
        originalName: f.originalName,
        customName: f.customName || f.originalName,
        storageName: f.storageName,
        size: Number(f.size) || 0,
        mimetype: f.mimetype || f.mimeType || 'application/octet-stream',
        mimeType: f.mimeType || f.mimetype || 'application/octet-stream',
        category: f.category || getFileCategory(f.originalName || '')
      });
    }

    transfer.files = transfer.files || [];
    transfer.files.push(...verifiedAppendedFiles);
    transfer.pendingAppends = remainingPending;
    transfer.fileCount = transfer.files.length;
    transfer.totalSize = transfer.files.reduce((sum, f) => sum + (f.size || 0), 0);
    transfer.version = (transfer.version || 0) + 1;

    await storage.transfers.set(transfer.id, transfer);

    analytics.totalFilesUploaded += verifiedAppendedFiles.length;
    scheduleAnalyticsSave();
    storage.dailyMetrics.recordTransfer(getTodayDateStr(), { filesCount: verifiedAppendedFiles.length, storageBytes: verifiedAppendedFiles.reduce((s, f) => s + (f.size || 0), 0), currentTotals: getCurrentTotals() });

    broadcastTransferUpdate(transfer, 'files_added', {
      addedCount: verifiedAppendedFiles.length,
      addedFileIds: verifiedAppendedFiles.map(f => f.id)
    });

    res.json({
      success: true,
      transferId: transfer.id,
      shortCode: transfer.shortCode,
      expiresAt: transfer.expiresAt,
      fileCount: transfer.files.length,
      totalSize: transfer.totalSize,
      appendedCount: verifiedAppendedFiles.length,
      version: transfer.version,
      files: transfer.files.map(f => ({
        id: f.id,
        name: f.originalName,
        originalName: f.originalName,
        customName: f.customName || f.originalName,
        size: f.size,
        category: f.category,
        mimeType: f.mimeType || f.mimetype || 'application/octet-stream'
      }))
    });
  } catch (err) {
    console.error('[Append Complete] Error:', err);
    res.status(500).json({ error: 'Failed to complete file append.' });
  }
});

// --- Append Files: Server Relay Fallback ---
app.post('/api/transfer/:id/append',
  optionalAuth,
  (req, res, next) => {
    req.transferId = req.params.id;
    next();
  },
  (req, res) => {
    const uploadHandler = upload.array('files', CONFIG.MAX_FILES_PER_TRANSFER);
    uploadHandler(req, res, async (err) => {
      if (err) {
        return res.status(400).json({ error: err.message });
      }
      try {
        const transfer = await resolveTransferByParam(req.params.id);
        if (!transfer) {
          return res.status(404).json({ error: 'Transfer not found.' });
        }
        if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
          return res.status(410).json({ error: 'Transfer has already expired.' });
        }

        if (req.body && req.body.pin && !req.headers['x-transfer-pin']) {
          req.headers['x-transfer-pin'] = String(req.body.pin);
        }
        if (!verifyPin(req, res, transfer)) {
          // Clean up uploaded files if PIN check fails
          for (const f of (req.files || [])) {
            if (f.key) {
              try { await s3Client.send(new DeleteObjectsCommand({ Bucket: S3_BUCKET_NAME, Delete: { Objects: [{ Key: f.key }] } })); } catch (_) {}
            } else if (f.path) {
              try { fs.unlinkSync(f.path); } catch (_) {}
            }
          }
          return;
        }

        const files = req.files || [];
        if (files.length === 0) {
          return res.status(400).json({ error: 'No files uploaded.' });
        }

        const currentCount = (transfer.files || []).length;
        const incomingBytes = files.reduce((s, f) => s + (Number(f.size) || (f.buffer ? f.buffer.length : 0)), 0);
        const currentTotalSize = Number(transfer.totalSize) || 0;
        const exceedsCount = currentCount + files.length > CONFIG.MAX_FILES_PER_TRANSFER;
        const exceedsSize = currentTotalSize + incomingBytes > CONFIG.MAX_TOTAL_SIZE;
        if (exceedsCount || exceedsSize) {
          for (const f of files) {
            if (f.key) {
              try { await s3Client.send(new DeleteObjectsCommand({ Bucket: S3_BUCKET_NAME, Delete: { Objects: [{ Key: f.key }] } })); } catch (_) {}
            } else if (f.path) {
              try { fs.unlinkSync(f.path); } catch (_) {}
            }
          }
          return res.status(exceedsSize ? 413 : 400).json({
            error: exceedsSize
              ? `Total transfer size exceeds the ${Math.round(CONFIG.MAX_TOTAL_SIZE / (1024 * 1024))}MB limit.`
              : `Cannot exceed ${CONFIG.MAX_FILES_PER_TRANSFER} files per transfer.`
          });
        }

        const addedFiles = await Promise.all(files.map(async (file) => {
          if (file.key) {
            // Handled by multer-s3 (already uploaded to S3)
            const keyParts = file.key.split('/');
            const filename = keyParts[keyParts.length - 1]; // fileId__sanitized
            const parts = filename.split('__');
            const fileId = parts[0];
            const sanitized = parts.slice(1).join('__');

            let size = file.size;
            if (size === undefined || size === 0) {
              try {
                const headData = await s3Client.send(new HeadObjectCommand({
                  Bucket: S3_BUCKET_NAME,
                  Key: file.key
                }));
                size = headData.ContentLength || 0;
              } catch (headErr) {
                console.error(`Failed to fetch file size for ${file.key}:`, headErr);
                size = 0;
              }
            }

            return {
              id: fileId,
              originalName: sanitized,
              customName: sanitized,
              storageName: filename,
              size: size,
              mimetype: file.mimetype,
              mimeType: file.mimetype,
              category: getFileCategory(sanitized)
            };
          } else if (file.path) {
            // Handled by disk storage fallback
            const fileId = uuidv4();
            const sanitized = sanitizeFilename(file.originalname);
            const storageName = `${fileId}__${sanitized}`;
            const s3Key = `${transfer.id}/${storageName}`;
            const fileStream = fs.createReadStream(file.path);

            await s3Client.send(new PutObjectCommand({
              Bucket: S3_BUCKET_NAME,
              Key: s3Key,
              Body: fileStream,
              ContentType: file.mimetype,
            }));

            try { fs.unlinkSync(file.path); } catch (_) {}

            return {
              id: fileId,
              originalName: sanitized,
              customName: sanitized,
              storageName: storageName,
              size: file.size,
              mimetype: file.mimetype,
              mimeType: file.mimetype,
              category: getFileCategory(sanitized)
            };
          } else {
            // Handled by memory buffer fallback
            const fileId = uuidv4();
            const sanitized = sanitizeFilename(file.originalname);
            const storageName = `${fileId}__${sanitized}`;
            const s3Key = `${transfer.id}/${storageName}`;

            await s3Client.send(new PutObjectCommand({
              Bucket: S3_BUCKET_NAME,
              Key: s3Key,
              Body: file.buffer,
              ContentType: file.mimetype,
            }));

            return {
              id: fileId,
              originalName: sanitized,
              customName: sanitized,
              storageName: storageName,
              size: file.size || (file.buffer ? file.buffer.length : 0),
              mimetype: file.mimetype,
              mimeType: file.mimetype,
              category: getFileCategory(sanitized)
            };
          }
        }));

        transfer.files = transfer.files || [];
        transfer.files.push(...addedFiles);
        transfer.fileCount = transfer.files.length;
        transfer.totalSize = transfer.files.reduce((sum, f) => sum + (f.size || 0), 0);
        transfer.version = (transfer.version || 0) + 1;

        await storage.transfers.set(transfer.id, transfer);
        analytics.totalFilesUploaded += addedFiles.length;
        scheduleAnalyticsSave();
        storage.dailyMetrics.recordTransfer(getTodayDateStr(), { filesCount: addedFiles.length, storageBytes: addedFiles.reduce((s, f) => s + (f.size || 0), 0), currentTotals: getCurrentTotals() });

        broadcastTransferUpdate(transfer, 'files_added', {
          addedCount: addedFiles.length,
          addedFileIds: addedFiles.map(f => f.id)
        });

        res.json({
          success: true,
          transferId: transfer.id,
          shortCode: transfer.shortCode,
          expiresAt: transfer.expiresAt,
          fileCount: transfer.files.length,
          totalSize: transfer.totalSize,
          appendedCount: addedFiles.length,
          version: transfer.version,
          files: transfer.files.map(f => ({
            id: f.id,
            name: f.originalName || f.name,
            originalName: f.originalName || f.name,
            customName: f.customName || f.originalName || f.name,
            storageName: f.storageName,
            size: f.size,
            category: f.category,
            mimeType: f.mimeType || f.mimetype || 'application/octet-stream'
          }))
        });
      } catch (relayErr) {
        console.error('[Append Relay] Error:', relayErr);
        res.status(500).json({ error: 'Failed to append files.' });
      }
    });
  }
);

// Helper: fetch file text and binary payload (for PDF and image diagrams) from S3 or local disk
async function fetchFilePayloadFromS3(transferId, storageName, maxBytes = 15 * 1024 * 1024, originalName = '') {
  let rawBuffer = null;
  const localPath = path.join(CONFIG.UPLOAD_DIR, transferId, storageName);

  if (fs.existsSync(localPath)) {
    try {
      const stats = fs.statSync(localPath);
      const readLength = Math.min(stats.size, maxBytes);
      const fd = fs.openSync(localPath, 'r');
      const buf = Buffer.alloc(readLength);
      fs.readSync(fd, buf, 0, readLength, 0);
      fs.closeSync(fd);
      rawBuffer = buf;
    } catch (localReadErr) {
      console.warn(`[Local Payload Read] Failed ${storageName}:`, localReadErr.message);
    }
  }

  if (!rawBuffer) {
    const s3Key = `${transferId}/${storageName}`;
    const command = new GetObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: s3Key,
    });

    const response = await s3Client.send(command);
    const chunks = [];
    let totalBytes = 0;

    for await (const chunk of response.Body) {
      chunks.push(chunk);
      totalBytes += chunk.length;
      if (totalBytes >= maxBytes) break;
    }

    rawBuffer = Buffer.concat(chunks);
  }
  const combinedName = `${originalName || ''} ${storageName || ''}`.toLowerCase();
  const isPdf = combinedName.includes('.pdf') || (rawBuffer.length >= 4 && rawBuffer.slice(0, 4).toString() === '%PDF');
  const isImage = /\.(png|jpe?g|webp|gif|bmp)$/i.test(combinedName);
  const isDocx = combinedName.includes('.docx') || combinedName.includes('.doc') || 
                (rawBuffer.length >= 4 && rawBuffer[0] === 0x50 && rawBuffer[1] === 0x4B && rawBuffer[2] === 0x03 && rawBuffer[3] === 0x04 && !combinedName.includes('.zip'));

  let extractedText = '';

  // 1. PDF Document extraction
  if (isPdf) {
    try {
      const pdfLib = require('pdf-parse');
      if (typeof pdfLib === 'function') {
        const pdfData = await pdfLib(rawBuffer);
        extractedText = pdfData?.text || '';
      } else if (pdfLib.PDFParse) {
        const parser = new pdfLib.PDFParse({ data: rawBuffer });
        try {
          const res = await parser.getText();
          extractedText = res?.text || (typeof res === 'string' ? res : '');
        } finally {
          await parser.destroy();
        }
      }
    } catch (pdfErr) {
      console.warn(`[fetchFilePayloadFromS3] PDF parse warning for ${originalName || storageName}:`, pdfErr.message);
    }

    return {
      text: extractedText.trim(),
      isPdf: true,
      pdfBase64: rawBuffer.length <= 15 * 1024 * 1024 ? rawBuffer.toString('base64') : null,
      mimeType: 'application/pdf'
    };
  }

  // 2. Image files (diagrams, flowcharts, architectures)
  if (isImage) {
    let imgMime = 'image/png';
    if (combinedName.includes('.jpg') || combinedName.includes('.jpeg')) imgMime = 'image/jpeg';
    else if (combinedName.includes('.webp')) imgMime = 'image/webp';

    return {
      text: '',
      isImage: true,
      imageBase64: rawBuffer.length <= 10 * 1024 * 1024 ? rawBuffer.toString('base64') : null,
      mimeType: imgMime
    };
  }

  // 3. Word Document (.docx / .doc) extraction
  if (isDocx) {
    try {
      const mammoth = require('mammoth');
      const docxResult = await mammoth.extractRawText({ buffer: rawBuffer });
      if (docxResult && docxResult.value) {
        extractedText = docxResult.value.trim();
      }
    } catch (docxErr) {
      console.warn(`[fetchFilePayloadFromS3] DOCX parse warning for ${originalName || storageName}:`, docxErr.message);
    }
    return { text: extractedText, isDocx: true };
  }

  // 4. Plain text / code fallback
  extractedText = rawBuffer.toString('utf8').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, ' ');
  return { text: extractedText };
}

// Backward-compatible helper: fetch file text from S3
async function fetchFileTextFromS3(transferId, storageName, maxBytes = 4 * 1024 * 1024, originalName = '') {
  const payload = await fetchFilePayloadFromS3(transferId, storageName, maxBytes, originalName);
  return payload.text || '';
}

// Helper to identify media/non-academic assets
function isMediaAsset(name = '', category = '') {
  if (category === 'image' || category === 'video' || category === 'audio') return true;
  return /\.(png|jpe?g|gif|webp|svg|bmp|ico|mp4|mov|avi|mkv|webm|mp3|wav|ogg|m4a|zip|tar|gz|rar|7z)$/i.test(name);
}

// Helper to identify non-study documents (OMR sheets, hall tickets, fee receipts, blank forms)
function isNonStudyDocument(text = '', filename = '') {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  const lowerName = filename.toLowerCase();

  if (lowerName.includes('omr') || lower.includes('omr sheet') || lower.includes('optical mark')) return true;
  
  // OMR bubble sheet patterns:
  const bubbleMatches = text.match(/\b\d{1,3}\s+[1-4]\s+[1-4]\s+[1-4]\s+[1-4]\b/g) || text.match(/\b\d{1,3}\s*\([1-4]\)\s*\([1-4]\)\s*\([1-4]\)\s*\([1-4]\)/g);
  if (bubbleMatches && bubbleMatches.length >= 8) return true;

  // NMMS / Mental Ability / Scholastic Aptitude exam bubble sheets
  if ((lower.includes('mental ability test') || lower.includes('scholastic aptitude test') || lower.includes('director of government examinations')) &&
      (lower.includes('hall ticket') || lower.includes('name of the student') || lower.includes('part - i') || lower.includes('part - ii'))) {
    return true;
  }

  // Admit cards / Hall tickets without study content
  if ((lowerName.includes('hallticket') || lowerName.includes('admit_card') || lowerName.includes('hall_ticket') || lowerName.includes('admitcard')) &&
      (lower.includes('exam center') || lower.includes('examination center') || lower.includes('roll no') || lower.includes('reporting time'))) {
    return true;
  }

  // Fee receipts / payment challans
  if ((lowerName.includes('receipt') || lowerName.includes('fee') || lowerName.includes('challan') || lowerName.includes('invoice')) &&
      (lower.includes('payment received') || lower.includes('transaction id') || lower.includes('tuition fee') || lower.includes('amount paid'))) {
    return true;
  }

  return false;
}

// --- LabDrop AI: Instant Lab Record / Observation Generator (Zero-Transfer Required) ---
app.post('/api/ai/lab-record', async (req, res) => {
  try {
    const {
      codeContent,
      filename,
      selectedSections = [],
      studentDetails = {},
      transferId,
      fileId,
      engine = 'instant',
      contentSize = 'standard',
      pdfBase64,
      imageBase64,
      docxBase64,
      mimeType
    } = req.body;

    let targetCode = codeContent || '';
    let targetFilename = filename || 'program';
    let targetPdfBase64 = pdfBase64 || null;
    let targetImageBase64 = imageBase64 || null;
    let targetMimeType = mimeType || null;

    // Handle Word Document (.docx / .doc) direct upload via base64
    const isDocxName = /\.(docx|doc)$/i.test(targetFilename);
    if (docxBase64 || (isDocxName && targetCode && targetCode.startsWith('data:'))) {
      try {
        const rawBase64 = docxBase64 || (targetCode.includes(',') ? targetCode.split(',')[1] : targetCode);
        const docxBuf = Buffer.from(rawBase64, 'base64');
        const mammoth = require('mammoth');
        const docxResult = await mammoth.extractRawText({ buffer: docxBuf });
        if (docxResult && docxResult.value && docxResult.value.trim()) {
          targetCode = docxResult.value.trim();
        }
      } catch (docxErr) {
        console.warn('[LabDrop AI Lab Record] DOCX direct parse warning:', docxErr.message);
      }
    }

    // If transferId and fileId provided, resolve from transfer
    if ((!targetCode || !targetCode.trim() || targetCode.startsWith('[Attached')) && transferId && fileId) {
      const transfer = await storage.transfers.get(transferId);
      if (transfer) {
        const fileObj = (transfer.files || []).find(f => f.id === fileId);
        if (fileObj) {
          const payload = await fetchFilePayloadFromS3(transfer.id, fileObj.storageName, 15 * 1024 * 1024, fileObj.originalName);
          targetCode = payload.text || '';
          targetFilename = fileObj.originalName;
          targetPdfBase64 = payload.pdfBase64;
          targetImageBase64 = payload.imageBase64;
          targetMimeType = payload.mimeType;
        }
      }
    }

    if (!targetCode && !targetPdfBase64 && !targetImageBase64) {
      return res.status(400).json({ error: 'Please provide code content or upload a code/diagram file to generate a Lab Record.' });
    }

    // PDFs: add the extracted text so every AI tier (and the offline engine) can read the document
    if (targetPdfBase64 && (!targetCode.trim() || targetCode.startsWith('[Attached'))) {
      const prep = await aiService.preparePdfForAi(targetPdfBase64, targetFilename);
      targetCode = prep.text;
      if (!prep.sendMedia) targetPdfBase64 = null;
    }

    const recordData = await aiService.generateLabRecord({
      codeContent: targetCode,
      filename: targetFilename,
      selectedSections,
      studentDetails,
      engine,
      contentSize,
      pdfBase64: targetPdfBase64,
      imageBase64: targetImageBase64,
      mimeType: targetMimeType
    });

    if (recordData && recordData.markdown) {
      recordData.markdown = aiService.stripAiAds(recordData.markdown);
    }

    return res.json({
      success: true,
      ...recordData
    });
  } catch (err) {
    console.error('[LabDrop AI Lab Record] Error, falling back to synthesizer:', err);
    try {
      const fallback = aiService.synthesizeLabRecord({
        codeContent: req.body?.codeContent || '',
        filename: req.body?.filename || 'program',
        selectedSections: req.body?.selectedSections || [],
        studentDetails: req.body?.studentDetails || {},
        contentSize: req.body?.contentSize || 'standard'
      });
      return res.json({
        success: true,
        ...fallback,
        engineUsed: 'Academic Engine (Instant Fallback)'
      });
    } catch (synthErr) {
      return res.status(500).json({ error: synthErr.message || 'Failed to generate Lab Record.' });
    }
  }
});

// --- LabDrop AI Chat Stream (SSE) ---
// Real-time streaming AI chat endpoint using Server-Sent Events
app.post('/api/ai/chat/stream', async (req, res) => {
  const {
    prompt,
    conversationHistory = [],
    previousOutput = '',
    directFiles = []
  } = req.body;

  if (!prompt || !prompt.trim()) {
    return res.status(400).json({ error: 'Prompt is required.' });
  }

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = (obj) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(obj)}\n\n`);
    }
  };

  try {
    // Build file context (supports directFiles with imageBase64, pdfBase64)
    let filesContext = 'Direct Lab Workspace\n';
    const mediaParts = [];

    if (Array.isArray(directFiles)) {
      for (const df of directFiles) {
        if (!df || !df.name) continue;
        if (df.pdfBase64) {
          const prep = await aiService.preparePdfForAi(df.pdfBase64, df.name);
          if (prep.sendMedia) mediaParts.push({ inlineData: { mimeType: 'application/pdf', data: df.pdfBase64 } });
          filesContext += `\n--- Attached PDF: ${df.name} ---\n${prep.text.slice(0, 30000)}\n`;
        } else if (df.imageBase64) {
          mediaParts.push({ inlineData: { mimeType: df.mimeType || 'image/jpeg', data: df.imageBase64 } });
          filesContext += `\n--- Attached Image: ${df.name} ---\n`;
        } else {
          const content = (df.content || df.codeContent || '').slice(0, 25000);
          filesContext += `\n--- ${df.name} ---\n${content}\n`;
        }
      }
    }

    // Build the same system prompt as chatWithFiles
    const isEmojiRequested = /emoji|emoticon|smileys|use emojis|with emojis|add emojis/i.test(prompt);
    const hasVisualMedia = mediaParts.length > 0;

    const systemInstruction = `You are LabDrop AI, a friendly lab tutor for college students.
You have access to the student's lab files and attachments.

${hasVisualMedia ? aiService.DOCUMENT_RULES + '\n' : ''}
${aiService.PLAIN_STYLE_RULES}
- Answer the question first in 1-3 sentences, then add detail only if it helps. Match the length the student asks for.
- When asked to change code, show the full updated code in one fenced block, then list what changed in a few bullets.

STRICT EMOJI POLICY:
${isEmojiRequested ? 'The student explicitly requested emojis. You may include relevant emojis.' : 'Do NOT use ANY emojis or pictograms in your response under any circumstances.'}

AUTHENTIC REAL UNICODE ARROWS & SYMBOLS (NO LATEX):
NEVER output LaTeX math notation or dollar signs. ALWAYS use clean Unicode symbols: →, ←, ⇒, ≥, ≤, ≠, ±, ×, ÷, •, etc.`;

    let fullPrompt = `=== CONTEXT OF STUDENT'S UPLOADED FILES ===\n${filesContext.slice(0, 30000)}\n`;
    if (previousOutput && previousOutput.trim()) {
      fullPrompt += `\n=== CONTEXT OF GENERATED LAB RECORD ===\n${previousOutput.slice(0, 20000)}\n`;
    }
    if (conversationHistory && conversationHistory.length > 0) {
      fullPrompt += `\n=== PREVIOUS CHAT HISTORY ===\n`;
      conversationHistory.slice(-8).forEach(msg => {
        fullPrompt += `${msg.role === 'user' ? 'Student' : 'AI'}: ${msg.content}\n`;
      });
    }
    fullPrompt += `\n=== STUDENT'S CURRENT QUESTION ===\n"${prompt.trim()}"\n${hasVisualMedia ? '\nNOTE: Multimodal visual document is attached. Inspect carefully.' : ''}\nProvide a complete, accurate response:`;

    const geminiParts = [];
    if (mediaParts.length > 0) mediaParts.forEach(mp => geminiParts.push(mp));
    geminiParts.push({ text: fullPrompt });

    let fullText = '';
    let firstChunkSent = false;

    await aiService.callGeminiStream(
      geminiParts,
      systemInstruction,
      8192,
      (chunkText) => {
        // Strip ads on first substantial chunk only; we'll apply full strip at end
        fullText += chunkText;
        if (!firstChunkSent) {
          send({ type: 'start' });
          firstChunkSent = true;
        }
        send({ type: 'chunk', text: chunkText });
      },
      () => {
        // Stream complete — send cleaned full text for final render
        const cleaned = aiService.stripAiAds(fullText, isEmojiRequested);
        send({ type: 'done', fullText: cleaned });
        res.end();
      },
      async (err) => {
        if (fullText.trim()) {
          // Part of the answer already arrived: keep it rather than showing an error
          send({ type: 'done', fullText: aiService.stripAiAds(fullText, isEmojiRequested) });
          return res.end();
        }
        // Streaming failed (e.g. Gemini quota): use the normal chat path, which has a backup AI and an offline engine
        console.warn('[LabDrop AI Stream] Falling back to non-streaming chat:', err && err.message);
        try {
          const answer = await aiService.chatWithFiles(prompt.trim(), filesContext, conversationHistory, previousOutput, mediaParts);
          send({ type: 'start' });
          send({ type: 'chunk', text: answer });
          send({ type: 'done', fullText: answer });
        } catch (fallbackErr) {
          send({ type: 'error', error: fallbackErr.message || err.message || 'Stream error' });
        }
        res.end();
      }
    );
  } catch (err) {
    console.error('[LabDrop AI Stream] Error:', err);
    send({ type: 'error', error: err.message || 'AI stream failed.' });
    res.end();
  }
});

// --- LabDrop AI Viva Drill Mode ---
// Interactive Q&A drill: AI asks viva questions one at a time, grades student answers
const vivaDrillSessions = new Map(); // sessionId -> { questions, currentQ, history }

app.post('/api/ai/viva-drill', async (req, res) => {
  const { action, sessionId, topic, answer, fileContent, filename } = req.body;

  if (!action) return res.status(400).json({ error: 'Missing action.' });

  try {
    if (action === 'start') {
      // 5 viva questions from the student's real file (code / PDF / image) or typed topic
      const { pdfBase64, imageBase64, mimeType } = req.body;
      let text = typeof fileContent === 'string' ? fileContent : '';
      let sendPdf = pdfBase64 || null;
      if (pdfBase64) {
        const prep = await aiService.preparePdfForAi(pdfBase64, filename || 'document.pdf');
        text = prep.text;
        if (!prep.sendMedia) sendPdf = null;
      }
      let topicText = (topic || '').trim() || (filename || '').replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ') || 'Computer Science Lab';

      let questions = [];
      try {
        questions = await aiService.generateDrillQuestions({ topic, filename, text, pdfBase64: sendPdf, imageBase64, mimeType });
        if (questions.topic) topicText = questions.topic;
      } catch (e) {
        console.warn('[LabDrop AI Viva Drill] Question generation failed:', e.message);
        questions = [
          `What is the aim of ${topicText}?`,
          `Explain the main idea or algorithm used in ${topicText}.`,
          `What is the time complexity of the main operation in ${topicText}?`,
          `Describe the inputs and outputs for ${topicText}.`,
          `What precautions or edge cases matter in ${topicText}?`
        ];
      }

      questions = Array.from(questions).slice(0, 5);
      while (questions.length < 5) questions.push(`Explain a key concept related to ${topicText}.`);
      const context = String(text || '').replace(/^\[Attached [^\]]*\]$/, '').slice(0, 4000);

      const newSessionId = require('crypto').randomUUID();
      vivaDrillSessions.set(newSessionId, {
        questions,
        currentQ: 0,
        history: [],
        topic: topicText,
        context,
        createdAt: Date.now()
      });

      // Auto-clean old sessions (older than 1hr)
      for (const [id, sess] of vivaDrillSessions) {
        if (Date.now() - sess.createdAt > 3600000) vivaDrillSessions.delete(id);
      }

      return res.json({
        success: true,
        sessionId: newSessionId,
        totalQuestions: questions.length,
        currentQ: 1,
        question: questions[0]
      });

    } else if (action === 'answer') {
      if (!sessionId || !vivaDrillSessions.has(sessionId)) {
        return res.status(404).json({ error: 'Session not found. Please start a new drill.' });
      }
      if (!answer || !answer.trim()) {
        return res.status(400).json({ error: 'Answer is required.' });
      }

      const session = vivaDrillSessions.get(sessionId);
      const qIdx = session.currentQ;
      const question = session.questions[qIdx];

      // Grade the answer (with the file's context so marks match the student's own material)
      let score = 7, feedback = 'Good attempt! Keep practicing.', modelAnswer = '';
      try {
        const g = await aiService.gradeDrillAnswer({ question, answer: answer.trim(), context: session.context || session.topic || '' });
        score = Math.max(1, Math.min(10, parseInt(g.score) || 7));
        feedback = g.feedback || 'Good effort!';
        modelAnswer = g.modelAnswer || '';
      } catch (e) {
        console.warn('[LabDrop AI Viva Drill] Grading failed:', e.message);
        feedback = 'Could not grade this one right now. Compare your answer with your notes and continue.';
      }

      session.history.push({ question, answer: answer.trim(), score, feedback });
      session.currentQ += 1;

      const isLast = session.currentQ >= session.questions.length;
      const nextQuestion = isLast ? null : session.questions[session.currentQ];

      if (isLast) {
        const totalScore = session.history.reduce((s, h) => s + h.score, 0);
        const avgScore = Math.round(totalScore / session.history.length);
        vivaDrillSessions.delete(sessionId); // cleanup

        return res.json({
          success: true,
          graded: true,
          score, feedback, modelAnswer,
          isComplete: true,
          totalScore: avgScore,
          history: session.history
        });
      }

      return res.json({
        success: true,
        graded: true,
        score, feedback, modelAnswer,
        isComplete: false,
        currentQ: session.currentQ + 1,
        totalQuestions: session.questions.length,
        nextQuestion
      });

    } else {
      return res.status(400).json({ error: `Unknown drill action: ${action}` });
    }
  } catch (err) {
    console.error('[LabDrop AI Viva Drill]', err);
    return res.status(500).json({ error: err.message || 'Drill processing failed.' });
  }
});

// --- LabDrop AI Assistant (Exam Prep, Viva, Flowchart, and Follow-up Chat) ---
app.post('/api/ai/analyze', async (req, res) => {
  const {
    transferId,
    action,
    fileId,
    fileIds,
    directFiles = [],
    examType = 'viva',
    difficulty = 'medium',
    lengthType = 'medium',
    customLines = 15,
    force = false,
    prompt,
    conversationHistory = [],
    previousOutput = ''
  } = req.body;

  if (!action) {
    return res.status(400).json({ error: 'Missing action.' });
  }

  let transfer = null;
  if (transferId) {
    transfer = await storage.transfers.get(transferId);
    if (!transfer) {
      return res.status(404).json({ error: 'Transfer not found or has expired.' });
    }

    if (Date.now() > transfer.expiresAt || transfer.status === 'EXPIRED') {
      return res.status(410).json({ error: 'This transfer has expired.' });
    }

    if (!verifyPin(req, res, transfer)) return;
  } else if (action !== 'chat' && (!directFiles || directFiles.length === 0)) {
    return res.status(400).json({ error: 'Missing transferId or direct files for AI analysis.' });
  }

  try {
    if (action === 'viva' || action === 'exam_prep') {
      const filesData = [];

      // 1. Resolve files from transfer
      const targetIds = Array.isArray(fileIds) && fileIds.length > 0 
        ? fileIds 
        : (fileId ? [fileId] : []);

      let transferFilesToAnalyze = [];
      if (targetIds.length > 0) {
        transferFilesToAnalyze = (transfer.files || []).filter(f => targetIds.includes(f.id));
      } else if (!directFiles || directFiles.length === 0) {
        // Fallback: Pick all files or first file
        transferFilesToAnalyze = (transfer.files || []).slice(0, 5);
      }

      for (const tf of transferFilesToAnalyze) {
        try {
          const payload = await fetchFilePayloadFromS3(transfer.id, tf.storageName, 15 * 1024 * 1024, tf.originalName);
          const isImg = payload.isImage;
          const isPdf = payload.isPdf;

          filesData.push({
            name: tf.originalName,
            isMedia: isImg && examType !== 'summarize',
            size: tf.size,
            content: payload.text || '',
            isPdf: !!isPdf,
            pdfBase64: payload.pdfBase64,
            isImage: !!isImg,
            imageBase64: payload.imageBase64,
            mimeType: payload.mimeType
          });
        } catch (err) {
          console.warn(`[LabDrop AI] Failed to read ${tf.originalName}:`, err.message);
        }
      }

      // 2. Resolve direct files (uploaded client-side)
      if (Array.isArray(directFiles)) {
        for (const df of directFiles) {
          if (df && df.name) {
            const isPdf = df.isPdf || df.name.toLowerCase().endsWith('.pdf');
            const isImg = df.isImage || /\.(png|jpe?g|webp)$/i.test(df.name);
            const isDocx = df.isDocx || /\.(docx|doc)$/i.test(df.name);
            const pdfBase64 = df.pdfBase64 || (isPdf && df.base64 ? df.base64 : null);
            const imageBase64 = df.imageBase64 || (isImg && df.base64 ? df.base64 : null);
            const docxBase64 = df.docxBase64 || (isDocx && df.base64 ? df.base64 : null);

            let safeContent = '';
            let sendPdf = pdfBase64;
            if (isPdf && pdfBase64) {
              const prep = await aiService.preparePdfForAi(pdfBase64, df.name);
              safeContent = prep.text;
              if (!prep.sendMedia) sendPdf = null;
            } else if (isDocx && docxBase64) {
              try {
                const mammoth = require('mammoth');
                const buf = Buffer.from(docxBase64, 'base64');
                const docxRes = await mammoth.extractRawText({ buffer: buf });
                if (docxRes && docxRes.value) {
                  safeContent = docxRes.value.trim();
                }
              } catch (docxErr) {
                console.warn('[LabDrop AI] Failed to extract direct DOCX text:', docxErr.message);
              }
            } else if (!isPdf && !isImg) {
              const rawContent = (df.content || df.codeContent || '').slice(0, 35 * 1024);
              safeContent = typeof rawContent === 'string' 
                ? rawContent.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, ' ') 
                : '';
            }

            filesData.push({
              name: df.name,
              isMedia: isImg && examType !== 'summarize',
              size: df.size || safeContent.length,
              content: safeContent,
              isPdf: !!isPdf,
              pdfBase64: sendPdf,
              isImage: !!isImg,
              imageBase64,
              mimeType: df.mimeType || (isPdf ? 'application/pdf' : 'image/png')
            });
          }
        }
      }

      if (filesData.length === 0) {
        return res.status(400).json({ error: 'No readable files selected for preparation.' });
      }

      // 3. Non-study / Media guardrails:
      const isMediaOnly = filesData.every(f => f.isMedia);
      const isNonStudyOnly = filesData.every(f => f.isMedia || isNonStudyDocument(f.content, f.name));

      // If viva/exam prep requested on non-study or media files without force
      if (examType !== 'summarize' && (isMediaOnly || isNonStudyOnly) && !force) {
        const names = filesData.map(f => f.name).join(', ');
        const reason = isMediaOnly
          ? 'images, logos, or media assets'
          : 'non-study documents (such as an OMR answer sheet, hall ticket, fee receipt, or blank form)';
        return res.json({
          needsForce: true,
          isMediaOnly,
          isNonStudyOnly,
          warning: `Selected file(s) [${names}] appear to be ${reason} that do not contain academic study material or questions.`
        });
      }

      // 4. Generate Exam/Viva prep or Summary
      const result = await aiService.generateExamPrep({
        filesData,
        examType,
        difficulty,
        lengthType,
        customLines,
        isForceful: !!force,
        isMediaOnly
      });

      return res.json({
        success: true,
        type: 'exam_prep',
        examType,
        difficulty,
        lengthType,
        result: aiService.stripAiAds(result),
        filenames: filesData.map(f => f.name)
      });

    } else if (action === 'flowchart') {
      let targetFile = null;
      if (fileId) {
        targetFile = (transfer.files || []).find(f => f.id === fileId);
      } else if (Array.isArray(fileIds) && fileIds.length > 0) {
        targetFile = (transfer.files || []).find(f => f.id === fileIds[0]);
      } else {
        targetFile = (transfer.files || []).find(f => f.category === 'code' || f.category === 'text') || (transfer.files || [])[0];
      }

      if (!targetFile) {
        return res.status(400).json({ error: 'No file selected for flowchart generation.' });
      }

      const fileContent = await fetchFileTextFromS3(transfer.id, targetFile.storageName, 4 * 1024 * 1024, targetFile.originalName);
      if (!fileContent || fileContent.trim().length === 0) {
        return res.status(400).json({ error: 'The selected file is empty or cannot be converted to flowchart.' });
      }

      const flowchartOutput = await aiService.generateFlowchart(fileContent, targetFile.originalName);
      return res.json({ success: true, type: 'flowchart', filename: targetFile.originalName, result: flowchartOutput });

    } else if (action === 'chat') {
      if (!prompt || !prompt.trim()) {
        return res.status(400).json({ error: 'Prompt is required for AI chat.' });
      }

      let filesContext = `Workspace: "${transfer ? (transfer.transferName || 'Lab Files') : 'Direct Lab Workspace'}"\n`;
      const targetIds = Array.isArray(fileIds) && fileIds.length > 0 
        ? fileIds 
        : (fileId ? [fileId] : []);

      let filesToRead = [];
      if (transfer) {
        if (targetIds.length > 0) {
          filesToRead = (transfer.files || []).filter(f => targetIds.includes(f.id));
        } else {
          filesToRead = (transfer.files || []).slice(0, 5);
        }
      }

      const mediaParts = [];

      for (const f of filesToRead) {
        try {
          const payload = await fetchFilePayloadFromS3(transfer.id, f.storageName, 15 * 1024 * 1024, f.originalName);
          if (payload.pdfBase64) {
            mediaParts.push({ inlineData: { mimeType: 'application/pdf', data: payload.pdfBase64 } });
            filesContext += `\n--- Attached Multimodal PDF: ${f.originalName} ---\n${(payload.text || '').slice(0, 15000)}\n`;
          } else if (payload.imageBase64) {
            mediaParts.push({ inlineData: { mimeType: payload.mimeType || 'image/png', data: payload.imageBase64 } });
            filesContext += `\n--- Attached Multimodal Image/Diagram: ${f.originalName} ---\n`;
          } else if (!isMediaAsset(f.originalName, f.category)) {
            filesContext += `\n--- Content of ${f.originalName} ---\n${(payload.text || '').slice(0, 30000)}\n`;
          } else {
            filesContext += `\n--- Media Asset: ${f.originalName} (${(f.size / 1024).toFixed(1)} KB) ---\n`;
          }
        } catch (e) {
          // ignore error
        }
      }

      // Add direct files if provided
      if (Array.isArray(directFiles)) {
        for (const df of directFiles) {
          if (df && df.name) {
            const isDocx = df.isDocx || /\.(docx|doc)$/i.test(df.name);
            const docxBase64 = df.docxBase64 || (isDocx && df.base64 ? df.base64 : null);
            let content = df.content || df.codeContent || '';

            if (isDocx && docxBase64 && (!content || content.startsWith('[Attached Word Document'))) {
              try {
                const mammoth = require('mammoth');
                const buf = Buffer.from(docxBase64, 'base64');
                const docxRes = await mammoth.extractRawText({ buffer: buf });
                if (docxRes && docxRes.value) {
                  content = docxRes.value.trim();
                }
              } catch (e) {
                console.warn('[analyze chat] Failed to extract docx:', e.message);
              }
            }

            if (df.pdfBase64) {
              const prep = await aiService.preparePdfForAi(df.pdfBase64, df.name);
              if (prep.sendMedia) mediaParts.push({ inlineData: { mimeType: 'application/pdf', data: df.pdfBase64 } });
              filesContext += `\n--- Attached PDF: ${df.name} ---\n${prep.text.slice(0, 30000)}\n`;
            } else if (df.imageBase64) {
              mediaParts.push({ inlineData: { mimeType: df.mimeType || 'image/png', data: df.imageBase64 } });
              filesContext += `\n--- Attached Multimodal Image/Diagram: ${df.name} ---\n`;
            } else {
              filesContext += `\n--- User Uploaded: ${df.name} ---\n${(content || '').slice(0, 25000)}\n`;
            }
          }
        }
      }

      const answer = await aiService.chatWithFiles(prompt.trim(), filesContext, conversationHistory, previousOutput, mediaParts);
      return res.json({ success: true, type: 'chat', result: aiService.stripAiAds(answer) });
    } else {
      return res.status(400).json({ error: `Unsupported AI action: ${action}` });
    }
  } catch (err) {
    console.error('[LabDrop AI] Error:', err);
    return res.status(500).json({ error: err.message || 'AI processing failed.' });
  }
});

// --- Serve transfer page (mobile) ---
// --- Direct transfer access via short code (e.g. /code=1111, /c/1111, /code=LAB1) ---
app.get(['/code=:code', '/c/:code'], async (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  if (!code) {
    return res.redirect('/?error=invalid_code');
  }

  const activeTransfer = await storage.transfers.findByActiveCode(code);
  if (activeTransfer) {
    if (activeTransfer.status === 'PENDING') {
      return res.redirect(`/?code=${encodeURIComponent(code)}&status=pending`);
    }
    return res.redirect(`/t/${activeTransfer.id}`);
  }

  const allTransfers = await storage.transfers.getAll();
  const matched = (allTransfers || []).slice().reverse().find(t => t.shortCode === code);
  if (matched && (Date.now() > matched.expiresAt || matched.status === 'EXPIRED')) {
    return res.redirect(`/?error=expired&code=${encodeURIComponent(code)}`);
  }

  return res.redirect(`/?error=not_found&code=${encodeURIComponent(code)}`);
});

app.get('/t/:id', (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(__dirname, 'public', 'transfer.html'));
});

app.get('/my-classes', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'my-classes.html'));
});

app.get('/space/:code', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'community.html'));
});

const hubModule = createHubModule({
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
  isSessionUsableSync: (decoded) => linkService.isSessionUsableSync(decoded),
  checkSlidingIpLimit,
  hashPin,
  checkPin,
  needsRehash,
  getFileCategory,
  sanitizeFilename,
  BLOCKED_EXTENSIONS,
  CONFIG
});
hubModule.registerRoutes(app);

// --- Scan to log in & pair devices (phone links) ---
linkService.registerRoutes(app);

// --- Server info endpoint ---
app.get('/api/info', (req, res) => {
  res.json({
    maxFileSize: CONFIG.MAX_FILE_SIZE,
    maxFiles: CONFIG.MAX_FILES_PER_TRANSFER,
    expiryMinutes: CONFIG.TRANSFER_EXPIRY_MINUTES,
    serverIP: getLocalIPv4(),
    port: CONFIG.PORT,
  });
});

// ============================================================
// Transfer cleanup
// ============================================================

async function deleteTransferS3ObjectsPermanently(transferId) {
  try {
    let keyMarker = undefined;
    let versionIdMarker = undefined;
    do {
      const listRes = await s3Client.send(new ListObjectVersionsCommand({
        Bucket: S3_BUCKET_NAME,
        Prefix: `${transferId}/`,
        KeyMarker: keyMarker,
        VersionIdMarker: versionIdMarker,
        MaxKeys: 1000
      }));

      const objectsToDelete = [];
      if (listRes.Versions) {
        for (const v of listRes.Versions) {
          objectsToDelete.push({ Key: v.Key, VersionId: v.VersionId });
        }
      }
      if (listRes.DeleteMarkers) {
        for (const dm of listRes.DeleteMarkers) {
          objectsToDelete.push({ Key: dm.Key, VersionId: dm.VersionId });
        }
      }

      if (objectsToDelete.length > 0) {
        await s3Client.send(new DeleteObjectsCommand({
          Bucket: S3_BUCKET_NAME,
          Delete: { Objects: objectsToDelete }
        }));
      }

      if (listRes.IsTruncated) {
        keyMarker = listRes.NextKeyMarker;
        versionIdMarker = listRes.NextVersionIdMarker;
      } else {
        break;
      }
    } while (keyMarker);

    return true;
  } catch (err) {
    console.error(`[Cleanup] Failed to permanently delete S3 files for transfer ${transferId}:`, err);
    return false; // Retry later
  }
}

async function processExpiredTransfer(transfer) {
  if (transfer.status !== 'EXPIRED') {
    transfer.status = 'EXPIRED';
    await storage.transfers.set(transfer.id, transfer);
  }

  const success = await deleteTransferS3ObjectsPermanently(transfer.id);
  if (!success) {
    return false; // Retry on next interval
  }

  await storage.transfers.delete(transfer.id);
  return true;
}

async function cleanupExpiredTransfers() {
  try {
    const now = Date.now();
    let cleaned = 0;
    
    const transfers = await storage.transfers.getAll();
    for (const transfer of transfers) {
      if (now > transfer.expiresAt || transfer.status === 'EXPIRED') {
        const success = await processExpiredTransfer(transfer);
        if (success) cleaned++;
      }
    }

    if (cleaned > 0) {
      console.log(`[Cleanup] Processed and removed ${cleaned} expired transfer(s).`);
    }
    await hubModule.cleanupExpiredHubData();
  } catch (err) {
    console.error('[Cleanup] Error during expired transfers cleanup:', err.message || err);
  }
}

// Periodic cleanup of orphaned S3 files (e.g. aborted multipart uploads or broken sessions older than 2 hours)
async function cleanupOrphanedS3Files() {
  try {
    const allTransfers = await storage.transfers.getAll();
    const activeTransferIds = new Set(allTransfers.map(t => t.id));
    const twoHoursAgo = Date.now() - (2 * 60 * 60 * 1000);

    let keyMarker = undefined;
    let versionIdMarker = undefined;
    const orphansToDelete = [];

    do {
      const listRes = await s3Client.send(new ListObjectVersionsCommand({
        Bucket: S3_BUCKET_NAME,
        KeyMarker: keyMarker,
        VersionIdMarker: versionIdMarker,
        MaxKeys: 1000
      }));

      const checkItem = async (item) => {
        if (await hubModule.isProtectedHubS3Key(item.Key)) return;
        const transferId = item.Key.split('/')[0];
        if (transferId === 'hub_blobs') return;
        const lastMod = item.LastModified ? new Date(item.LastModified).getTime() : 0;
        if (!activeTransferIds.has(transferId) && lastMod < twoHoursAgo) {
          orphansToDelete.push({ Key: item.Key, VersionId: item.VersionId });
        }
      };

      if (listRes.Versions) {
        for (const v of listRes.Versions) await checkItem(v);
      }
      if (listRes.DeleteMarkers) {
        for (const dm of listRes.DeleteMarkers) await checkItem(dm);
      }

      if (listRes.IsTruncated) {
        keyMarker = listRes.NextKeyMarker;
        versionIdMarker = listRes.NextVersionIdMarker;
      } else {
        break;
      }
    } while (keyMarker);

    if (orphansToDelete.length > 0) {
      console.log(`[Cleanup] Found ${orphansToDelete.length} orphaned S3 entries older than 2 hours. Purging...`);
      for (let i = 0; i < orphansToDelete.length; i += 400) {
        await s3Client.send(new DeleteObjectsCommand({
          Bucket: S3_BUCKET_NAME,
          Delete: { Objects: orphansToDelete.slice(i, i + 400) }
        }));
      }
      console.log(`[Cleanup] Orphaned S3 entries successfully purged.`);
    }
  } catch (err) {
    console.error('[Cleanup] Error during orphaned S3 cleanup:', err);
  }
}

// Run cleanup on startup, then every minute
cleanupExpiredTransfers();
setInterval(cleanupExpiredTransfers, CONFIG.CLEANUP_INTERVAL_MS);

// Run orphaned cleaner every 6 hours, and once 5 minutes after startup
setTimeout(cleanupOrphanedS3Files, 5 * 60 * 1000);
setInterval(cleanupOrphanedS3Files, 6 * 60 * 60 * 1000);

// ============================================================
// Error handling middleware
// ============================================================


  // 404 Handler
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || !req.accepts('html')) {
      res.status(404).json({ error: 'Endpoint not found.' });
    } else {
      res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
    }
  });

  app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    if (!res.headersSent) {
      if (req.path.startsWith('/api/') || !req.accepts('html')) {
        res.status(500).json({ error: err.message || 'An unexpected error occurred.' });
      } else {
        res.status(500).sendFile(path.join(__dirname, 'public', '500.html'));
      }
    }
  });

// ============================================================
// Start server
// ============================================================

app.listen(CONFIG.PORT, '0.0.0.0', async () => {
  const localIP = getLocalIPv4();
  let publicUrl = null;

  console.log('');
  console.log('  ╔═══════════════════════════════════════════════╗');
  console.log('  ║                                               ║');
  console.log('  ║                 LabDrop  v1.0                 ║');
  console.log('  ║                                               ║');
  console.log('  ║   Temporary Lab File Transfer System          ║');
  console.log('  ║                                               ║');
  console.log('  ╠═══════════════════════════════════════════════╣');
  console.log('  ║                                               ║');
  console.log(`  ║   Local:   http://localhost:${CONFIG.PORT}             ║`);
  console.log(`  ║   Network: http://${localIP}:${CONFIG.PORT}        ║`);
  
  // Attempt to start localtunnel if not running on Render
  if (!process.env.RENDER) {
    try {
      const localtunnel = require('localtunnel');
      const tunnelPromise = localtunnel({ port: CONFIG.PORT });
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Tunnel timeout')), 8000));
      const tunnel = await Promise.race([tunnelPromise, timeoutPromise]);
      publicUrl = tunnel.url;
      process.env.PUBLIC_URL = publicUrl;
      
      // Quick pad helper
      const padStr = `  ║   Public:  ${publicUrl}`;
      console.log(padStr + ' '.repeat(Math.max(0, 50 - padStr.length)) + '║');
      
      tunnel.on('close', () => {
        console.log('  [Info] Public tunnel closed.');
        process.env.PUBLIC_URL = '';
      });

      tunnel.on('error', (err) => {
        console.log('  [Error] Tunnel encountered an error:', err.message);
        // Do not crash the server
      });
    } catch (err) {
      console.log('  ║   Public:  [Unavailable - Tunnel failed]      ║');
    }
  } else {
    console.log('  ║   Mode:    Production (Render)               ║');
    process.env.PUBLIC_URL = 'https://labdrop.online';
    console.log(`  ║   Public:  ${process.env.PUBLIC_URL}`.padEnd(49, ' ') + '║');
  }

  console.log('  ║                                               ║');
  console.log(`  ║   Max file size:  ${Math.round(CONFIG.MAX_FILE_SIZE / (1024 * 1024))}MB                        ║`);
  console.log(`  ║   Max files:      ${CONFIG.MAX_FILES_PER_TRANSFER}                          ║`);
  console.log(`  ║   Expiry:         ${CONFIG.TRANSFER_EXPIRY_MINUTES} minutes                   ║`);
  console.log('  ║                                               ║');
  console.log('  ╚═══════════════════════════════════════════════╝');
  console.log('');
  console.log('  Open the Local URL on this PC to start transferring files.');
  console.log('  Make sure your phone is on the same Wi-Fi/LAN network.');
  if (publicUrl) {
    console.log('  To use the WhatsApp "Share to LabDrop" feature, install the web app');
    console.log('  by visiting the Public URL on your phone.');
  }
  console.log('');
});
