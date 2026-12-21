export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let supabaseUrl = process.env.VITE_SUPABASE_URL;
  let supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;

  // Isolated Preview fallback: Coach In TEST project only.
  // Production always uses its explicitly configured Vercel environment variables.
  if (process.env.VERCEL_ENV === 'preview' && (!supabaseUrl || !supabaseAnonKey)) {
    supabaseUrl = 'https://hniguulywwoakfqfxgrh.supabase.co';
    supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhuaWd1dWx5d3dvYWtmcWZ4Z3JoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyMjEzMDEsImV4cCI6MjEwOTc5NzMwMX0.tZ3GPJJ3SRJGvs3wWDxp6e4UlUAR5gINnY7xDnqB1Tc';
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).json({ error: 'Configuration Supabase indisponible.' });
  }

  res.setHeader('Cache-Control', 'no-store, max-age=0');
  return res.status(200).json({ supabaseUrl, supabaseAnonKey });
}
