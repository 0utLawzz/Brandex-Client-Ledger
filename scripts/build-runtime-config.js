// Generate browser-safe runtime config during Vercel's static build.
// This file reads only the public Supabase URL and publishable/anon key.
const fs = require('node:fs');

const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const anon = String(process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const expectedRef = 'addiipgeoqdgrjbgytta';
const expectedOrigin = 'https://' + expectedRef + '.supabase.co';

let origin;
try {
  const parsed = new URL(url);
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') throw new Error();
  origin = parsed.origin;
} catch {
  throw new Error('Invalid or missing Ledger SUPABASE_URL.');
}
if (origin !== expectedOrigin) throw new Error('SUPABASE_URL does not point to the Ledger project.');

if (!anon.startsWith('sb_publishable_')) {
  let claims;
  try {
    claims = JSON.parse(Buffer.from(anon.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    throw new Error('Missing or invalid public SUPABASE_ANON_KEY.');
  }
  if (claims.role !== 'anon' || claims.ref !== expectedRef) {
    throw new Error('SUPABASE_ANON_KEY must be an anon key for the Ledger project.');
  }
}
// Publish only files actually used by the browser, never repository SQL, docs,
// server code, or unused asset subfolders. Vercel is a static deployment.
const path = require('node:path');
const output = path.resolve('dist');
fs.mkdirSync(output, { recursive: true });
const publicFiles = [
  'index.html','app.js','gaps.js','gaps-print.js','assets.js','brand-patch.js',
  'ui-interactions.js','feedback.js','google-drive-config.js','workflow-updates.js',
  'office-panel.js','phase2.js','styles.css','variation2.css','office-light.css',
  'office-panel.css','phase2.css','workflow-updates.css','ui-enhancements.css','ledger-report-columns.css','brandex-shared.css','favicon.ico',
  'assets/brandex-favicon-20261003.png','assets/brandex-logo-12.png',
  'assets/brandex-logo-15.png','assets/brandex-social-preview-20261003.png',
  'assets/favicon.png','assets/logo-lockup.png','assets/logo-mark.png',
  'assets/brandex-app-icon-06-v21.png','assets/brandex-favicon-06-v21.png','assets/brandex-apple-06-v21.png',
  'assets/brandex-mark-04-source.png','assets/brandex-mark-12-source.png',
  'assets/brandex-wordmark-approved-20261226.png'
];
for (const file of publicFiles) {
  if (!fs.existsSync(file)) continue;
  const target = path.join(output,file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(file,target);
}
fs.writeFileSync(path.join(output,'runtime-config.js'), 'window.__BRANDEX_CONFIG__ = ' + JSON.stringify({
  supabaseUrl: origin,
  supabaseAnon: anon
}) + ';\n', 'utf8');
console.log('Ledger public runtime configuration and allowlisted static files generated.');
