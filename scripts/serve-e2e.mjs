import { createServer } from 'vite';

const server = await createServer({
  configFile: './vite.config.js',
  server: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true
  },
  plugins: [{
    name: 'coach-in-e2e-config',
    configureServer(viteServer) {
      viteServer.middlewares.use('/api/config', (_request, response) => {
        response.statusCode = 200;
        response.setHeader('content-type', 'application/json');
        response.setHeader('cache-control', 'no-store');
        response.end(JSON.stringify({
          supabaseUrl: 'https://coach-in-e2e.supabase.co',
          supabaseAnonKey: 'e2e-public-anon-key-for-tests-1234567890'
        }));
      });
    }
  }]
});

await server.listen();
