import { env } from 'node:process';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

const commitSha = (
  env.VERCEL_GIT_COMMIT_SHA ||
  env.GITHUB_SHA ||
  env.CF_PAGES_COMMIT_SHA ||
  env.WORKERS_CI_COMMIT_SHA ||
  env.COMMIT_REF ||
  ''
).slice(0, 10);

const buildTimestamp = Date.now().toString(36);
const buildId = commitSha ? `${commitSha}-${buildTimestamp}` : `build-${buildTimestamp}`;
const builtAt = new Date().toISOString();

function appVersionPlugin(): Plugin {
  return {
    name: 'app-version-manifest',
    transformIndexHtml(html) {
      return html.replace(
        '</head>',
        `    <meta name="app-build-id" content="${buildId}" />\n  </head>`,
      );
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] === '/version.json') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
          res.end(JSON.stringify({ buildId, builtAt }));
          return;
        }
        next();
      });
    },
    generateBundle() {
      // Emit version.json only for the client bundle when building with @cloudflare/vite-plugin
      const envName = (this as unknown as { environment?: { name?: string } }).environment?.name;
      if (envName && envName !== 'client') {
        return;
      }
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId, builtAt }, null, 2),
      });
    },
  };
}

export default defineConfig({
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [react(), tailwindcss(), cloudflare(), appVersionPlugin()],
  build: {
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
