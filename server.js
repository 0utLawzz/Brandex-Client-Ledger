const express = require('express');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://apis.google.com https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.supabase.co; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://www.googleapis.com https://accounts.google.com; frame-src 'self' https://docs.google.com https://accounts.google.com; object-src 'none'; base-uri 'self';"
  );
  next();
});

const BLOCKED_PREFIXES = ['/supabase/', '/docs/', '/node_modules/', '/.git/', '/.aistudio/'];
const BLOCKED_EXACT = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/vercel.json',
  '/AGENTS.md',
  '/CHANGELOG.md',
  '/CODE_OF_CONDUCT.md',
  '/CONTRIBUTING.md',
  '/PROGRESS.md',
  '/README.md',
  '/SECURITY.md',
  '/SUPPORT.md',
  '/walkthrough.md'
]);

app.use((req, res, next) => {
  const reqPath = (req.path || '').toLowerCase();
  if (
    BLOCKED_EXACT.has(req.path) ||
    BLOCKED_PREFIXES.some(prefix => reqPath.startsWith(prefix)) ||
    reqPath.endsWith('.md') ||
    reqPath.endsWith('.sql') ||
    reqPath.endsWith('.pdf')
  ) {
    return res.status(404).end();
  }
  next();
});

function safeSupabaseUrl(candidate) {
  if (!candidate) return '';
  try {
    const parsed = new URL(String(candidate).trim());
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co')) {
      return parsed.origin;
    }
  } catch (_) { /* ignore invalid env URL */ }
  return '';
}

app.get('/runtime-config.js', (req, res) => {
  const supabaseUrl = safeSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '');
  const supabaseAnon = String(process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const payload = {
    supabaseUrl,
    supabaseAnon: supabaseUrl ? supabaseAnon : ''
  };
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(`window.__BRANDEX_CONFIG__ = ${JSON.stringify(payload)};\n`);
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function timingSafeBearerMatch(authHeader, expectedToken) {
  if (!authHeader || !expectedToken) return false;
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const providedBuf = Buffer.from(match[1].trim(), 'utf8');
  const expectedBuf = Buffer.from(String(expectedToken).trim(), 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

app.get('/api/integration/cases/:caseId/financial-summary', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const apiToken = String(process.env.LEDGER_CMS_API_TOKEN || '').trim();
  const supabaseUrl = safeSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '');
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!apiToken || !supabaseUrl || !serviceKey) {
    return res.status(503).json({ error: 'Integration endpoint is not configured' });
  }
  if (!timingSafeBearerMatch(req.headers.authorization, apiToken)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const caseId = String(req.params.caseId || '').trim();
  if (!UUID_RE.test(caseId)) {
    return res.status(400).json({ error: 'Invalid case identifier format' });
  }

  try {
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/get_case_financial_summary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      },
      body: JSON.stringify({ p_case_id: caseId })
    });

    if (!rpcRes.ok) {
      return res.status(502).json({ error: 'Financial summary lookup unavailable' });
    }
    const data = await rpcRes.json();
    if (!data || data.linked !== true) {
      return res.json({
        source: 'brandex-client-ledger',
        linked: false,
        status: 'unknown',
        charges: null,
        received: null,
        due: null,
        freshness: new Date().toISOString()
      });
    }
    return res.json({
      source: 'brandex-client-ledger',
      linked: true,
      case_id: data.case_id,
      currency: data.currency || 'PKR',
      charges: data.charges,
      received: data.received,
      due: data.due,
      status: data.status,
      entry_count: data.entry_count,
      freshness: data.freshness
    });
  } catch (err) {
    console.error('Integration summary error:', err && err.message ? err.message : 'Unknown error');
    return res.status(502).json({ error: 'Financial summary lookup failed' });
  }
});

app.use(express.static(ROOT, {
  dotfiles: 'ignore',
  etag: true,
  lastModified: true,
  setHeaders: (res, filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.webp', '.ico', '.svg'].includes(ext)) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else if (['.js', '.css'].includes(ext)) {
      res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

app.use('/api', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).json({ error: 'Not found' });
});

app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.use((err, req, res, _next) => {
  console.error('Server error:', err && err.message ? err.message : 'Unknown error');
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Brandex Client Ledger server running at http://0.0.0.0:${PORT}`);
});

