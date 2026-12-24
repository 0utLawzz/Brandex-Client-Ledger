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
fs.writeFileSync('runtime-config.js', 'window.__BRANDEX_CONFIG__ = ' + JSON.stringify({
  supabaseUrl: origin,
  supabaseAnon: anon
}) + ';\n', 'utf8');
console.log('Ledger public runtime configuration generated.');
