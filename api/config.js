export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let supabaseUrl = process.env.VITE_SUPABASE_URL;
  let supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;

  // Preview-only fallback for the isolated Coach In TEST project.
  // Never use this fallback in production; production must use its own Vercel env vars.
  if (process.env.VERCEL_ENV === 'preview' && (!supabaseUrl || !supabaseAnonKey)) {
    supabaseUrl = 'https://whyylgiscrpqoahdzdkv.supabase.co';
    supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndoeXlsZ2lzY3JwcW9haGR6ZGt2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0ODQwOTYsImV4cCI6MjExMDA2MDA5Nn0.rbuciR2C_U595qSz7HUDGr0BiStSaOWgZhQ7HO6P7RY';
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).json({ error: 'Configuration Supabase indisponible.' });
  }

  res.setHeader('Cache-Control', 'no-store, max-age=0');
  return res.status(200).json({ supabaseUrl, supabaseAnonKey });
}
