// Static fallback for non-Node hosts. When served by server.js, this path is
// intercepted dynamically to expose only public Supabase client config.
window.__BRANDEX_CONFIG__ = window.__BRANDEX_CONFIG__ || {};
