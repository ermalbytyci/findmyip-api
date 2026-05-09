const express = require('express');
const net     = require('net');
const app     = express();
const PORT    = process.env.PORT || 3000;
const TIMEOUT = 4000; // 4 second TCP connect timeout

// ── Trust proxy so x-forwarded-for works correctly behind Railway ──────────
app.set('trust proxy', true);

// ── Rate limiting: in-memory tracker, no extra deps needed ─────────────────
// Each IP gets a rolling window of timestamps. Old entries are pruned on access.
const RATE_WINDOW_MS  = 60 * 1000;     // 1 minute window
const RATE_MAX        = 30;            // 30 requests per minute per IP
const DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
const DAILY_MAX       = 300;           // 300 requests per day per IP
const requestLog = new Map();          // clientIP -> { minute: [ts...], day: [ts...] }

function getClientIP(req) {
  const xff = req.headers['x-forwarded-for'];
  const raw = xff ? xff.split(',')[0].trim() : req.socket.remoteAddress;
  return raw.replace(/^::ffff:/, '');
}

function checkRateLimit(ip) {
  const now = Date.now();
  let entry = requestLog.get(ip);
  if (!entry) {
    entry = { minute: [], day: [] };
    requestLog.set(ip, entry);
  }
  entry.minute = entry.minute.filter(t => now - t < RATE_WINDOW_MS);
  entry.day    = entry.day.filter(t => now - t < DAILY_WINDOW_MS);

  if (entry.minute.length >= RATE_MAX) {
    return { ok: false, reason: `Too many requests — limit is ${RATE_MAX}/minute` };
  }
  if (entry.day.length >= DAILY_MAX) {
    return { ok: false, reason: `Daily limit reached — ${DAILY_MAX}/day` };
  }
  entry.minute.push(now);
  entry.day.push(now);
  return { ok: true };
}

// Periodic cleanup so the Map doesn't grow forever
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of requestLog.entries()) {
    entry.minute = entry.minute.filter(t => now - t < RATE_WINDOW_MS);
    entry.day    = entry.day.filter(t => now - t < DAILY_WINDOW_MS);
    if (entry.minute.length === 0 && entry.day.length === 0) {
      requestLog.delete(ip);
    }
  }
}, 60 * 1000);

// ── CORS ────────────────────────────────────────────────────────────────────
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// ── Health check ────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'findmyip-port-checker' });
});

// ── Port check endpoint ─────────────────────────────────────────────────────
app.get('/check', (req, res) => {
  const clientIP = getClientIP(req);
  const ip       = req.query.ip;
  const port     = parseInt(req.query.port);

  // Validation
  if (!ip || !port || isNaN(port) || port < 1 || port > 65535) {
    return res.status(400).json({ error: 'Invalid ip or port' });
  }
  if (isPrivateIP(ip)) {
    return res.status(400).json({ error: 'Private IP addresses are not allowed' });
  }

  // Same-IP enforcement: users can ONLY scan their own public IP.
  // Prevents this service from being abused as a free port-scanner.
  if (ip !== clientIP) {
    return res.status(403).json({
      error: 'You can only scan your own public IP',
      yourIP: clientIP,
      requested: ip,
    });
  }

  // Rate limiting per IP
  const rate = checkRateLimit(clientIP);
  if (!rate.ok) {
    return res.status(429).json({ error: rate.reason });
  }

  const socket = new net.Socket();
  let responded = false;

  const done = (open) => {
    if (responded) return;
    responded = true;
    socket.destroy();
    res.json({ ip, port, open });
  };

  socket.setTimeout(TIMEOUT);
  socket.on('connect', () => done(true));
  socket.on('timeout', () => done(false));
  socket.on('error',   () => done(false));
  socket.connect(port, ip);
});

// Block private, loopback, link-local, and reserved ranges
function isPrivateIP(ip) {
  return (
    /^127\./.test(ip)                    ||
    /^10\./.test(ip)                     ||
    /^192\.168\./.test(ip)               ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^169\.254\./.test(ip)               ||
    /^0\./.test(ip)                      ||
    /^::1$/.test(ip)                     ||
    /^fc/i.test(ip)                      ||
    /^fd/i.test(ip)                      ||
    /^fe80/i.test(ip)                    ||
    ip === 'localhost'
  );
}

app.listen(PORT, () => {
  console.log(`FindMyIP port checker API running on port ${PORT}`);
  console.log(`Rate limit: ${RATE_MAX}/min, ${DAILY_MAX}/day per IP`);
});
