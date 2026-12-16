// ============================================================
// LabDrop phone links
//
// 1. Scan to log in: a computer shows a QR, your logged-in phone scans and
//    approves it, and the computer is logged in for a few hours.
//    The QR only lets a phone approve. The computer keeps a second secret
//    (never in the QR) that it needs to collect the login, so a photo of the
//    QR is useless to anyone else.
//
// 2. Pair devices: a computer shows a QR, a phone scans it, and both stay
//    linked. Files and text sent from either side appear on the other live.
//
// Pending QR codes and paired rooms live in memory (they're short-lived).
// Logged-in computers are stored so the phone can log them out later.
// ============================================================
'use strict';

const crypto = require('crypto');

const LOGIN_QR_TTL_MS = 60 * 1000;          // a fresh login QR works for 1 minute
const LOGIN_SCANNED_TTL_MS = 3 * 60 * 1000; // after scanning, the phone has 3 minutes to approve
const LOGIN_CLAIM_TTL_MS = 60 * 1000;       // after approval, the computer has 1 minute to collect
const LOGIN_SESSION_MS = 3 * 60 * 60 * 1000;
const LOGIN_SESSION_JWT = '3h';

const PAIR_QR_TTL_MS = 2 * 60 * 1000;       // a pairing QR works for 2 minutes
const PAIR_IDLE_MS = 3 * 60 * 60 * 1000;    // a pair ends after 3 hours without activity
const PAIR_MAX_MS = 12 * 60 * 60 * 1000;    // and after 12 hours at most
const PAIR_MAX_ITEMS = 200;
const PAIR_MAX_TEXT = 4000;

const HEARTBEAT_MS = 20 * 1000;             // below the app proxy's 65 s read timeout

function randomToken(bytes) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function hashToken(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function tokenMatches(value, expectedHash) {
  if (typeof value !== 'string' || !value || !expectedHash) return false;
  const a = Buffer.from(hashToken(value), 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// "Chrome on Windows", "LabDrop app on Android", ...
function describeDevice(userAgent) {
  const ua = String(userAgent || '');
  let os = 'Unknown device';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iPhone';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/LabDrop/i.test(ua) || /; wv\)/i.test(ua)) browser = 'LabDrop app';
  else if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  return `${browser} on ${os}`;
}

function cleanLabel(raw, fallback) {
  const text = String(raw || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return text || fallback;
}

function openEventStream(res) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  res.write('retry: 2000\n\n');
}

function sendEvent(res, event, payload) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    if (typeof res.flush === 'function') res.flush();
  } catch (_) {}
}

function keepAlive(req, res, subscribers) {
  subscribers.add(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
      if (typeof res.flush === 'function') res.flush();
    } catch (_) {}
  }, HEARTBEAT_MS);
  req.on('close', () => {
    clearInterval(heartbeat);
    subscribers.delete(res);
  });
}

function endStreams(subscribers) {
  for (const res of subscribers) {
    try { res.end(); } catch (_) {}
  }
  subscribers.clear();
}

module.exports = function createLinkService(deps) {
  const { jwt, JWT_SECRET, QRCode, storage, optionalAuth, checkSlidingIpLimit } = deps;

  const loginTickets = new Map(); // id -> ticket
  const pairRooms = new Map();    // id -> room
  const sessionCache = new Map(); // sid -> { userId, expiresAt, revokedAt }
  const startLog = new Map();
  const actionLog = new Map();

  function publicBase(req) {
    if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
    const host = String(req.get('host') || '');
    if (!host || /labdrop\.online$/i.test(host)) return 'https://labdrop.online';
    return `${req.protocol}://${host}`;
  }

  function makeQr(text) {
    return QRCode.toDataURL(text, {
      width: 360,
      margin: 1,
      color: { dark: '#1F2937', light: '#FFFFFF' },
      errorCorrectionLevel: 'M'
    });
  }

  function tooMany(req, res, log, max) {
    if (checkSlidingIpLimit(log, req.ip, 10 * 60 * 1000, max)) return false;
    res.status(429).json({ error: 'Too many tries. Please wait a few minutes.' });
    return true;
  }

  // ---------- Logged-in computers (used by the login check) ----------

  function rememberSession(doc) {
    if (doc && doc.sid) {
      sessionCache.set(doc.sid, { userId: doc.userId, expiresAt: doc.expiresAt, revokedAt: doc.revokedAt || 0 });
    }
  }

  function sessionIsLive(entry, decoded) {
    return Boolean(entry && !entry.revokedAt && entry.expiresAt > Date.now() && entry.userId === decoded.userId);
  }

  // Quick check from memory only. Unknown sessions count as ended.
  function isSessionUsableSync(decoded) {
    if (!decoded || !decoded.sid) return true;
    return sessionIsLive(sessionCache.get(decoded.sid), decoded);
  }

  async function isSessionUsable(decoded) {
    if (!decoded || !decoded.sid) return true;
    const cached = sessionCache.get(decoded.sid);
    if (cached) return sessionIsLive(cached, decoded);
    try {
      const doc = await storage.linkedSessions.get(decoded.sid);
      if (!doc) return false;
      rememberSession(doc);
      return sessionIsLive(sessionCache.get(decoded.sid), decoded);
    } catch (_) {
      return false;
    }
  }

  // ---------- Scan to log in ----------

  function ticketView(ticket) {
    return { status: ticket.status, expiresAt: ticket.expiresAt };
  }

  function setTicketStatus(ticket, status) {
    ticket.status = status;
    for (const res of ticket.subscribers) sendEvent(res, 'status', ticketView(ticket));
    if (status === 'denied' || status === 'expired' || status === 'claimed') {
      setTimeout(() => endStreams(ticket.subscribers), 500);
    }
  }

  function findTicket(id) {
    const ticket = loginTickets.get(String(id || ''));
    if (!ticket) return null;
    if (ticket.expiresAt <= Date.now() && ticket.status !== 'expired' && ticket.status !== 'claimed') {
      setTicketStatus(ticket, 'expired');
    }
    return ticket;
  }

  function ticketForPhone(req, res) {
    const body = req.body || {};
    const ticket = findTicket(body.ticketId);
    if (!ticket || !tokenMatches(body.approveToken, ticket.approveHash)) {
      res.status(404).json({ error: 'This login code is not valid. Refresh the QR on the computer.' });
      return null;
    }
    if (ticket.status === 'expired') {
      res.status(410).json({ error: 'This login code expired. Refresh the QR on the computer.' });
      return null;
    }
    if (ticket.status !== 'waiting' && ticket.status !== 'scanned') {
      res.status(409).json({ error: 'This login code was already used.' });
      return null;
    }
    return ticket;
  }

  function ticketForComputer(req, res, id, claimSecret) {
    const ticket = findTicket(id);
    if (!ticket || !tokenMatches(claimSecret, ticket.claimHash)) {
      res.status(404).json({ error: 'Login code not found.' });
      return null;
    }
    return ticket;
  }

  async function startLogin(req, res) {
    if (tooMany(req, res, startLog, 60)) return;
    const id = randomToken(12);
    const approveToken = randomToken(18);
    const claimSecret = randomToken(24);
    const now = Date.now();
    const ticket = {
      id,
      approveHash: hashToken(approveToken),
      claimHash: hashToken(claimSecret),
      status: 'waiting',
      createdAt: now,
      expiresAt: now + LOGIN_QR_TTL_MS,
      device: describeDevice(req.headers['user-agent']),
      userId: null,
      email: null,
      subscribers: new Set()
    };
    loginTickets.set(id, ticket);
    try {
      const link = `${publicBase(req)}/link#${id}.${approveToken}`;
      res.json({ ticketId: id, claimSecret, link, qr: await makeQr(link), expiresAt: ticket.expiresAt, ttlMs: LOGIN_QR_TTL_MS });
    } catch (err) {
      loginTickets.delete(id);
      res.status(500).json({ error: 'Could not create the login QR.' });
    }
  }

  function loginEvents(req, res) {
    const ticket = ticketForComputer(req, res, req.params.id, req.query.claim);
    if (!ticket) return;
    openEventStream(res);
    sendEvent(res, 'status', ticketView(ticket));
    if (ticket.status === 'expired' || ticket.status === 'denied' || ticket.status === 'claimed') {
      res.end();
      return;
    }
    keepAlive(req, res, ticket.subscribers);
  }

  function loginStatus(req, res) {
    const ticket = ticketForComputer(req, res, req.params.id, req.query.claim);
    if (ticket) res.json(ticketView(ticket));
  }

  function inspectLogin(req, res) {
    if (tooMany(req, res, actionLog, 120)) return;
    const ticket = ticketForPhone(req, res);
    if (!ticket) return;
    if (ticket.status === 'waiting') {
      ticket.expiresAt = Date.now() + LOGIN_SCANNED_TTL_MS;
      setTicketStatus(ticket, 'scanned');
    }
    res.json({
      device: ticket.device,
      requestedAt: ticket.createdAt,
      signedIn: Boolean(req.user && req.user.userId),
      email: req.user ? req.user.email : null
    });
  }

  function approveLogin(req, res) {
    if (!req.user || !req.user.userId) {
      return res.status(401).json({ error: 'Log in on this phone first.' });
    }
    if (req.user.sid) {
      return res.status(403).json({ error: 'Approve from a phone that logged in with your password.' });
    }
    if (tooMany(req, res, actionLog, 120)) return;
    const ticket = ticketForPhone(req, res);
    if (!ticket) return;
    ticket.userId = req.user.userId;
    ticket.email = req.user.email;
    ticket.expiresAt = Date.now() + LOGIN_CLAIM_TTL_MS;
    setTicketStatus(ticket, 'approved');
    res.json({ success: true, device: ticket.device });
  }

  function denyLogin(req, res) {
    const ticket = ticketForPhone(req, res);
    if (!ticket) return;
    setTicketStatus(ticket, 'denied');
    res.json({ success: true });
  }

  async function claimLogin(req, res) {
    const body = req.body || {};
    const ticket = ticketForComputer(req, res, body.ticketId, body.claimSecret);
    if (!ticket) return;
    if (ticket.status !== 'approved') {
      return res.status(409).json({ error: 'Not approved yet.', status: ticket.status });
    }
    const sid = randomToken(16);
    const now = Date.now();
    const session = {
      sid,
      userId: ticket.userId,
      email: ticket.email,
      device: ticket.device,
      createdAt: now,
      expiresAt: now + LOGIN_SESSION_MS
    };
    try {
      rememberSession(await storage.linkedSessions.insert(session));
    } catch (err) {
      return res.status(503).json({ error: 'Could not finish logging in. Please try again.' });
    }
    const token = jwt.sign({ userId: ticket.userId, email: ticket.email, sid }, JWT_SECRET, { expiresIn: LOGIN_SESSION_JWT });
    setTicketStatus(ticket, 'claimed');
    setTimeout(() => loginTickets.delete(ticket.id), 5000);
    res.json({ success: true, token, user: { id: ticket.userId, email: ticket.email }, expiresAt: session.expiresAt });
  }

  async function listSessions(req, res) {
    if (!req.user || !req.user.userId) return res.status(401).json({ error: 'Not authenticated' });
    const docs = await storage.linkedSessions.listActive(req.user.userId);
    res.json({
      sessions: docs.map(d => ({
        sid: d.sid,
        device: d.device || 'Computer',
        createdAt: d.createdAt,
        expiresAt: d.expiresAt,
        current: d.sid === req.user.sid
      }))
    });
  }

  async function logoutSession(req, res) {
    if (!req.user || !req.user.userId) return res.status(401).json({ error: 'Not authenticated' });
    const sid = req.params.sid === 'current' ? req.user.sid : req.params.sid;
    if (!sid) return res.status(400).json({ error: 'This device was not logged in with a QR code.' });
    const done = await storage.linkedSessions.revoke(sid, req.user.userId);
    const cached = sessionCache.get(sid);
    if (cached && cached.userId === req.user.userId) cached.revokedAt = Date.now();
    else if (!cached && done) sessionCache.set(sid, { userId: req.user.userId, expiresAt: 0, revokedAt: Date.now() });
    if (!done) return res.status(404).json({ error: 'That computer is already logged out.' });
    res.json({ success: true });
  }

  // ---------- Pair devices ----------

  function roleForKey(room, key) {
    if (tokenMatches(key, room.hostHash)) return 'host';
    if (room.guestHash && tokenMatches(key, room.guestHash)) return 'guest';
    return null;
  }

  function peerOf(role) {
    return role === 'host' ? 'guest' : 'host';
  }

  function roomView(room, role) {
    const peer = room[peerOf(role)];
    return {
      status: room.status,
      role,
      me: room[role] ? room[role].label : '',
      peer: peer ? peer.label : '',
      items: room.items,
      expiresAt: room.expiresAt
    };
  }

  function broadcast(room, event, payloadFor) {
    for (const role of ['host', 'guest']) {
      for (const res of room.subs[role]) sendEvent(res, event, payloadFor(role));
    }
  }

  function closeRoom(room, reason) {
    if (room.status === 'closed') return;
    room.status = 'closed';
    broadcast(room, 'closed', () => ({ reason }));
    setTimeout(() => {
      endStreams(room.subs.host);
      endStreams(room.subs.guest);
      pairRooms.delete(room.id);
    }, 500);
  }

  function touchRoom(room) {
    const now = Date.now();
    room.expiresAt = Math.min(room.createdAt + PAIR_MAX_MS, now + PAIR_IDLE_MS);
  }

  function findRoom(id) {
    const room = pairRooms.get(String(id || ''));
    if (!room || room.status === 'closed') return null;
    return room;
  }

  function roomForKey(req, res, id, key) {
    const room = findRoom(id);
    const role = room ? roleForKey(room, key) : null;
    if (!room || !role) {
      res.status(404).json({ error: 'This pairing has ended.' });
      return null;
    }
    return { room, role };
  }

  function generatePairCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 40; attempt++) {
      const bytes = crypto.randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) code += alphabet[bytes[i] % alphabet.length];
      let clash = false;
      for (const r of pairRooms.values()) {
        if (r.status === 'waiting' && r.pairCode === code) { clash = true; break; }
      }
      if (!clash) return code;
    }
    return randomToken(4).toUpperCase().replace(/[^A-Z0-9]/g, 'A').slice(0, 6).padEnd(6, 'X');
  }

  async function pairQr(req, room) {
    const joinToken = randomToken(18);
    room.joinHash = hashToken(joinToken);
    room.pairCode = generatePairCode();
    room.joinExpiresAt = Date.now() + PAIR_QR_TTL_MS;
    const link = `${publicBase(req)}/pair#${room.id}.${joinToken}`;
    return { link, qr: await makeQr(link), pairCode: room.pairCode };
  }

  async function startPair(req, res) {
    if (tooMany(req, res, startLog, 60)) return;
    const id = randomToken(12);
    const hostKey = randomToken(24);
    const now = Date.now();
    const room = {
      id,
      hostHash: hashToken(hostKey),
      guestHash: null,
      joinHash: null,
      pairCode: null,
      joinExpiresAt: 0,
      status: 'waiting',
      createdAt: now,
      expiresAt: now + PAIR_QR_TTL_MS + 10 * 60 * 1000,
      host: { label: cleanLabel(req.body && req.body.label, describeDevice(req.headers['user-agent'])) },
      guest: null,
      items: [],
      subs: { host: new Set(), guest: new Set() }
    };
    pairRooms.set(id, room);
    try {
      const { link, qr, pairCode } = await pairQr(req, room);
      res.json({ roomId: id, key: hostKey, role: 'host', link, qr, pairCode, joinExpiresAt: room.joinExpiresAt, ttlMs: PAIR_QR_TTL_MS });
    } catch (_) {
      pairRooms.delete(id);
      res.status(500).json({ error: 'Could not create the pairing QR.' });
    }
  }

  async function refreshPairQr(req, res) {
    const found = roomForKey(req, res, req.params.id, req.body && req.body.key);
    if (!found) return;
    if (found.role !== 'host' || found.room.status !== 'waiting') {
      return res.status(409).json({ error: 'Already paired.' });
    }
    found.room.expiresAt = Date.now() + PAIR_QR_TTL_MS + 10 * 60 * 1000;
    const { link, qr, pairCode } = await pairQr(req, found.room);
    res.json({ link, qr, pairCode, joinExpiresAt: found.room.joinExpiresAt, ttlMs: PAIR_QR_TTL_MS });
  }

  function joinPair(req, res) {
    if (tooMany(req, res, actionLog, 120)) return;
    const body = req.body || {};
    const cleanPairCode = String(body.pairCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    let room = null;
    if (cleanPairCode) {
      for (const candidate of pairRooms.values()) {
        if (candidate.status !== 'closed' && candidate.pairCode === cleanPairCode) {
          room = candidate;
          break;
        }
      }
      if (!room) {
        return res.status(404).json({ error: 'Pair code not found or expired. Check the code on the other device.' });
      }
    } else {
      room = findRoom(body.roomId);
      if (!room || !tokenMatches(body.joinToken, room.joinHash)) {
        return res.status(404).json({ error: 'This pairing code is not valid. Refresh the QR on the other device.' });
      }
    }
    if (room.status !== 'waiting') {
      return res.status(409).json({ error: 'That device is already paired.' });
    }
    if (room.joinExpiresAt <= Date.now()) {
      return res.status(410).json({ error: 'This pairing code expired. Refresh the QR on the other device.' });
    }
    const guestKey = randomToken(24);
    room.guestHash = hashToken(guestKey);
    room.joinHash = null;
    room.pairCode = null;
    room.guest = { label: cleanLabel(body.label, describeDevice(req.headers['user-agent'])) };
    room.status = 'paired';
    touchRoom(room);
    broadcast(room, 'paired', role => roomView(room, role));
    res.json({ roomId: room.id, key: guestKey, role: 'guest', peer: room.host.label, me: room.guest.label });
  }

  function pairEvents(req, res) {
    const found = roomForKey(req, res, req.params.id, req.query.key);
    if (!found) return;
    openEventStream(res);
    sendEvent(res, 'state', roomView(found.room, found.role));
    keepAlive(req, res, found.room.subs[found.role]);
  }

  function pairState(req, res) {
    const found = roomForKey(req, res, req.params.id, req.query.key);
    if (found) res.json(roomView(found.room, found.role));
  }

  async function sendToPair(req, res) {
    const body = req.body || {};
    const found = roomForKey(req, res, req.params.id, body.key);
    if (!found) return;
    const { room, role } = found;
    if (room.status !== 'paired') return res.status(409).json({ error: 'Not paired yet.' });
    if (tooMany(req, res, actionLog, 300)) return;

    const item = { id: randomToken(9), from: role, at: Date.now() };
    if (body.kind === 'text') {
      const text = String(body.text || '').trim();
      if (!text) return res.status(400).json({ error: 'Type something to send.' });
      item.kind = 'text';
      item.text = text.slice(0, PAIR_MAX_TEXT);
    } else if (body.kind === 'files') {
      const transfer = await storage.transfers.get(String(body.transferId || ''));
      if (!transfer || transfer.status === 'EXPIRED' || transfer.status === 'PENDING' || transfer.expiresAt <= Date.now()) {
        return res.status(404).json({ error: 'Those files are no longer available.' });
      }
      if (transfer.pinHash) return res.status(400).json({ error: 'PIN-protected transfers cannot be sent here.' });
      item.kind = 'files';
      item.transferId = transfer.id;
      item.expiresAt = transfer.expiresAt;
      item.files = (transfer.files || []).slice(0, 50).map(f => ({
        id: f.id,
        name: f.customName || f.originalName || 'file',
        size: f.size || 0
      }));
      item.links = (transfer.links || []).slice(0, 10).map(l => String(l).slice(0, 2000));
      if (!item.files.length && !item.links.length) return res.status(400).json({ error: 'Nothing to send.' });
    } else {
      return res.status(400).json({ error: 'Unknown item.' });
    }

    room.items.push(item);
    if (room.items.length > PAIR_MAX_ITEMS) room.items.splice(0, room.items.length - PAIR_MAX_ITEMS);
    touchRoom(room);
    broadcast(room, 'item', () => item);
    res.json({ success: true, item });
  }

  function leavePair(req, res) {
    const found = roomForKey(req, res, req.params.id, req.body && req.body.key);
    if (!found) return;
    closeRoom(found.room, found.role === 'host' ? 'host-left' : 'guest-left');
    res.json({ success: true });
  }

  // ---------- Housekeeping ----------

  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const ticket of loginTickets.values()) {
      if (ticket.expiresAt <= now) {
        if (ticket.status !== 'expired' && ticket.status !== 'claimed') setTicketStatus(ticket, 'expired');
        if (ticket.expiresAt + 60 * 1000 <= now) loginTickets.delete(ticket.id);
      }
    }
    for (const room of pairRooms.values()) {
      if (room.expiresAt <= now) closeRoom(room, 'expired');
    }
    for (const [sid, entry] of sessionCache) {
      if (entry.expiresAt + 60 * 60 * 1000 <= now) sessionCache.delete(sid);
    }
  }, 15 * 1000);
  if (typeof sweeper.unref === 'function') sweeper.unref();

  function registerRoutes(app) {
    app.post('/api/qr-login/start', startLogin);
    app.get('/api/qr-login/:id/events', loginEvents);
    app.get('/api/qr-login/:id/status', loginStatus);
    app.post('/api/qr-login/inspect', optionalAuth, inspectLogin);
    app.post('/api/qr-login/approve', optionalAuth, approveLogin);
    app.post('/api/qr-login/deny', denyLogin);
    app.post('/api/qr-login/claim', claimLogin);
    app.get('/api/qr-login/sessions', optionalAuth, listSessions);
    app.post('/api/qr-login/sessions/:sid/logout', optionalAuth, logoutSession);

    app.post('/api/pair/start', startPair);
    app.post('/api/pair/join', joinPair);
    app.post('/api/pair/:id/refresh', refreshPairQr);
    app.get('/api/pair/:id/events', pairEvents);
    app.get('/api/pair/:id/state', pairState);
    app.post('/api/pair/:id/send', sendToPair);
    app.post('/api/pair/:id/leave', leavePair);

    // Short links printed in the QR codes
    app.get(['/link', '/pair'], (req, res, next) => {
      const page = req.path === '/link' ? 'link.html' : 'pair.html';
      res.sendFile(page, { root: deps.publicDir }, err => { if (err) next(); });
    });
  }

  return { registerRoutes, isSessionUsable, isSessionUsableSync };
};
