/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
/// <reference types="vite-plugin-pwa/react" />

// D-106 item 3 / D-130 (run 76/77): build-commit global injected by the vite
// `define` in vite.config.ts (persisted-cache buster fallback when
// /version.json is unreachable). Declared optional: dev builds may omit it.
declare const __MOMENTUM_BUILD_COMMIT__: string | undefined;

