import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Vite 构建配置
 * - 严格按模块分包（maplibre-gl、world-atlas、framer-motion 独立分包）
 * - 访问 /#/sos 极简生存通道时，不会加载任何 MapLibre 3D/2D 引擎与动效重包
 * - 配置 Workbox 预缓存静态资源与 public/data/*.json，支持离线访问
 */
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // 由客户端安全检测 isSecureContext 后手动注册，避免 HTTP IP 环境报错
      manifest: false, // 使用 public/manifest.json
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,svg,png,json,webmanifest}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/data\/meta\.json$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'lifeline-meta-cache',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24,
              },
            },
          },
          {
            urlPattern: /\/data\/.*\.(json|bin)$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'lifeline-data-cache',
              expiration: {
                maxEntries: 24,
                maxAgeSeconds: 60 * 60 * 24 * 14,
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1300,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl')) {
            return 'maplibre-vendor';
          }
          if (id.includes('node_modules/world-atlas') || id.includes('node_modules/topojson-client')) {
            return 'geo-vendor';
          }
          if (id.includes('node_modules/framer-motion')) {
            return 'motion-vendor';
          }
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
