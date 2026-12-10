// Builds the Lab Hub section of the admin dashboard from a storage.hubAdmin.snapshot().
// Pure function: no I/O, so it is easy to test.

const DAY_MS = 24 * 60 * 60 * 1000;

function dayKey(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

function buildHubAdminStats(snap, now = Date.now(), { days = 30 } = {}) {
  const spaces = (snap.spaces || []).filter(s => (s.expiresAt || 0) > now);
  const spaceByCode = new Map(spaces.map(s => [s.spaceCode, s]));
  const isPrivate = (s) => s && s.visibility !== 'public';
  const packs = (snap.packs || []).filter(p => (p.expiresAt || 0) > now && p.status !== 'EXPIRED');
  const activePacks = packs.filter(p => p.status === 'ACTIVE');
  const requests = (snap.requests || []).filter(r => (r.expiresAt || 0) > now);
  const members = (snap.members || []).filter(m => spaceByCode.has(m.spaceCode));
  const weekAgo = now - 7 * DAY_MS;

  // ---- Classes ----
  const membersByCode = new Map();
  for (const m of members) membersByCode.set(m.spaceCode, (membersByCode.get(m.spaceCode) || 0) + 1);
  const privateClasses = spaces.filter(isPrivate);
  const uniqueMembers = new Set(members.map(m => m.userId)).size;

  // ---- Packs ----
  const filesCount = activePacks.reduce((a, p) => a + (p.files || []).length, 0);
  const packBytes = activePacks.reduce((a, p) => a + (p.totalSize || 0), 0);
  const downloads = packs.reduce((a, p) => a + (p.downloads || 0), 0);
  const classPacks = activePacks.filter(p => p.spaceCode && p.spaceCode !== 'PUBLIC').length;
  const anonPacks = activePacks.filter(p => p.isAnonymous).length;
  const quarantined = packs.filter(p => p.status === 'QUARANTINED').length;
  const verified = activePacks.reduce((a, p) => a + (p.verifiesOk || 0), 0);
  const flagged = activePacks.reduce((a, p) => a + (p.flagsBroken || 0), 0);
  const blobBytes = (snap.blobs || []).reduce((a, b) => a + (b.size || 0), 0);

  // ---- Requests ----
  const byStatus = { OPEN: 0, CLAIMED: 0, FULFILLED: 0 };
  for (const r of requests) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
  const packById = new Map((snap.packs || []).map(p => [p.id, p]));
  const fulfilTimes = requests
    .filter(r => r.status === 'FULFILLED' && packById.has(r.fulfilledPackId))
    .map(r => packById.get(r.fulfilledPackId).createdAt - r.createdAt)
    .filter(ms => ms >= 0)
    .sort((a, b) => a - b);
  const medianFulfilMs = fulfilTimes.length ? fulfilTimes[Math.floor(fulfilTimes.length / 2)] : null;
  const waiting = requests.filter(r => r.status !== 'FULFILLED').reduce((a, r) => a + (r.waitingCount || 1), 0);

  // ---- Alerts ----
  const browsers = new Set((snap.subs || []).map(s => s.endpoint)).size;
  const androidDevices = new Set((snap.tokens || []).map(t => t.token)).size;
  const prefs = snap.prefs || [];
  // A setting is saved under both the account (u:) and device (d:) key; count each once.
  const publicOptOuts = prefs.filter(p => String(p.recipientKey).startsWith('d:') && p.publicRequests === false).length;
  const mutedClasses = prefs
    .filter(p => String(p.recipientKey).startsWith('u:'))
    .reduce((a, p) => a + (p.mutedSpaces || []).length, 0);
  const notifs = (snap.notifications || []).filter(n => (n.createdAt || 0) >= weekAgo);
  const notifsRead = notifs.filter(n => n.read).length;

  // ---- Daily activity (last N days) ----
  const daily = [];
  const index = new Map();
  const startDay = new Date(now - (days - 1) * DAY_MS);
  startDay.setUTCHours(0, 0, 0, 0);
  for (let i = 0; i < days; i++) {
    const ts = startDay.getTime() + i * DAY_MS;
    const row = { date: dayKey(ts), timestamp: ts, packs: 0, requests: 0, joins: 0, classes: 0 };
    index.set(row.date, row);
    daily.push(row);
  }
  const bump = (ts, field) => { const row = ts && index.get(dayKey(ts)); if (row) row[field] += 1; };
  (snap.packs || []).forEach(p => bump(p.createdAt, 'packs'));
  (snap.requests || []).forEach(r => bump(r.createdAt, 'requests'));
  (snap.members || []).filter(m => m.role !== 'creator').forEach(m => bump(m.joinedAt, 'joins'));
  (snap.spaces || []).forEach(s => bump(s.createdAt, 'classes'));

  // ---- Subjects ----
  const subj = new Map();
  const subjRow = (name) => {
    const key = name || 'Other';
    if (!subj.has(key)) subj.set(key, { subject: key, packs: 0, requests: 0, openRequests: 0, downloads: 0 });
    return subj.get(key);
  };
  activePacks.forEach(p => { const r = subjRow(p.subject); r.packs += 1; r.downloads += p.downloads || 0; });
  requests.forEach(q => { const r = subjRow(q.subject); r.requests += 1; if (q.status !== 'FULFILLED') r.openRequests += 1; });
  const subjects = Array.from(subj.values())
    .sort((a, b) => (b.packs + b.requests) - (a.packs + a.requests))
    .slice(0, 12);

  // ---- Classes table ----
  const classes = spaces.map(s => {
    const sPacks = activePacks.filter(p => p.spaceCode === s.spaceCode);
    const sReqs = requests.filter(r => r.spaceCode === s.spaceCode);
    return {
      spaceCode: s.spaceCode,
      name: s.name,
      visibility: s.visibility,
      hasPin: Boolean(s.pinHash),
      creator: s.creatorEmail || '',
      members: membersByCode.get(s.spaceCode) || 0,
      packs: sPacks.length,
      openRequests: sReqs.filter(r => r.status !== 'FULFILLED').length,
      downloads: sPacks.reduce((a, p) => a + (p.downloads || 0), 0),
      createdAt: s.createdAt || 0,
      lastActivityAt: s.lastActivityAt || s.createdAt || 0
    };
  }).sort((a, b) => (b.members + b.packs * 2) - (a.members + a.packs * 2) || b.lastActivityAt - a.lastActivityAt);

  // ---- Recent activity ----
  const where = (code) => (!code || code === 'PUBLIC') ? 'Lab Hub' : ((spaceByCode.get(code) || {}).name || code);
  const recent = [
    ...activePacks.map(p => ({
      type: p.requestId ? 'fulfilled' : 'pack',
      title: p.title,
      subject: p.subject,
      where: where(p.spaceCode),
      isClass: Boolean(p.spaceCode && p.spaceCode !== 'PUBLIC'),
      files: (p.files || []).length,
      size: p.totalSize || 0,
      downloads: p.downloads || 0,
      health: (p.files || []).every(f => f.healthStatus === 'ok') ? 'ok' : 'warning',
      createdAt: p.createdAt || 0
    })),
    ...requests.map(r => ({
      type: 'request',
      title: r.title,
      subject: r.subject,
      where: where(r.spaceCode),
      isClass: Boolean(r.spaceCode && r.spaceCode !== 'PUBLIC'),
      status: r.status,
      waiting: r.waitingCount || 1,
      createdAt: r.createdAt || 0
    }))
  ].sort((a, b) => b.createdAt - a.createdAt).slice(0, 25);

  const countSince = (list, field, since) => list.filter(x => (x[field] || 0) >= since).length;

  return {
    generatedAt: now,
    totals: {
      classes: spaces.length,
      privateClasses: privateClasses.length,
      openClasses: spaces.length - privateClasses.length,
      pinClasses: spaces.filter(s => s.pinHash).length,
      newClasses7d: countSince(spaces, 'createdAt', weekAgo),
      memberships: members.length,
      uniqueMembers,
      avgMembersPerClass: spaces.length ? Number((members.length / spaces.length).toFixed(1)) : 0,
      newJoins7d: countSince(members.filter(m => m.role !== 'creator'), 'joinedAt', weekAgo),

      packs: activePacks.length,
      classPacks,
      publicPacks: activePacks.length - classPacks,
      newPacks7d: countSince(activePacks, 'createdAt', weekAgo),
      files: filesCount,
      packBytes,
      storedBytes: blobBytes,
      dedupSavedBytes: Math.max(0, packBytes - blobBytes),
      downloads,
      anonymousPct: activePacks.length ? Math.round((anonPacks / activePacks.length) * 100) : 0,
      quarantined,
      verified,
      flagged,

      requests: requests.length,
      openRequests: byStatus.OPEN || 0,
      claimedRequests: byStatus.CLAIMED || 0,
      fulfilledRequests: byStatus.FULFILLED || 0,
      fulfilRatePct: requests.length ? Math.round(((byStatus.FULFILLED || 0) / requests.length) * 100) : 0,
      medianFulfilMs,
      peopleWaiting: waiting,
      newRequests7d: countSince(requests, 'createdAt', weekAgo),

      alertBrowsers: browsers,
      alertAndroid: androidDevices,
      publicOptOuts,
      mutedClasses,
      inboxAlerts7d: notifs.length,
      inboxReadPct: notifs.length ? Math.round((notifsRead / notifs.length) * 100) : 0
    },
    daily,
    subjects,
    classes: classes.slice(0, 50),
    recent
  };
}

module.exports = { buildHubAdminStats };
