const express = require('express');
const net     = require('net');
const app     = express();
const PORT    = process.env.PORT || 3000;
const TIMEOUT = 4000; // 4 second TCP connect timeout

// Allow requests from findmyip.xyz and any origin (public API)
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// Health check — frontend pings this to know if backend is available
app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'findmyip-port-checker' });
});

// Port check — does a real TCP connect from this server (outside your network)
app.get('/check', (req, res) => {
  const ip   = req.query.ip;
  const port = parseInt(req.query.port);

  // Basic validation
  if (!ip || !port || isNaN(port) || port < 1 || port > 65535) {
    return res.status(400).json({ error: 'Invalid ip or port' });
  }

  // Block private/reserved IP ranges — only scan public IPs
  if (isPrivateIP(ip)) {
    return res.status(400).json({ error: 'Private IP addresses are not allowed' });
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

// Reject private/loopback/link-local IPs
function isPrivateIP(ip) {
  return (
    /^127\./.test(ip) ||
    /^10\./.test(ip) ||
    /^192\.168\./.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^169\.254\./.test(ip) ||
    /^::1$/.test(ip) ||
    /^fc/.test(ip) ||
    /^fd/.test(ip) ||
    ip === 'localhost'
  );
}

app.listen(PORT, () => {
  console.log(`FindMyIP port checker API running on port ${PORT}`);
});
