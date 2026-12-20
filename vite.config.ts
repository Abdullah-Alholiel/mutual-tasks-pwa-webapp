import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { execSync } from "node:child_process";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from 'vite-plugin-pwa';
import visualizer from 'rollup-plugin-visualizer';
import { sentryVitePlugin } from "@sentry/vite-plugin";

// https://vitejs.dev/config/
export default defineConfig(({ mode }): import("vite").UserConfig => {
  const env = loadEnv(mode, process.cwd(), '');
  const isProduction = mode === 'production';
  const isAnalyze = mode === 'analyze';

  // D-075: stamp the deployed commit into every build as dist/version.json so an
  // acceptance runner can verify it tested the deployed bundle, not another tree.
  // Gated to PAGES_BUILD so local dev builds don't write repo-root artifacts.
  // The commit is resolved HERE, at config time (reviewer IMPORTANT, run 77:
  // `define` is evaluated when the config object is built — a value set inside
  // the plugin's generateBundle would always arrive too late and the
  // __MOMENTUM_BUILD_COMMIT__ fallback in App.tsx would never be injected).
  let buildCommit = process.env.PAGES_BUILD_COMMIT?.trim() || '';
  if (!buildCommit) {
    try {
      buildCommit = execSync('git rev-parse --short HEAD', { cwd: process.cwd() })
        .toString()
        .trim();
    } catch {
      buildCommit = 'unknown';
    }
  }

  const commitStamp = () => ({
    name: 'momentum-version-stamp',
    apply: 'build' as const,
    generateBundle(this: import('vite').Rollup.PluginContext) {
      const commit = buildCommit;
      this.emitFile({
        type: 'asset' as const,
        fileName: 'version.json',
        source: JSON.stringify({
          commit,
          builtAt: new Date().toISOString(),
          pagesBuild: process.env.PAGES_BUILD ? true : false,
        }) + '\n',
      });
    },
  });

  return {
    envPrefix: ["VITE_", "ONESIGNAL_"],
    // D-106 item 3 / D-130 (run 76): build-commit global for the App.tsx
    // persisted-cache buster fallback when /version.json is unreachable
    // (offline / blocked fetch). A define, not import.meta.env — the pr-gate
    // secret gate bans non-static import.meta.env access. Computed at config
    // time so the define is never empty.
    define: buildCommit !== 'unknown'
      ? { __MOMENTUM_BUILD_COMMIT__: JSON.stringify(buildCommit) }
      : {},
    server: {
      host: "::",
      port: 8080,
      proxy: {
        // Proxy to local Netlify functions server (run with: netlify functions:serve --port 9999)
        '/.netlify/functions': {
          target: 'http://localhost:9999',
          changeOrigin: true,
          secure: false,
        },
        // Same /api/* shape the production Netlify redirects define (netlify.toml)
        '/api': {
          target: 'http://localhost:9999',
          changeOrigin: true,
          secure: false,
          rewrite: (p: string) => p.replace(/^\/api\//, '/.netlify/functions/'),
        }
      }
    },
    build: {
      target: 'esnext',
      minify: 'terser',
      // Cloudflare Pages builds (PAGES_BUILD=1) must not ship sourcemaps (plan A5);
      // Netlify keeps 'hidden' so Sentry symbolication keeps working.
      sourcemap: process.env.PAGES_BUILD ? false : (isProduction ? 'hidden' : true),
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks: (id) => {
            // React Core
            if (id.includes('react') && id.includes('react-dom')) {
              return 'react-vendor';
            }
            if (id.includes('react-router-dom')) {
              return 'router-vendor';
            }

            // Supabase
            if (id.includes('@supabase/supabase-js')) {
              return 'supabase-vendor';
            }

            // React Query
            if (id.includes('@tanstack/react-query') || id.includes('@tanstack/query-sync-storage-persister') || id.includes('@tanstack/react-query-persist-client')) {
              return 'query-vendor';
            }

            // UI Components (Radix UI)
            if (id.includes('@radix-ui')) {
              return 'ui-vendor';
            }

            // Charts
            if (id.includes('recharts')) {
              return 'charts-vendor';
            }

            // Animations
            if (id.includes('framer-motion')) {
              return 'animations-vendor';
            }

            // Utilities
            if (id.includes('date-fns')) {
              return 'utils-vendor';
            }
            if (id.includes('zod')) {
              return 'validation-vendor';
            }
            if (id.includes('clsx') || id.includes('tailwind-merge') || id.includes('class-variance-authority')) {
              return 'tailwind-vendor';
            }
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          entryFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
        },
      },
      terserOptions: {
        compress: {
          drop_console: isProduction,
          drop_debugger: isProduction,
          pure_funcs: isProduction ? ['console.log', 'console.info', 'console.debug'] : [],
        },
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        '@tanstack/react-query',
        '@supabase/supabase-js',
        'date-fns',
      ],
      exclude: ['vite-plugin-pwa'],
    },
    plugins: [
      sentryVitePlugin({
        authToken: process.env.SENTRY_AUTH_TOKEN,
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        telemetry: false,
      }),
      react(),
      mode === "development" && componentTagger(),
      isAnalyze && visualizer({
        open: true,
        gzipSize: true,
        brotliSize: true,
        filename: 'dist/bundle-analysis.html',
      }),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icons/icon-48x48.png', 'icons/icon-192x192.png', 'masked-icon.svg'],
        // Service worker only generated during production build, not dev
        devOptions: {
          enabled: false
        },
        manifest: {
          name: 'Momentum - Collaborative Tasks',
          short_name: 'Momentum',
          description: 'Collaborative habit and task tracking with friends',
          theme_color: '#F8FAFC',
          background_color: '#F7F9FC',
          display: 'standalone',
          orientation: 'portrait-primary',
          icons: [
            {
              src: '/icons/icon-192x192.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: '/icons/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png'
            },
            {
              src: '/icons/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable'
            }
          ],
          categories: ['productivity', 'social'],
          screenshots: [
            {
              src: '/screenshot-mobile.png',
              sizes: '390x844',
              type: 'image/png',
              form_factor: 'narrow'
            }
          ]
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: 'index.html',
          globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
          // Exclude OneSignal service worker files from workbox precaching
          globIgnores: ['**/OneSignalSDK*.js'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
                },
                cacheableResponse: {
                  statuses: [0, 200]
                }
              }
            }
          ]
        }
      })
    ].filter(Boolean).concat(commitStamp()) as import("vite").PluginOption[],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
