/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // مسار نسبي حتى يعمل التطبيق من أي استضافة أو مجلد فرعي
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'سكينة',
        short_name: 'سكينة',
        description: 'مواقيت الصلاة، والقرآن الكريم، واتجاه القبلة، وأذكار الصباح والمساء، وأدعية من صحيح البخاري.',
        lang: 'ar',
        dir: 'rtl',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#34407A',
        background_color: '#FAFAF7',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // كل شيء يُحفظ على الجهاز: القرآن والأذكار والأحاديث والخطوط وأصوات التنبيه تعمل بدون إنترنت
        globPatterns: ['**/*.{js,css,html,json,svg,png,ico,woff2,mp3}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // إشعارات الأذان من خادم سكينة والتطبيق مغلق (public/push-sw.js)
        importScripts: ['push-sw.js'],
        // صفحة رابط البايو /go تُخدم كما هي ولا يستبدلها التطبيق (حتى لمن زار الموقع من قبل)
        navigateFallbackDenylist: [/^\/go(\/|$)/],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
