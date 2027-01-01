const mongoose = require('mongoose');

const isDbConnected = () => mongoose.connection && mongoose.connection.readyState === 1;

let activeConnectPromise = null;
let reconnectTimer = null;

function scheduleMongoReconnect() {
  if (!process.env.MONGODB_URI || reconnectTimer || isDbConnected()) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectMongo().catch(() => {});
  }, 5000);
  if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref();
}

function connectMongo() {
  if (!process.env.MONGODB_URI) return Promise.resolve(false);
  if (isDbConnected()) return Promise.resolve(true);
  if (activeConnectPromise) return activeConnectPromise;

  activeConnectPromise = mongoose
    .connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 12000,
      connectTimeoutMS: 12000,
      socketTimeoutMS: 30000
    })
    .then(() => {
      console.log('[MongoDB] Connected successfully');
      return true;
    })
    .catch((err) => {
      console.error('[MongoDB] Connection error:', err.message);
      scheduleMongoReconnect();
      return false;
    })
    .finally(() => {
      activeConnectPromise = null;
    });

  return activeConnectPromise;
}

mongoose.connection.on('disconnected', () => {
  scheduleMongoReconnect();
});

async function ensureDbConnected(waitMs = 6000) {
  if (isDbConnected()) return true;
  if (!process.env.MONGODB_URI) return false;
  const connectPromise = connectMongo();
  if (!waitMs || waitMs <= 0) return connectPromise;
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(isDbConnected()), waitMs);
    if (typeof timer.unref === 'function') timer.unref();
  });
  const ok = await Promise.race([connectPromise, timeoutPromise]);
  if (timer) clearTimeout(timer);
  return Boolean(ok || isDbConnected());
}

// Kick off initial connection immediately on startup
connectMongo();

const userSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  createdAt: { type: Number, default: Date.now }
});

const passwordResetOtpSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, index: true },
  otpHash: { type: String, required: true },
  expiresAt: { type: Number, required: true },
  attempts: { type: Number, default: 0 },
  lastSentAt: { type: Number, default: 0 },
  resetTokenHash: { type: String, default: null },
  resetTokenExpiresAt: { type: Number, default: 0 }
});

const fileSchema = new mongoose.Schema({
  id: String,
  originalName: String,
  customName: String,
  storageName: String,
  size: Number,
  mimetype: String,
  mimeType: String,
  category: String
});

const transferSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  shortCode: { type: String, required: true, index: true },
  transferName: String,
  pinHash: String,
  failedPinAttempts: { type: Number, default: 0 },
  files: [fileSchema],
  pendingAppends: { type: [fileSchema], default: [] },
  links: { type: [String], default: [] },
  folderStructure: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdAt: { type: Number, default: Date.now },
  expiresAt: { type: Number, required: true },
  totalSize: { type: Number, default: 0 },
  downloadCount: { type: Number, default: 0 },
  isSavedForLater: { type: Boolean, default: false },
  isOffline: { type: Boolean, default: false },
  proximity: { type: mongoose.Schema.Types.Mixed, default: null },
  userId: String,
  userEmail: String,
  status: { type: String, default: 'ACTIVE' },
  version: { type: Number, default: 0 }
});

const analyticsSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, default: 'global' },
  totalTransfersCreated: { type: Number, default: 0 },
  totalFilesUploaded: { type: Number, default: 0 },
  totalDownloads: { type: Number, default: 0 },
  uniqueDevices: { type: [String], default: [] },
  resetMigration: { type: String, default: '' }
});

const User = mongoose.model('User', userSchema);
const PasswordResetOtp = mongoose.model('PasswordResetOtp', passwordResetOtpSchema);
const Transfer = mongoose.model('Transfer', transferSchema);
const Analytics = mongoose.model('Analytics', analyticsSchema);

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 }
});
const Counter = mongoose.model('Counter', counterSchema);

const dailyMetricSchema = new mongoose.Schema({
  date: { type: String, required: true, unique: true }, // 'YYYY-MM-DD'
  timestamp: { type: Number, required: true }, // Midnight timestamp
  transfers: { type: Number, default: 0 },
  cumulativeTransfers: { type: Number, default: 0 },
  files: { type: Number, default: 0 },
  cumulativeFiles: { type: Number, default: 0 },
  downloads: { type: Number, default: 0 },
  cumulativeDownloads: { type: Number, default: 0 },
  visitors: { type: Number, default: 0 },
  cumulativeVisitors: { type: Number, default: 0 },
  visitorDevices: { type: [String], default: [] },
  activeTransfers: { type: Number, default: 0 },
  storageBytes: { type: Number, default: 0 },
  hourly: {
    type: mongoose.Schema.Types.Mixed,
    default: () => {
      const h = {};
      for (let i = 0; i < 24; i++) {
        h[i] = { transfers: 0, files: 0, downloads: 0, visitors: 0, storageBytes: 0 };
      }
      return h;
    }
  }
});
const DailyMetric = mongoose.model('DailyMetric', dailyMetricSchema);

const feedbackMessageSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  kind: { type: String, enum: ['feedback', 'contact'], required: true },
  rating: { type: String, default: '' },
  tags: { type: [String], default: [] },
  name: { type: String, default: '' },
  email: { type: String, default: '' },
  subject: { type: String, default: '' },
  message: { type: String, default: '' },
  source: { type: String, default: 'web' },
  createdAt: { type: Number, default: Date.now }
});
const FeedbackMessage = mongoose.model('FeedbackMessage', feedbackMessageSchema);

const hubBlobSchema = new mongoose.Schema({
  sha256: { type: String, required: true, unique: true, index: true },
  size: { type: Number, default: 0 },
  mimeType: { type: String, default: 'application/octet-stream' },
  storageBackend: { type: String, enum: ['s3', 'local'], default: 'local' },
  storageKey: { type: String, required: true },
  refCount: { type: Number, default: 1 },
  createdAt: { type: Number, default: Date.now }
});

const labSpaceSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  spaceCode: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  description: { type: String, default: '' },
  visibility: { type: String, enum: ['class_pin', 'public', 'unlisted'], default: 'class_pin' },
  pinHash: { type: String, default: null },
  creatorKey: { type: String, default: '' },
  creatorEmail: { type: String, default: '' },
  allowMemberUploads: { type: Boolean, default: true },
  allowAnonymousDrops: { type: Boolean, default: true },
  createdAt: { type: Number, default: Date.now },
  lastActivityAt: { type: Number, default: Date.now },
  expiresAt: { type: Number, required: true }
});

const labRequestSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  spaceCode: { type: String, default: 'PUBLIC', index: true },
  subject: { type: String, default: 'Other', index: true },
  experimentLabel: { type: String, default: '' },
  title: { type: String, required: true },
  notes: { type: String, default: '' },
  requesterKey: { type: String, default: '' },
  waitingCount: { type: Number, default: 1 },
  waitingKeys: { type: [String], default: [] },
  watcherKeys: { type: [String], default: [] },
  claim: {
    active: { type: Boolean, default: false },
    claimedByKey: { type: String, default: '' },
    claimLabel: { type: String, default: '' },
    claimedAt: { type: Number, default: 0 },
    claimExpiresAt: { type: Number, default: 0 }
  },
  fulfilledPackId: { type: String, default: '' },
  reopenedFromBroken: { type: Boolean, default: false },
  status: { type: String, enum: ['OPEN', 'CLAIMED', 'FULFILLED'], default: 'OPEN' },
  createdAt: { type: Number, default: Date.now },
  expiresAt: { type: Number, required: true }
});

const hubFileSchema = new mongoose.Schema({
  id: String,
  originalName: String,
  sha256: String,
  storageKey: String,
  storageBackend: { type: String, default: 'local' },
  size: Number,
  mimetype: String,
  category: String,
  healthStatus: { type: String, enum: ['ok', 'syntax_warning', 'syntax_error', 'corrupted'], default: 'ok' },
  healthReason: { type: String, default: '' },
  textSnippet: { type: String, default: '' },
  pairedOutputFileId: { type: String, default: '' }
});

const hubPackSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  spaceCode: { type: String, default: 'PUBLIC', index: true },
  requestId: { type: String, default: '' },
  subject: { type: String, default: 'Other', index: true },
  experimentLabel: { type: String, default: '' },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  externalLink: { type: String, default: '' },
  authorKey: { type: String, default: '' },
  isAnonymous: { type: Boolean, default: true },
  displayAuthor: { type: String, default: 'Anonymous Batchmate' },
  files: [hubFileSchema],
  totalSize: { type: Number, default: 0 },
  verifiesOk: { type: Number, default: 0 },
  flagsBroken: { type: Number, default: 0 },
  score: { type: Number, default: 0, index: true },
  downloads: { type: Number, default: 0 },
  quarantineReason: { type: String, default: '' },
  status: { type: String, enum: ['ACTIVE', 'QUARANTINED', 'EXPIRED'], default: 'ACTIVE', index: true },
  createdAt: { type: Number, default: Date.now },
  lastActivityAt: { type: Number, default: Date.now },
  maxExpiresAt: { type: Number, required: true },
  expiresAt: { type: Number, required: true }
});

const hubVoteSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  packId: { type: String, required: true, index: true },
  voterKey: { type: String, required: true, index: true },
  vote: { type: String, enum: ['worked', 'broken'], required: true },
  reason: { type: String, default: '' },
  createdAt: { type: Number, default: Date.now }
});

const spaceMembershipSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  userEmail: { type: String, default: '' },
  spaceCode: { type: String, required: true, index: true },
  role: { type: String, enum: ['creator', 'member'], default: 'member' },
  joinedAt: { type: Number, default: Date.now },
  lastVisitedAt: { type: Number, default: Date.now }
});
spaceMembershipSchema.index({ userId: 1, spaceCode: 1 }, { unique: true });

const HubBlob = mongoose.model('HubBlob', hubBlobSchema);
const LabSpace = mongoose.model('LabSpace', labSpaceSchema);
const LabRequest = mongoose.model('LabRequest', labRequestSchema);
const HubPack = mongoose.model('HubPack', hubPackSchema);
const HubVote = mongoose.model('HubVote', hubVoteSchema);
const SpaceMembership = mongoose.model('SpaceMembership', spaceMembershipSchema);

const hubNotificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  recipientKey: { type: String, required: true, index: true },
  requestId: { type: String, default: '', index: true },
  packId: { type: String, default: '' },
  kind: { type: String, default: 'request_fulfilled' },
  spaceCode: { type: String, default: 'PUBLIC' },
  subject: { type: String, default: '' },
  experimentLabel: { type: String, default: '' },
  requestTitle: { type: String, default: '' },
  packTitle: { type: String, default: '' },
  title: { type: String, required: true },
  message: { type: String, required: true },
  url: { type: String, default: '/community.html' },
  read: { type: Boolean, default: false, index: true },
  createdAt: { type: Number, default: Date.now, index: true },
  expiresAt: { type: Number, required: true }
});
hubNotificationSchema.index({ recipientKey: 1, read: 1, createdAt: -1 });

const pushSubscriptionSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  recipientKey: { type: String, required: true, index: true },
  endpoint: { type: String, required: true },
  subscription: { type: mongoose.Schema.Types.Mixed, required: true },
  userAgent: { type: String, default: '' },
  createdAt: { type: Number, default: Date.now },
  updatedAt: { type: Number, default: Date.now }
});
pushSubscriptionSchema.index({ recipientKey: 1, endpoint: 1 }, { unique: true });

const devicePushTokenSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  recipientKey: { type: String, required: true, index: true },
  token: { type: String, required: true, index: true },
  platform: { type: String, enum: ['android', 'ios'], default: 'android' },
  appVersion: { type: String, default: '' },
  deviceKey: { type: String, default: '' },
  createdAt: { type: Number, default: Date.now },
  updatedAt: { type: Number, default: Date.now }
});
devicePushTokenSchema.index({ recipientKey: 1, token: 1 }, { unique: true });

// Per-recipient alert preferences: public "new request" alerts and muted class boards.
const notifyPrefSchema = new mongoose.Schema({
  recipientKey: { type: String, required: true, unique: true },
  publicRequests: { type: Boolean, default: true },
  mutedSpaces: { type: [String], default: [] },
  updatedAt: { type: Number, default: Date.now }
});

const HubNotification = mongoose.model('HubNotification', hubNotificationSchema);
const NotifyPref = mongoose.model('NotifyPref', notifyPrefSchema);
const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);
const DevicePushToken = mongoose.model('DevicePushToken', devicePushTokenSchema);

// Computers logged in by scanning a QR code with a phone. The phone can end them early.
const linkedSessionSchema = new mongoose.Schema({
  sid: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  email: String,
  device: String,
  createdAt: { type: Number, default: Date.now },
  expiresAt: { type: Number, required: true },
  revokedAt: { type: Number, default: 0 },
  expireAt: { type: Date, expires: 0 } // MongoDB removes the record once the session is long over
});
const LinkedSession = mongoose.model('LinkedSession', linkedSessionSchema);

// In-memory transfer, counter, and OTP cache for offline/transient fallbacks
const memoryTransfers = new Map();
const memoryCounters = {};
const memoryPasswordResets = new Map();
const memoryFeedbackMessages = [];
const memoryHubBlobs = new Map();
const memoryLabSpaces = new Map();
const memoryLabRequests = new Map();
const memoryHubPacks = new Map();
const memoryHubVotes = new Map(); // `${packId}:${voterKey}` -> doc
const memorySpaceMemberships = new Map(); // `${userId}:${spaceCode}` -> doc
const memoryHubNotifications = new Map(); // id -> doc
const memoryPushSubscriptions = new Map(); // `${recipientKey}:${endpoint}` -> doc
const memoryDevicePushTokens = new Map(); // `${recipientKey}:${token}` -> doc
const memoryNotifyPrefs = new Map(); // recipientKey -> { recipientKey, publicRequests, mutedSpaces }
const memoryLinkedSessions = new Map(); // sid -> linked computer session

module.exports = {
  isDbConnected,
  ensureDbConnected,
  users: {
    findOne: async (query) => {
      const ready = await ensureDbConnected(6000);
      if (!ready) {
        const err = new Error('Database temporarily unavailable.');
        err.code = 'ERR_DB_UNAVAILABLE';
        throw err;
      }
      return await User.findOne(query).lean();
    },
    find: async (query) => {
      if (!(await ensureDbConnected(3000))) return [];
      try {
        return await User.find(query || {}).lean();
      } catch (_) { return []; }
    },
    insert: async (user) => {
      const ready = await ensureDbConnected(6000);
      if (!ready) {
        const err = new Error('Database temporarily unavailable.');
        err.code = 'ERR_DB_UNAVAILABLE';
        throw err;
      }
      const newUser = new User(user);
      await newUser.save();
      return newUser.toObject();
    },
    updatePassword: async (email, passwordHash) => {
      if (!email || !passwordHash) return false;
      const ready = await ensureDbConnected(6000);
      if (!ready) {
        const err = new Error('Database temporarily unavailable.');
        err.code = 'ERR_DB_UNAVAILABLE';
        throw err;
      }
      const result = await User.updateOne({ email }, { $set: { passwordHash } });
      return Boolean(result && result.matchedCount > 0);
    },
    deleteById: async (id) => {
      if (!id) return false;
      const ready = await ensureDbConnected(6000);
      if (!ready) {
        const err = new Error('Database temporarily unavailable.');
        err.code = 'ERR_DB_UNAVAILABLE';
        throw err;
      }
      const result = await User.deleteOne({ id });
      return Boolean(result && result.deletedCount > 0);
    }
  },
  passwordResets: {
    get: async (email) => {
      if (!email) return null;
      if (isDbConnected()) {
        try {
          const doc = await PasswordResetOtp.findOne({ email }).lean();
          if (doc) {
            memoryPasswordResets.set(email, doc);
          } else {
            memoryPasswordResets.delete(email);
          }
          return doc || null;
        } catch (_) {}
      }
      return memoryPasswordResets.get(email) || null;
    },
    upsert: async (email, data) => {
      if (!email) return;
      const record = { ...data, email };
      memoryPasswordResets.set(email, record);
      if (isDbConnected()) {
        try {
          await PasswordResetOtp.findOneAndUpdate(
            { email },
            record,
            { upsert: true, returnDocument: 'after' }
          );
        } catch (err) {
          console.warn(`[Storage] MongoDB password reset upsert failed for ${email}:`, err.message);
        }
      }
    },
    delete: async (email) => {
      if (!email) return;
      memoryPasswordResets.delete(email);
      if (isDbConnected()) {
        try {
          await PasswordResetOtp.deleteOne({ email });
        } catch (_) {}
      }
    }
  },
  transfers: {
    get: async (id) => {
      if (!id) return null;
      if (memoryTransfers.has(id)) {
        return memoryTransfers.get(id);
      }
      try {
        if (mongoose.connection.readyState === 1) {
          const doc = await Transfer.findOne({ id }).lean();
          if (doc) {
            memoryTransfers.set(id, doc);
            return doc;
          }
        }
      } catch (_) {}
      return null;
    },
    set: async (id, transferData) => {
      if (!id) return;
      memoryTransfers.set(id, transferData);
      try {
        if (mongoose.connection.readyState === 1) {
          await Transfer.findOneAndUpdate({ id }, transferData, { upsert: true, returnDocument: 'after' });
        }
      } catch (err) {
        console.warn(`[Storage] MongoDB set failed for ${id} (in-memory offline cache active):`, err.message);
      }
    },
    delete: async (id) => {
      if (!id) return;
      memoryTransfers.delete(id);
      try {
        if (mongoose.connection.readyState === 1) {
          await Transfer.deleteOne({ id });
        }
      } catch (_) {}
    },
    getAll: async () => {
      const allMap = new Map(memoryTransfers);
      try {
        if (mongoose.connection.readyState === 1) {
          const docs = await Transfer.find().lean();
          docs.forEach(d => allMap.set(d.id, d));
        }
      } catch (_) {}
      return Array.from(allMap.values());
    },
    find: async (query) => {
      try {
        if (mongoose.connection.readyState === 1) {
          return await Transfer.find(query).lean();
        }
      } catch (_) {}
      return Array.from(memoryTransfers.values());
    },
    findByActiveCode: async (code) => {
      if (!code) return null;
      const upper = String(code).trim().toUpperCase();
      const now = Date.now();

      // Check in-memory transfers first (instant)
      for (const t of memoryTransfers.values()) {
        if (t.shortCode === upper && t.status !== 'EXPIRED' && t.expiresAt > now) {
          return t;
        }
      }

      try {
        if (mongoose.connection.readyState === 1) {
          const doc = await Transfer.findOne({
            shortCode: upper,
            status: { $ne: 'EXPIRED' },
            expiresAt: { $gt: now }
          }).lean();
          if (doc) {
            memoryTransfers.set(doc.id, doc);
            return doc;
          }
        }
      } catch (_) {}
      return null;
    },
    saveAll: async () => { /* No-op for MongoDB */ },
    getNextSequence: async (timeBlockId) => {
      try {
        if (mongoose.connection.readyState === 1) {
          const counter = await Counter.findByIdAndUpdate(
            timeBlockId,
            { $inc: { seq: 1 } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );
          if (counter && typeof counter.seq === 'number') {
            return counter.seq;
          }
        }
      } catch (_) {}
      memoryCounters[timeBlockId] = (memoryCounters[timeBlockId] || 0) + 1;
      return memoryCounters[timeBlockId];
    }
  },
  analytics: {
    get: async () => {
      if (!isDbConnected()) return { id: 'global', totalTransfersCreated: 0, totalFilesUploaded: 0, totalDownloads: 0, uniqueDevices: [] };
      try {
        let stats = await Analytics.findOne({ id: 'global' }).lean();
        if (!stats) {
          const newStats = new Analytics({ id: 'global' });
          await newStats.save();
          return newStats.toObject();
        }
        return stats;
      } catch (_) {
        return { id: 'global', totalTransfersCreated: 0, totalFilesUploaded: 0, totalDownloads: 0, uniqueDevices: [] };
      }
    },
    set: async (statsData) => {
      if (!isDbConnected()) return;
      try {
        await Analytics.findOneAndUpdate({ id: 'global' }, statsData, { upsert: true });
      } catch (_) {}
    }
  },
  dailyMetrics: {
    getToday: async (dateStr, initialCumulative = {}) => {
      if (!isDbConnected()) return null;
      try {
        let doc = await DailyMetric.findOne({ date: dateStr }).lean();
        if (!doc) {
          const now = new Date();
          const startOfDay = new Date(now).setHours(0, 0, 0, 0);
          const newDoc = new DailyMetric({
            date: dateStr,
            timestamp: startOfDay,
            transfers: 0,
            cumulativeTransfers: initialCumulative.transfers || 0,
            files: 0,
            cumulativeFiles: initialCumulative.files || 0,
            downloads: 0,
            cumulativeDownloads: initialCumulative.downloads || 0,
            visitors: 0,
            cumulativeVisitors: initialCumulative.visitors || 0,
            activeTransfers: initialCumulative.activeTransfers || 0,
            storageBytes: 0,
            visitorDevices: []
          });
          await newDoc.save();
          return newDoc.toObject();
        }
        return doc;
      } catch (_) {
        return null;
      }
    },
    recordVisit: async (dateStr, deviceId, currentTotals) => {
      if (!isDbConnected()) return;
      try {
        let doc = await DailyMetric.findOne({ date: dateStr });
        if (!doc) {
          const now = new Date();
          const startOfDay = new Date(now).setHours(0, 0, 0, 0);
          doc = new DailyMetric({
            date: dateStr,
            timestamp: startOfDay,
            transfers: 0,
            cumulativeTransfers: currentTotals.transfers || 0,
            files: 0,
            cumulativeFiles: currentTotals.files || 0,
            downloads: 0,
            cumulativeDownloads: currentTotals.downloads || 0,
            visitors: 0,
            cumulativeVisitors: currentTotals.visitors || 0,
            activeTransfers: currentTotals.activeTransfers || 0,
            storageBytes: 0,
            visitorDevices: []
          });
        }
        const hour = new Date().getHours();
        if (!doc.visitorDevices.includes(deviceId)) {
          doc.visitorDevices.push(deviceId);
          doc.visitors = doc.visitorDevices.length;
          doc.cumulativeVisitors = currentTotals.visitors || doc.cumulativeVisitors;
          if (!doc.hourly) doc.hourly = {};
          if (!doc.hourly[hour]) doc.hourly[hour] = { transfers: 0, files: 0, downloads: 0, visitors: 0, storageBytes: 0 };
          doc.hourly[hour].visitors = (doc.hourly[hour].visitors || 0) + 1;
          doc.markModified('hourly');
          doc.markModified('visitorDevices');
          await doc.save();
        }
      } catch (e) {
        console.error('[dailyMetrics.recordVisit Error]:', e.message);
      }
    },
    recordTransfer: async (dateStr, { filesCount = 0, storageBytes = 0, currentTotals, activeCount = 0 }) => {
      if (!isDbConnected()) return;
      try {
        let doc = await DailyMetric.findOne({ date: dateStr });
        if (!doc) {
          const now = new Date();
          const startOfDay = new Date(now).setHours(0, 0, 0, 0);
          doc = new DailyMetric({
            date: dateStr,
            timestamp: startOfDay,
            transfers: 0,
            cumulativeTransfers: currentTotals.transfers || 0,
            files: 0,
            cumulativeFiles: currentTotals.files || 0,
            downloads: 0,
            cumulativeDownloads: currentTotals.downloads || 0,
            visitors: 0,
            cumulativeVisitors: currentTotals.visitors || 0,
            activeTransfers: currentTotals.activeTransfers || 0,
            storageBytes: 0,
            visitorDevices: []
          });
        }
        const hour = new Date().getHours();
        doc.transfers += 1;
        doc.cumulativeTransfers = currentTotals.transfers || doc.cumulativeTransfers;
        doc.files += filesCount;
        doc.cumulativeFiles = currentTotals.files || doc.cumulativeFiles;
        doc.storageBytes += storageBytes;
        doc.activeTransfers = activeCount;
        if (!doc.hourly) doc.hourly = {};
        if (!doc.hourly[hour]) doc.hourly[hour] = { transfers: 0, files: 0, downloads: 0, visitors: 0, storageBytes: 0 };
        doc.hourly[hour].transfers = (doc.hourly[hour].transfers || 0) + 1;
        doc.hourly[hour].files = (doc.hourly[hour].files || 0) + filesCount;
        doc.hourly[hour].storageBytes = (doc.hourly[hour].storageBytes || 0) + storageBytes;
        doc.markModified('hourly');
        await doc.save();
      } catch (e) {
        console.error('[dailyMetrics.recordTransfer Error]:', e.message);
      }
    },
    recordDownload: async (dateStr, { currentTotals }) => {
      if (!isDbConnected()) return;
      try {
        let doc = await DailyMetric.findOne({ date: dateStr });
        if (!doc) {
          const now = new Date();
          const startOfDay = new Date(now).setHours(0, 0, 0, 0);
          doc = new DailyMetric({
            date: dateStr,
            timestamp: startOfDay,
            transfers: 0,
            cumulativeTransfers: currentTotals.transfers || 0,
            files: 0,
            cumulativeFiles: currentTotals.files || 0,
            downloads: 0,
            cumulativeDownloads: currentTotals.downloads || 0,
            visitors: 0,
            cumulativeVisitors: currentTotals.visitors || 0,
            activeTransfers: currentTotals.activeTransfers || 0,
            storageBytes: 0,
            visitorDevices: []
          });
        }
        const hour = new Date().getHours();
        doc.downloads += 1;
        doc.cumulativeDownloads = currentTotals.downloads || doc.cumulativeDownloads;
        if (!doc.hourly) doc.hourly = {};
        if (!doc.hourly[hour]) doc.hourly[hour] = { transfers: 0, files: 0, downloads: 0, visitors: 0, storageBytes: 0 };
        doc.hourly[hour].downloads = (doc.hourly[hour].downloads || 0) + 1;
        doc.markModified('hourly');
        await doc.save();
      } catch (e) {
        console.error('[dailyMetrics.recordDownload Error]:', e.message);
      }
    },
    getAll: async () => {
      if (!isDbConnected()) return [];
      try {
        return await DailyMetric.find().sort({ timestamp: 1 }).lean();
      } catch (_) {
        return [];
      }
    }
  },
  feedbackMessages: {
    insert: async (entry) => {
      memoryFeedbackMessages.push(entry);
      if (memoryFeedbackMessages.length > 200) {
        memoryFeedbackMessages.shift();
      }
      if (isDbConnected()) {
        try {
          const doc = new FeedbackMessage(entry);
          await doc.save();
          return doc.toObject();
        } catch (err) {
          console.warn('[Storage] MongoDB feedback save failed:', err.message);
        }
      }
      return entry;
    }
  },
  hubBlobs: {
    get: async (sha256) => {
      if (!sha256) return null;
      if (memoryHubBlobs.has(sha256)) return memoryHubBlobs.get(sha256);
      if (isDbConnected()) {
        try {
          const doc = await HubBlob.findOne({ sha256 }).lean();
          if (doc) {
            memoryHubBlobs.set(sha256, doc);
            return doc;
          }
        } catch (_) {}
      }
      return null;
    },
    set: async (sha256, data) => {
      if (!sha256) return null;
      const record = { ...data, sha256 };
      memoryHubBlobs.set(sha256, record);
      if (isDbConnected()) {
        try {
          await HubBlob.findOneAndUpdate({ sha256 }, record, { upsert: true, returnDocument: 'after' });
        } catch (err) {
          console.warn('[Storage] HubBlob upsert failed:', err.message);
        }
      }
      return record;
    },
    delete: async (sha256) => {
      if (!sha256) return;
      memoryHubBlobs.delete(sha256);
      if (isDbConnected()) {
        try {
          await HubBlob.deleteOne({ sha256 });
        } catch (_) {}
      }
    },
    getAll: async () => {
      if (isDbConnected()) {
        try {
          const docs = await HubBlob.find().lean();
          docs.forEach(d => memoryHubBlobs.set(d.sha256, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryHubBlobs.values());
    }
  },
  labSpaces: {
    // Batch lookup for a user's classes: cache first, one $in query for the rest.
    getByCodes: async (codes) => {
      const wanted = [...new Set((codes || []).map(c => String(c || '').trim().toUpperCase()).filter(Boolean))];
      const out = new Map();
      const missing = [];
      for (const c of wanted) {
        if (memoryLabSpaces.has(c)) out.set(c, memoryLabSpaces.get(c));
        else missing.push(c);
      }
      if (missing.length && await ensureDbConnected(5000)) {
        try {
          const docs = await LabSpace.find({ spaceCode: { $in: missing } }).lean();
          for (const d of docs) {
            memoryLabSpaces.set(d.spaceCode, d);
            out.set(d.spaceCode, d);
          }
        } catch (_) {}
      }
      return out;
    },
    getByCode: async (code) => {
      const normalized = String(code || '').trim().toUpperCase();
      if (!normalized) return null;
      if (memoryLabSpaces.has(normalized)) return memoryLabSpaces.get(normalized);
      if (await ensureDbConnected(5000)) {
        try {
          const doc = await LabSpace.findOne({ spaceCode: normalized }).lean();
          if (doc) {
            memoryLabSpaces.set(normalized, doc);
            return doc;
          }
        } catch (_) {}
      }
      return null;
    },
    set: async (spaceData) => {
      const normalized = String(spaceData.spaceCode || '').trim().toUpperCase();
      const record = { ...spaceData, spaceCode: normalized };
      memoryLabSpaces.set(normalized, record);
      if (await ensureDbConnected(5000)) {
        try {
          await LabSpace.findOneAndUpdate({ id: record.id }, record, { upsert: true, returnDocument: 'after' });
        } catch (err) {
          console.warn('[Storage] LabSpace upsert failed:', err.message);
        }
      }
      return record;
    },
    getPublic: async () => {
      const now = Date.now();
      if (isDbConnected()) {
        try {
          const docs = await LabSpace.find({ visibility: 'public', expiresAt: { $gt: now } })
            .sort({ lastActivityAt: -1 })
            .limit(40)
            .lean();
          docs.forEach(d => memoryLabSpaces.set(d.spaceCode, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryLabSpaces.values())
        .filter(s => s.visibility === 'public' && s.expiresAt > now)
        .sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0))
        .slice(0, 40);
    },
    listDirectory: async () => {
      const now = Date.now();
      if (await ensureDbConnected(5000)) {
        try {
          const docs = await LabSpace.find({ visibility: { $ne: 'unlisted' }, expiresAt: { $gt: now } })
            .sort({ lastActivityAt: -1, createdAt: -1 })
            .limit(150)
            .lean();
          docs.forEach(d => memoryLabSpaces.set(d.spaceCode, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryLabSpaces.values())
        .filter(s => s.visibility !== 'unlisted' && s.expiresAt > now)
        .sort((a, b) => (b.lastActivityAt || b.createdAt || 0) - (a.lastActivityAt || a.createdAt || 0))
        .slice(0, 150);
    },
    delete: async (code) => {
      const normalized = String(code || '').trim().toUpperCase();
      memoryLabSpaces.delete(normalized);
      if (isDbConnected()) {
        try {
          await LabSpace.deleteOne({ spaceCode: normalized });
        } catch (_) {}
      }
    },
    scrubUser: async (userId, email) => {
      const actorKey = userId ? `u:${userId}` : '';
      const cleanEmail = String(email || '').trim().toLowerCase();
      for (const s of memoryLabSpaces.values()) {
        if ((actorKey && s.creatorKey === actorKey) || (cleanEmail && String(s.creatorEmail || '').toLowerCase() === cleanEmail)) {
          s.creatorKey = '';
          s.creatorEmail = '';
        }
      }
      if (isDbConnected()) {
        const or = [];
        if (actorKey) or.push({ creatorKey: actorKey });
        if (cleanEmail) or.push({ creatorEmail: cleanEmail });
        if (or.length > 0) {
          try {
            await LabSpace.updateMany({ $or: or }, { $set: { creatorKey: '', creatorEmail: '' } });
          } catch (_) {}
        }
      }
    }
  },
  labRequests: {
    get: async (id) => {
      if (!id) return null;
      if (memoryLabRequests.has(id)) return memoryLabRequests.get(id);
      if (isDbConnected()) {
        try {
          const doc = await LabRequest.findOne({ id }).lean();
          if (doc) {
            memoryLabRequests.set(id, doc);
            return doc;
          }
        } catch (_) {}
      }
      return null;
    },
    set: async (reqData) => {
      if (!reqData || !reqData.id) return null;
      memoryLabRequests.set(reqData.id, reqData);
      if (isDbConnected()) {
        try {
          await LabRequest.findOneAndUpdate({ id: reqData.id }, reqData, { upsert: true, returnDocument: 'after' });
        } catch (err) {
          console.warn('[Storage] LabRequest upsert failed:', err.message);
        }
      }
      return reqData;
    },
    claimAtomic: async (id, actorKey, claimData, now = Date.now()) => {
      if (!id) return { ok: false, request: null };
      if (isDbConnected()) {
        try {
          const updated = await LabRequest.findOneAndUpdate(
            {
              id,
              expiresAt: { $gt: now },
              status: { $ne: 'FULFILLED' },
              $or: [
                { 'claim.active': { $ne: true } },
                { 'claim.claimExpiresAt': { $lte: now } },
                { 'claim.claimedByKey': actorKey }
              ]
            },
            { $set: { claim: claimData, status: 'CLAIMED' } },
            { returnDocument: 'after' }
          ).lean();
          if (updated) {
            memoryLabRequests.set(id, updated);
            return { ok: true, request: updated };
          }
          const current = await LabRequest.findOne({ id }).lean();
          if (current) memoryLabRequests.set(id, current);
          return { ok: false, request: current || null };
        } catch (err) {
          console.warn('[Storage] LabRequest claimAtomic fallback:', err.message);
        }
      }
      const existing = memoryLabRequests.get(id) || null;
      if (!existing || existing.expiresAt <= now) return { ok: false, request: null };
      if (existing.status === 'FULFILLED') return { ok: false, request: existing };
      if (existing.claim && existing.claim.active && existing.claim.claimExpiresAt > now && existing.claim.claimedByKey !== actorKey) {
        return { ok: false, request: existing };
      }
      existing.claim = claimData;
      existing.status = 'CLAIMED';
      memoryLabRequests.set(id, existing);
      return { ok: true, request: existing };
    },
    unclaimAtomic: async (id, actorKey) => {
      if (!id) return { ok: false, request: null };
      const clearedClaim = { active: false, claimedByKey: '', claimLabel: '', claimedAt: 0, claimExpiresAt: 0 };
      if (isDbConnected()) {
        try {
          const updated = await LabRequest.findOneAndUpdate(
            {
              id,
              status: 'CLAIMED',
              $or: [
                { 'claim.claimedByKey': actorKey },
                { 'claim.claimExpiresAt': { $lte: Date.now() } },
                { 'claim.active': { $ne: true } }
              ]
            },
            { $set: { claim: clearedClaim, status: 'OPEN' } },
            { returnDocument: 'after' }
          ).lean();
          if (updated) {
            memoryLabRequests.set(id, updated);
            return { ok: true, request: updated };
          }
          const current = await LabRequest.findOne({ id }).lean();
          if (current) memoryLabRequests.set(id, current);
          return { ok: false, request: current || null };
        } catch (err) {
          console.warn('[Storage] LabRequest unclaimAtomic fallback:', err.message);
        }
      }
      const existing = memoryLabRequests.get(id) || null;
      if (!existing) return { ok: false, request: null };
      if (existing.status !== 'CLAIMED') return { ok: false, request: existing };
      const canRelease = !existing.claim || !existing.claim.active || existing.claim.claimExpiresAt <= Date.now() || existing.claim.claimedByKey === actorKey;
      if (!canRelease) return { ok: false, request: existing };
      existing.claim = clearedClaim;
      existing.status = 'OPEN';
      memoryLabRequests.set(id, existing);
      return { ok: true, request: existing };
    },
    fulfillAtomic: async (id, actorKey, packId, now = Date.now()) => {
      if (!id || !packId) return { ok: false, request: null };
      const clearedClaim = { active: false, claimedByKey: '', claimLabel: '', claimedAt: 0, claimExpiresAt: 0 };
      if (isDbConnected()) {
        try {
          const updated = await LabRequest.findOneAndUpdate(
            {
              id,
              expiresAt: { $gt: now },
              status: { $ne: 'FULFILLED' },
              $or: [
                { 'claim.active': { $ne: true } },
                { 'claim.claimExpiresAt': { $lte: now } },
                { 'claim.claimedByKey': actorKey }
              ]
            },
            {
              $set: {
                status: 'FULFILLED',
                fulfilledPackId: packId,
                reopenedFromBroken: false,
                claim: clearedClaim
              }
            },
            { returnDocument: 'after' }
          ).lean();
          if (updated) {
            memoryLabRequests.set(id, updated);
            return { ok: true, request: updated };
          }
          const current = await LabRequest.findOne({ id }).lean();
          if (current) memoryLabRequests.set(id, current);
          return { ok: false, request: current || null };
        } catch (err) {
          console.warn('[Storage] LabRequest fulfillAtomic fallback:', err.message);
        }
      }
      const existing = memoryLabRequests.get(id) || null;
      if (!existing || existing.expiresAt <= now) return { ok: false, request: null };
      if (existing.status === 'FULFILLED') return { ok: false, request: existing };
      if (existing.claim && existing.claim.active && existing.claim.claimExpiresAt > now && existing.claim.claimedByKey && existing.claim.claimedByKey !== actorKey) {
        return { ok: false, request: existing };
      }
      existing.status = 'FULFILLED';
      existing.fulfilledPackId = packId;
      existing.reopenedFromBroken = false;
      existing.claim = clearedClaim;
      memoryLabRequests.set(id, existing);
      return { ok: true, request: existing };
    },
    list: async (spaceCode = 'PUBLIC') => {
      const normalized = String(spaceCode || 'PUBLIC').trim().toUpperCase();
      const now = Date.now();
      if (isDbConnected()) {
        try {
          const docs = await LabRequest.find({ spaceCode: normalized, expiresAt: { $gt: now } })
            .sort({ createdAt: -1 })
            .limit(100)
            .lean();
          docs.forEach(d => memoryLabRequests.set(d.id, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryLabRequests.values())
        .filter(r => r.spaceCode === normalized && r.expiresAt > now)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 100);
    },
    // Live requests in the given classes, only the fields needed for counts.
    summaryForSpaces: async (codes) => {
      const list = (codes || []).filter(Boolean);
      if (!list.length) return [];
      const now = Date.now();
      if (isDbConnected()) {
        try {
          return await LabRequest.find({ spaceCode: { $in: list }, expiresAt: { $gt: now } })
            .select('spaceCode status requesterKey createdAt -_id')
            .lean();
        } catch (_) {}
      }
      const set = new Set(list);
      return Array.from(memoryLabRequests.values())
        .filter(r => set.has(r.spaceCode) && r.expiresAt > now)
        .map(r => ({ spaceCode: r.spaceCode, status: r.status, requesterKey: r.requesterKey, createdAt: r.createdAt }));
    },
    getAll: async () => {
      if (isDbConnected()) {
        try {
          const docs = await LabRequest.find().lean();
          docs.forEach(d => memoryLabRequests.set(d.id, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryLabRequests.values());
    },
    delete: async (id) => {
      memoryLabRequests.delete(id);
      if (isDbConnected()) {
        try {
          await LabRequest.deleteOne({ id });
        } catch (_) {}
      }
    },
    scrubUser: async (userId) => {
      const actorKey = userId ? `u:${userId}` : '';
      if (!actorKey) return;
      for (const r of memoryLabRequests.values()) {
        if (r.requesterKey === actorKey) r.requesterKey = '';
        if (Array.isArray(r.waitingKeys)) r.waitingKeys = r.waitingKeys.filter(k => k !== actorKey);
        if (Array.isArray(r.watcherKeys)) r.watcherKeys = r.watcherKeys.filter(k => k !== actorKey);
      }
      if (isDbConnected()) {
        try {
          await LabRequest.updateMany({ requesterKey: actorKey }, { $set: { requesterKey: '' } });
          await LabRequest.updateMany({ waitingKeys: actorKey }, { $pull: { waitingKeys: actorKey } });
          await LabRequest.updateMany({ watcherKeys: actorKey }, { $pull: { watcherKeys: actorKey } });
        } catch (_) {}
      }
    }
  },
  hubPacks: {
    get: async (id) => {
      if (!id) return null;
      if (memoryHubPacks.has(id)) return memoryHubPacks.get(id);
      if (isDbConnected()) {
        try {
          const doc = await HubPack.findOne({ id }).lean();
          if (doc) {
            memoryHubPacks.set(id, doc);
            return doc;
          }
        } catch (_) {}
      }
      return null;
    },
    set: async (packData) => {
      if (!packData || !packData.id) return null;
      memoryHubPacks.set(packData.id, packData);
      if (isDbConnected()) {
        try {
          await HubPack.findOneAndUpdate({ id: packData.id }, packData, { upsert: true, returnDocument: 'after' });
        } catch (err) {
          console.warn('[Storage] HubPack upsert failed:', err.message);
        }
      }
      return packData;
    },
    delete: async (id) => {
      memoryHubPacks.delete(id);
      if (isDbConnected()) {
        try {
          await HubPack.deleteOne({ id });
        } catch (_) {}
      }
    },
    scrubUser: async (userId) => {
      const actorKey = userId ? `u:${userId}` : '';
      if (!actorKey) return;
      for (const p of memoryHubPacks.values()) {
        if (p.authorKey === actorKey) {
          p.authorKey = '';
          p.isAnonymous = true;
          p.displayAuthor = 'Deleted User';
        }
      }
      if (isDbConnected()) {
        try {
          await HubPack.updateMany(
            { authorKey: actorKey },
            { $set: { authorKey: '', isAnonymous: true, displayAuthor: 'Deleted User' } }
          );
        } catch (_) {}
      }
    },
    list: async (spaceCode = 'PUBLIC') => {
      const normalized = String(spaceCode || 'PUBLIC').trim().toUpperCase();
      const now = Date.now();
      if (isDbConnected()) {
        try {
          const docs = await HubPack.find({ spaceCode: normalized, status: { $ne: 'EXPIRED' }, expiresAt: { $gt: now } })
            .sort({ score: -1, createdAt: -1 })
            .limit(200)
            .lean();
          docs.forEach(d => memoryHubPacks.set(d.id, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryHubPacks.values())
        .filter(p => p.spaceCode === normalized && p.status !== 'EXPIRED' && p.expiresAt > now)
        .sort((a, b) => (b.score - a.score) || (b.createdAt - a.createdAt))
        .slice(0, 200);
    },
    // Active shared labs in the given classes, only the fields needed for counts.
    summaryForSpaces: async (codes) => {
      const list = (codes || []).filter(Boolean);
      if (!list.length) return [];
      const now = Date.now();
      if (isDbConnected()) {
        try {
          return await HubPack.find({ spaceCode: { $in: list }, status: 'ACTIVE', expiresAt: { $gt: now } })
            .select('spaceCode authorKey createdAt -_id')
            .lean();
        } catch (_) {}
      }
      const set = new Set(list);
      return Array.from(memoryHubPacks.values())
        .filter(p => set.has(p.spaceCode) && p.status === 'ACTIVE' && p.expiresAt > now)
        .map(p => ({ spaceCode: p.spaceCode, authorKey: p.authorKey, createdAt: p.createdAt }));
    },
    getAll: async () => {
      if (isDbConnected()) {
        try {
          const docs = await HubPack.find().lean();
          docs.forEach(d => memoryHubPacks.set(d.id, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryHubPacks.values());
    }
  },
  hubVotes: {
    get: async (packId, voterKey) => {
      const composite = `${packId}:${voterKey}`;
      if (memoryHubVotes.has(composite)) return memoryHubVotes.get(composite);
      if (isDbConnected()) {
        try {
          const doc = await HubVote.findOne({ packId, voterKey }).lean();
          if (doc) {
            memoryHubVotes.set(composite, doc);
            return doc;
          }
        } catch (_) {}
      }
      return null;
    },
    set: async (voteData) => {
      const composite = `${voteData.packId}:${voteData.voterKey}`;
      memoryHubVotes.set(composite, voteData);
      if (isDbConnected()) {
        try {
          await HubVote.findOneAndUpdate(
            { packId: voteData.packId, voterKey: voteData.voterKey },
            voteData,
            { upsert: true, returnDocument: 'after' }
          );
        } catch (_) {}
      }
      return voteData;
    },
    delete: async (packId, voterKey) => {
      const composite = `${packId}:${voterKey}`;
      memoryHubVotes.delete(composite);
      if (isDbConnected()) {
        try {
          await HubVote.deleteOne({ packId, voterKey });
        } catch (_) {}
      }
      return true;
    },
    listByPack: async (packId) => {
      if (isDbConnected()) {
        try {
          const docs = await HubVote.find({ packId }).lean();
          docs.forEach(d => memoryHubVotes.set(`${d.packId}:${d.voterKey}`, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryHubVotes.values()).filter(v => v.packId === packId);
    }
  },
  spaceMemberships: {
    get: async (userId, spaceCode) => {
      if (!userId || !spaceCode) return null;
      const code = String(spaceCode).trim().toUpperCase();
      const key = `${userId}:${code}`;
      if (memorySpaceMemberships.has(key)) return memorySpaceMemberships.get(key);
      if (await ensureDbConnected(5000)) {
        try {
          const doc = await SpaceMembership.findOne({ userId, spaceCode: code }).lean();
          if (doc) {
            memorySpaceMemberships.set(key, doc);
            return doc;
          }
        } catch (_) {}
      }
      return null;
    },
    set: async (data) => {
      if (!data || !data.userId || !data.spaceCode) return null;
      const code = String(data.spaceCode).trim().toUpperCase();
      const key = `${data.userId}:${code}`;
      const record = { ...data, spaceCode: code };
      memorySpaceMemberships.set(key, record);
      if (await ensureDbConnected(5000)) {
        try {
          await SpaceMembership.findOneAndUpdate(
            { userId: record.userId, spaceCode: code },
            record,
            { upsert: true, returnDocument: 'after' }
          );
        } catch (err) {
          console.warn('[Storage] SpaceMembership upsert failed:', err.message);
        }
      }
      return record;
    },
    listByUser: async (userId) => {
      if (!userId) return [];
      if (await ensureDbConnected(5000)) {
        try {
          const docs = await SpaceMembership.find({ userId })
            .sort({ lastVisitedAt: -1, joinedAt: -1 })
            .lean();
          docs.forEach(d => memorySpaceMemberships.set(`${d.userId}:${d.spaceCode}`, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memorySpaceMemberships.values())
        .filter(m => m.userId === userId)
        .sort((a, b) => ((b.lastVisitedAt || b.joinedAt || 0) - (a.lastVisitedAt || a.joinedAt || 0)));
    },
    listBySpace: async (spaceCode) => {
      if (!spaceCode) return [];
      const code = String(spaceCode).trim().toUpperCase();
      if (await ensureDbConnected(5000)) {
        try {
          const docs = await SpaceMembership.find({ spaceCode: code }).lean();
          docs.forEach(d => memorySpaceMemberships.set(`${d.userId}:${d.spaceCode}`, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memorySpaceMemberships.values()).filter(m => m.spaceCode === code);
    },
    delete: async (userId, spaceCode) => {
      if (!userId || !spaceCode) return;
      const code = String(spaceCode).trim().toUpperCase();
      memorySpaceMemberships.delete(`${userId}:${code}`);
      if (isDbConnected()) {
        try {
          await SpaceMembership.deleteOne({ userId, spaceCode: code });
        } catch (_) {}
      }
    },
    deleteBySpace: async (spaceCode) => {
      if (!spaceCode) return;
      const code = String(spaceCode).trim().toUpperCase();
      for (const [k, v] of memorySpaceMemberships.entries()) {
        if (v.spaceCode === code) memorySpaceMemberships.delete(k);
      }
      if (isDbConnected()) {
        try {
          await SpaceMembership.deleteMany({ spaceCode: code });
        } catch (_) {}
      }
    },
    deleteByUser: async (userId) => {
      if (!userId) return;
      for (const [k, v] of memorySpaceMemberships.entries()) {
        if (v.userId === userId) memorySpaceMemberships.delete(k);
      }
      if (isDbConnected()) {
        try {
          await SpaceMembership.deleteMany({ userId });
        } catch (_) {}
      }
    }
  },
  // Read-only snapshot of every Lab Hub collection for the admin dashboard (small, projected fields only).
  hubAdmin: {
    snapshot: async () => {
      if (isDbConnected()) {
        try {
          const [spaces, members, packs, requests, notifications, blobs, subs, tokens, prefs] = await Promise.all([
            LabSpace.find({}, { pinHash: 0, description: 0 }).lean(),
            SpaceMembership.find({}).lean(),
            HubPack.find({}, { 'files.textSnippet': 0, description: 0, externalLink: 0 }).lean(),
            LabRequest.find({}, { notes: 0, waitingKeys: 0, watcherKeys: 0 }).lean(),
            HubNotification.find({}, { kind: 1, read: 1, createdAt: 1, spaceCode: 1 }).lean(),
            HubBlob.find({}, { size: 1, refCount: 1 }).lean(),
            PushSubscription.find({}, { endpoint: 1, recipientKey: 1 }).lean(),
            DevicePushToken.find({}, { token: 1, recipientKey: 1 }).lean(),
            NotifyPref.find({}).lean()
          ]);
          return { spaces, members, packs, requests, notifications, blobs, subs, tokens, prefs };
        } catch (err) {
          console.warn('[Storage] Hub admin snapshot failed, using memory:', err.message);
        }
      }
      return {
        spaces: Array.from(memoryLabSpaces.values()),
        members: Array.from(memorySpaceMemberships.values()),
        packs: Array.from(memoryHubPacks.values()),
        requests: Array.from(memoryLabRequests.values()),
        notifications: Array.from(memoryHubNotifications.values()),
        blobs: Array.from(memoryHubBlobs.values()),
        subs: Array.from(memoryPushSubscriptions.values()),
        tokens: Array.from(memoryDevicePushTokens.values()),
        prefs: Array.from(memoryNotifyPrefs.values())
      };
    }
  },

  hubNotifications: {
    add: async (notif) => {
      if (!notif || !notif.id) return null;
      memoryHubNotifications.set(notif.id, notif);
      if (isDbConnected()) {
        try {
          await HubNotification.findOneAndUpdate({ id: notif.id }, notif, { upsert: true, returnDocument: 'after' });
        } catch (err) {
          console.warn('[Storage] HubNotification save failed:', err.message);
        }
      }
      return notif;
    },
    listForKeys: async (keys = [], opts = {}) => {
      const cleanKeys = Array.from(new Set((keys || []).map(k => String(k || '').trim()).filter(Boolean)));
      if (cleanKeys.length === 0) return [];
      const now = Date.now();
      const since = Number(opts.since || 0);
      const unreadOnly = Boolean(opts.unreadOnly);

      if (isDbConnected()) {
        try {
          const query = {
            recipientKey: { $in: cleanKeys },
            expiresAt: { $gt: now }
          };
          if (since > 0) query.createdAt = { $gt: since };
          if (unreadOnly) query.read = { $ne: true };
          const docs = await HubNotification.find(query).sort({ createdAt: -1 }).limit(50).lean();
          docs.forEach(d => memoryHubNotifications.set(d.id, d));
          return docs;
        } catch (_) {}
      }

      return Array.from(memoryHubNotifications.values())
        .filter(n =>
          cleanKeys.includes(n.recipientKey) &&
          n.expiresAt > now &&
          (since <= 0 || n.createdAt > since) &&
          (!unreadOnly || !n.read)
        )
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 50);
    },
    ack: async (keys = [], ids = []) => {
      const cleanKeys = Array.from(new Set((keys || []).map(k => String(k || '').trim()).filter(Boolean)));
      const cleanIds = Array.isArray(ids) ? ids.filter(Boolean) : [];
      if (cleanKeys.length === 0) return 0;

      let updated = 0;
      for (const [id, n] of memoryHubNotifications.entries()) {
        if (cleanKeys.includes(n.recipientKey) && (cleanIds.length === 0 || cleanIds.includes(id))) {
          if (!n.read) {
            n.read = true;
            memoryHubNotifications.set(id, n);
            updated++;
          }
        }
      }

      if (isDbConnected()) {
        try {
          const query = { recipientKey: { $in: cleanKeys } };
          if (cleanIds.length > 0) query.id = { $in: cleanIds };
          const res = await HubNotification.updateMany(query, { $set: { read: true } });
          return Math.max(updated, res.modifiedCount || 0);
        } catch (_) {}
      }
      return updated;
    },
    deleteExpired: async (now = Date.now()) => {
      for (const [id, n] of memoryHubNotifications.entries()) {
        if ((n.expiresAt || 0) <= now) memoryHubNotifications.delete(id);
      }
      if (isDbConnected()) {
        try {
          await HubNotification.deleteMany({ expiresAt: { $lte: now } });
        } catch (_) {}
      }
    },
    deleteByKey: async (recipientKey) => {
      if (!recipientKey) return;
      for (const [id, n] of memoryHubNotifications.entries()) {
        if (n.recipientKey === recipientKey) memoryHubNotifications.delete(id);
      }
      if (isDbConnected()) {
        try {
          await HubNotification.deleteMany({ recipientKey });
        } catch (_) {}
      }
    }
  },
  pushSubscriptions: {
    upsert: async (record) => {
      if (!record || !record.recipientKey || !record.endpoint) return null;
      const key = `${record.recipientKey}:${record.endpoint}`;
      memoryPushSubscriptions.set(key, record);
      if (isDbConnected()) {
        try {
          await PushSubscription.findOneAndUpdate(
            { recipientKey: record.recipientKey, endpoint: record.endpoint },
            record,
            { upsert: true, returnDocument: 'after' }
          );
        } catch (err) {
          console.warn('[Storage] PushSubscription upsert failed:', err.message);
        }
      }
      return record;
    },
    listByKeys: async (keys = []) => {
      const cleanKeys = Array.from(new Set((keys || []).map(k => String(k || '').trim()).filter(Boolean)));
      if (cleanKeys.length === 0) return [];
      if (isDbConnected()) {
        try {
          const docs = await PushSubscription.find({ recipientKey: { $in: cleanKeys } }).lean();
          docs.forEach(d => memoryPushSubscriptions.set(`${d.recipientKey}:${d.endpoint}`, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryPushSubscriptions.values()).filter(s => cleanKeys.includes(s.recipientKey));
    },
    listAll: async () => {
      if (isDbConnected()) {
        try {
          return await PushSubscription.find({}).lean();
        } catch (_) {}
      }
      return Array.from(memoryPushSubscriptions.values());
    },
    deleteByEndpoint: async (endpoint) => {
      if (!endpoint) return;
      for (const [k, s] of memoryPushSubscriptions.entries()) {
        if (s.endpoint === endpoint) memoryPushSubscriptions.delete(k);
      }
      if (isDbConnected()) {
        try {
          await PushSubscription.deleteMany({ endpoint });
        } catch (_) {}
      }
    },
    deleteByKey: async (recipientKey) => {
      if (!recipientKey) return;
      for (const [k, s] of memoryPushSubscriptions.entries()) {
        if (s.recipientKey === recipientKey) memoryPushSubscriptions.delete(k);
      }
      if (isDbConnected()) {
        try {
          await PushSubscription.deleteMany({ recipientKey });
        } catch (_) {}
      }
    }
  },
  devicePushTokens: {
    upsert: async (record) => {
      if (!record || !record.recipientKey || !record.token) return null;
      const key = `${record.recipientKey}:${record.token}`;
      memoryDevicePushTokens.set(key, record);
      if (isDbConnected()) {
        try {
          await DevicePushToken.findOneAndUpdate(
            { recipientKey: record.recipientKey, token: record.token },
            record,
            { upsert: true, returnDocument: 'after' }
          );
        } catch (err) {
          console.warn('[Storage] DevicePushToken upsert failed:', err.message);
        }
      }
      return record;
    },
    listByKeys: async (keys = []) => {
      const cleanKeys = Array.from(new Set((keys || []).map(k => String(k || '').trim()).filter(Boolean)));
      if (cleanKeys.length === 0) return [];
      if (isDbConnected()) {
        try {
          const docs = await DevicePushToken.find({ recipientKey: { $in: cleanKeys } }).lean();
          docs.forEach(d => memoryDevicePushTokens.set(`${d.recipientKey}:${d.token}`, d));
          return docs;
        } catch (_) {}
      }
      return Array.from(memoryDevicePushTokens.values()).filter(t => cleanKeys.includes(t.recipientKey));
    },
    listAll: async () => {
      if (isDbConnected()) {
        try {
          return await DevicePushToken.find({}).lean();
        } catch (_) {}
      }
      return Array.from(memoryDevicePushTokens.values());
    },
    deleteByToken: async (token) => {
      if (!token) return;
      for (const [k, t] of memoryDevicePushTokens.entries()) {
        if (t.token === token) memoryDevicePushTokens.delete(k);
      }
      if (isDbConnected()) {
        try {
          await DevicePushToken.deleteMany({ token });
        } catch (_) {}
      }
    },
    deleteByKey: async (recipientKey) => {
      if (!recipientKey) return;
      for (const [k, t] of memoryDevicePushTokens.entries()) {
        if (t.recipientKey === recipientKey) memoryDevicePushTokens.delete(k);
      }
      if (isDbConnected()) {
        try {
          await DevicePushToken.deleteMany({ recipientKey });
        } catch (_) {}
      }
    }
  },
  notifyPrefs: {
    // Merged view across a requester's keys (account + device). Muted if muted on any key.
    getForKeys: async (keys = []) => {
      const cleanKeys = Array.from(new Set((keys || []).map(k => String(k || '').trim()).filter(Boolean)));
      let docs = [];
      if (cleanKeys.length > 0 && isDbConnected()) {
        try {
          docs = await NotifyPref.find({ recipientKey: { $in: cleanKeys } }).lean();
          docs.forEach(d => memoryNotifyPrefs.set(d.recipientKey, d));
        } catch (_) { docs = []; }
      }
      if (docs.length === 0) docs = cleanKeys.map(k => memoryNotifyPrefs.get(k)).filter(Boolean);
      return {
        publicRequests: !docs.some(d => d.publicRequests === false),
        mutedSpaces: Array.from(new Set(docs.flatMap(d => d.mutedSpaces || [])))
      };
    },
    update: async (keys = [], patch = {}) => {
      const cleanKeys = Array.from(new Set((keys || []).map(k => String(k || '').trim()).filter(Boolean)));
      const now = Date.now();
      for (const recipientKey of cleanKeys) {
        const prev = memoryNotifyPrefs.get(recipientKey) ||
          (isDbConnected() ? await NotifyPref.findOne({ recipientKey }).lean().catch(() => null) : null) ||
          { recipientKey, publicRequests: true, mutedSpaces: [] };
        const muted = new Set(prev.mutedSpaces || []);
        if (patch.spaceCode) {
          const code = String(patch.spaceCode).trim().toUpperCase();
          if (patch.muted) muted.add(code); else muted.delete(code);
        }
        const next = {
          recipientKey,
          publicRequests: typeof patch.publicRequests === 'boolean' ? patch.publicRequests : prev.publicRequests !== false,
          mutedSpaces: Array.from(muted),
          updatedAt: now
        };
        memoryNotifyPrefs.set(recipientKey, next);
        if (isDbConnected()) {
          try {
            await NotifyPref.findOneAndUpdate({ recipientKey }, next, { upsert: true });
          } catch (err) {
            console.warn('[Storage] NotifyPref upsert failed:', err.message);
          }
        }
      }
    },
    // Keys that opted out of public request alerts, and keys that muted a given class.
    listOptOutKeys: async (spaceCode = '') => {
      const code = String(spaceCode || '').trim().toUpperCase();
      const query = code ? { mutedSpaces: code } : { publicRequests: false };
      if (isDbConnected()) {
        try {
          const docs = await NotifyPref.find(query, { recipientKey: 1 }).lean();
          return new Set(docs.map(d => d.recipientKey));
        } catch (_) {}
      }
      return new Set(Array.from(memoryNotifyPrefs.values())
        .filter(d => code ? (d.mutedSpaces || []).includes(code) : d.publicRequests === false)
        .map(d => d.recipientKey));
    },
    deleteByKey: async (recipientKey) => {
      if (!recipientKey) return;
      memoryNotifyPrefs.delete(recipientKey);
      if (isDbConnected()) {
        try {
          await NotifyPref.deleteOne({ recipientKey });
        } catch (_) {}
      }
    }
  },
  linkedSessions: {
    insert: async (doc) => {
      const record = { ...doc, revokedAt: 0, expireAt: new Date(doc.expiresAt + 24 * 60 * 60 * 1000) };
      memoryLinkedSessions.set(record.sid, record);
      if (isDbConnected()) {
        try {
          await LinkedSession.create(record);
        } catch (err) {
          console.warn('[Storage] LinkedSession insert failed:', err.message);
        }
      }
      return record;
    },
    // Returns the session, or null when unknown. Throws ERR_DB_UNAVAILABLE when it can't tell.
    get: async (sid) => {
      if (!sid) return null;
      if (isDbConnected()) {
        const doc = await LinkedSession.findOne({ sid }).lean();
        if (doc) memoryLinkedSessions.set(sid, doc);
        return doc || null;
      }
      const cached = memoryLinkedSessions.get(sid);
      if (cached) return cached;
      const err = new Error('Database temporarily unavailable.');
      err.code = 'ERR_DB_UNAVAILABLE';
      throw err;
    },
    listActive: async (userId) => {
      const now = Date.now();
      if (isDbConnected()) {
        try {
          return await LinkedSession.find({ userId, revokedAt: 0, expiresAt: { $gt: now } }).sort({ createdAt: -1 }).lean();
        } catch (_) {}
      }
      return Array.from(memoryLinkedSessions.values())
        .filter(d => d.userId === userId && !d.revokedAt && d.expiresAt > now)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    revoke: async (sid, userId) => {
      const now = Date.now();
      const cached = memoryLinkedSessions.get(sid);
      if (cached && cached.userId === userId) cached.revokedAt = now;
      if (isDbConnected()) {
        try {
          const result = await LinkedSession.updateOne({ sid, userId, revokedAt: 0 }, { $set: { revokedAt: now } });
          return Boolean(result && result.modifiedCount > 0) || Boolean(cached);
        } catch (_) {}
      }
      return Boolean(cached);
    },
    deleteByUser: async (userId) => {
      if (!userId) return;
      for (const [sid, d] of memoryLinkedSessions.entries()) {
        if (d.userId === userId) memoryLinkedSessions.delete(sid);
      }
      if (isDbConnected()) {
        try {
          await LinkedSession.deleteMany({ userId });
        } catch (_) {}
      }
    }
  }
};
