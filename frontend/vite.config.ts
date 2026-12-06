import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.SUNOGUARD_DEV_API_TARGET || 'http://127.0.0.1:8000';
  const proxyApiKey = env.SUNOGUARD_PROXY_API_KEY || 'dev-local-api-key';

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      port: 5173,
      host: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              if (proxyApiKey) {
                proxyReq.setHeader('X-API-Key', proxyApiKey);
              }
            });
            proxy.on('error', (_err, _req, res) => {
              if ('writeHead' in res && !res.headersSent) {
                res.writeHead(503, { 'Content-Type': 'application/json' });
                res.end(
                  JSON.stringify({
                    detail: `Backend API unreachable at ${apiTarget}. Start FastAPI on port 8000.`,
                  })
                );
              }
            });
          },
        },
      },
    },
  };
});
