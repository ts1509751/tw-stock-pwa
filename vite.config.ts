import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import stocksHandler from './api/stocks.js';
import quotesHandler from './api/quotes.js';
import historyHandler from './api/history.js';

function localVercelApiPlugin(): Plugin {
  const mountApi = (middlewares: {
    use: (
      fn: (
        req: import('http').IncomingMessage,
        res: import('http').ServerResponse,
        next: () => void
      ) => void
    ) => void;
  }) => {
    middlewares.use(async (req, res, next) => {
      const rawUrl = req.url || '';
      if (rawUrl.startsWith('/api/stocks')) {
        await stocksHandler(req, res);
        return;
      }
      if (rawUrl.startsWith('/api/quotes')) {
        await quotesHandler(req, res);
        return;
      }
      if (rawUrl.startsWith('/api/history')) {
        await historyHandler(req, res);
        return;
      }
      next();
    });
  };

  return {
    name: 'local-vercel-api-proxy',
    configureServer(server) {
      mountApi(server.middlewares);
    },
    configurePreviewServer(server) {
      mountApi(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    localVercelApiPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: '台股即時看盤',
        short_name: '台股看盤',
        description: '免登入台灣股市即時看盤 PWA，支援上市上櫃自選股、K 線與 MA/KD/RSI 技術指標',
        lang: 'zh-Hant-TW',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b0e14',
        theme_color: '#0b0e14',
        categories: ['finance', 'utilities'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^\/api\/stocks/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'twstock-catalog-cache',
              expiration: {
                maxEntries: 5,
                maxAgeSeconds: 60 * 60 * 24,
              },
            },
          },
          {
            urlPattern: /^\/api\/history/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'twstock-history-cache',
              networkTimeoutSeconds: 6,
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24,
              },
            },
          },
        ],
      },
    }),
  ],
});
