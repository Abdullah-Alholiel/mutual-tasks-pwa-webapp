
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, onlineManager } from "@tanstack/react-query";
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { lazy, Suspense } from "react";
import Landing from "../features/landing/Landing";
import { ToastTest } from "../../tests/toasts/ToastTest";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import { AuthProvider } from "@/features/auth/AuthContext";
import { ThemeProvider } from "@/lib/ThemeContext";
import { usePWAUpdate } from "@/hooks/usePWAUpdate";
import { AppLayout } from "../layout/AppLayout";
import { DataIntegrityGuard } from "@/components/DataIntegrityGuard";
import { GlobalErrorBoundary } from "@/components/ui/GlobalErrorBoundary";
import { PWAUpdateBanner } from "@/components/PWAUpdateBanner";
import { useEffect } from "react";
import { scheduleOneSignalInit } from "@/lib/onesignal/oneSignalService";
import { PERFORMANCE_CONFIG } from "@/config/appConfig";
import { initializeSentry } from "@/lib/sentry";
import { PageErrorBoundary } from "@/components/ui/error-boundary";

/**
 * Route-level code splitting (D-098): each page is its own chunk, loaded on
 * demand. The signed-out landing (/) no longer pays for the signed-in app
 * tree. Providers, the auth/session layer, the tab shell wrapper and the
 * task modal stay eager (they are needed on every route or on first paint).
 */
const Auth = lazy(() => import("../features/auth/Auth"));
const LegalPage = lazy(() => import("../features/pages/LegalPage"));
const ProjectDetail = lazy(() => import("../features/projects/ProjectDetail"));
const FriendProfile = lazy(() => import("../features/friends/pages/FriendProfile"));
const Premium = lazy(() => import("../features/pages/Premium"));
const NotFound = lazy(() => import("../features/pages/NotFound"));
// MainTabsShell is a named export; adapt it for React.lazy.
const MainTabsShell = lazy(() =>
  import("../layout/MainTabsShell").then((m) => ({ default: m.MainTabsShell }))
);
/**
 * OneSignal Initializer - runs once on app load
 * Placed inside AuthProvider to ensure user context is available
 */
function OneSignalInitializer() {
  useEffect(() => {
    // Load OneSignal AFTER first paint / idle (D-024): a hanging or blocked
    // cdn.onesignal.com must never delay or blank the app. scheduleOneSignalInit
    // is timeout-bounded and resolves even when the CDN never answers.
    scheduleOneSignalInit();
  }, []);

  return null;
}


import { GlobalTaskViewModal } from "./GlobalTaskViewModal";
import { TaskViewModalProvider } from "@/features/tasks";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst', // Try cache first, retry on reconnect
      staleTime: PERFORMANCE_CONFIG.CACHING.TASK_DATA_STALE_TIME, // 0 seconds - INSTANT REFRESH on realtime
      gcTime: PERFORMANCE_CONFIG.CACHING.TASK_DATA_GC_TIME,
      refetchOnWindowFocus: true, // Refetch when user returns to tab
      refetchOnMount: true, // Refetch when component mounts
      refetchOnReconnect: true, // Refetch on network reconnect
      retry: 3,
    },
    mutations: {
      networkMode: 'offlineFirst', // Queue mutations when offline
      retry: 3,
    },
  },
});

// D-106 item 3 / D-130 (run 76): persisted-cache buster.
// The persisted React Query cache carried NO buster, so a cache written by an
// older bundle survived deploys and was re-hydrated by the new one against
// different query shapes — the run-54 due-today crash class. version.json is
// stamped with the build commit into every deploy (D-075); using it as the
// buster invalidates the persisted cache on EVERY deploy, so a post-promote
// first visit always starts from a fresh cache.
let buildBuster: string | undefined;
try {
  // Timeout guard (reviewer IMPORTANT, run 77): a hanging /version.json must
  // never delay first paint — race the fetch against a 2s cap like the
  // OneSignal loader (D-029/L4 pattern). The timer is cleared whichever side
  // wins (reviewer MINOR: no leaked handle).
  let timer: ReturnType<typeof setTimeout> | undefined;
  const res = await Promise.race([
    fetch('/version.json', { cache: 'no-store' }),
    new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new Error('version.json timeout')), 2000);
    }),
  ]).finally(() => clearTimeout(timer)) as Response;
  if (res.ok) {
    const v = await res.json();
    if (typeof v.commit === 'string' && v.commit) buildBuster = v.commit;
  }
} catch { /* offline / blocked / slow fetch — fall through to the undefined buster */ }
if (!buildBuster) {
  // Last-resort static build-time define (injected by vite.config.ts below) so
  // the buster still changes per build even when version.json is unreachable.
  // A bare-identifier define read (reviewer IMPORTANT, run 77: esbuild `define`
  // substitutes bare identifiers only — a `window.__…` property access is
  // never replaced). NOT import.meta.env — the pr-gate secret gate bans
  // non-static import.meta.env access (inlines the whole env object).
  buildBuster =
    typeof __MOMENTUM_BUILD_COMMIT__ !== 'undefined'
      ? __MOMENTUM_BUILD_COMMIT__
      : undefined;
}

const persister = createSyncStoragePersister({
  storage: window.localStorage,
});

// Setup online manager for offline support
onlineManager.setEventListener((setOnline) => {
  return typeof window !== 'undefined'
    ? (() => {
      const handleOnline = () => setOnline(true);
      const handleOffline = () => setOnline(false);

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    })()
    : undefined;
});

const App = () => {
  // Initialize Sentry on app mount
  useEffect(() => {
    initializeSentry();
  }, []);

  const { needRefresh, forceUpdate } = usePWAUpdate();

  return (
    <GlobalErrorBoundary>
      <ThemeProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister,
            buster: buildBuster ?? 'no-buster',
            dehydrateOptions: {
              shouldDehydrateQuery: (query) => {
                const queryKey = query.queryKey;
                // CRITICAL: Never persist task data - always fetch from DB
                const keyStr = JSON.stringify(queryKey).toLowerCase();
                if (keyStr.includes('task')) {
                  return false; // Tasks must always come from database
                }
                // Exclude session queries from persistence
                return queryKey[0] !== 'session_v2';
              },
            },
          }}
        >
          {/* AuthProvider must be inside QueryClientProvider for useQueryClient access */}
          <AuthProvider>
            {/* Initialize OneSignal push notifications */}
            <OneSignalInitializer />
            <DataIntegrityGuard>
              <TooltipProvider>

                <Sonner />
                {needRefresh && (
                  <PWAUpdateBanner
                    onRefresh={forceUpdate}
                    onDismiss={() => {/* User can ignore - state will update on next check */ }}
                  />
                )}
                <BrowserRouter
                  future={{
                    v7_startTransition: true,
                    v7_relativeSplatPath: true,
                  }}
                >
                  <TaskViewModalProvider>
                    <GlobalTaskViewModal />
                    {/* Chunk loading fallback: routes are lazy (D-098). Blank-height
                        keeps the settled layout stable; route boundaries already own
                        their error states. */}
                    <Suspense fallback={<div style={{ minHeight: "60vh" }} />}>
                    <Routes>
                      {/* Public routes - no authentication required */}
                      <Route path="/" element={<Landing><AppLayout><PageErrorBoundary><MainTabsShell /></PageErrorBoundary></AppLayout></Landing>} />
                      <Route path="/auth" element={<Auth />} />
                      <Route path="/auth/verify" element={<Auth />} />
                      <Route path="/privacy" element={<LegalPage kind="privacy" />} />
                      <Route path="/terms" element={<LegalPage kind="terms" />} />

                      {/* Test routes - accessible in development only (prod builds
                          tree-shake the tests/ import; the route answers 404 in prod). */}
                      {import.meta.env.DEV && (
                        <Route path="/test/toasts" element={<Suspense fallback={null}><ToastTest /></Suspense>} />
                      )}

                      <Route
                        element={
                          <ProtectedRoute>
                            <AppLayout />
                          </ProtectedRoute>
                        }
                      >
                        <Route path="/projects" element={<PageErrorBoundary><MainTabsShell /></PageErrorBoundary>} />
                        <Route path="/friends" element={<PageErrorBoundary><MainTabsShell /></PageErrorBoundary>} />
                        <Route path="/profile" element={<PageErrorBoundary><MainTabsShell /></PageErrorBoundary>} />
                        <Route path="/projects/:id" element={<PageErrorBoundary><ProjectDetail /></PageErrorBoundary>} />
                        <Route path="/friends/:id" element={<PageErrorBoundary><FriendProfile /></PageErrorBoundary>} />
                        <Route path="/premium" element={<PageErrorBoundary><Premium /></PageErrorBoundary>} />
                      </Route>

                      {/* Catch-all route - not protected (404 page) */}
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                    </Suspense>
                  </TaskViewModalProvider>
                </BrowserRouter>
              </TooltipProvider>
            </DataIntegrityGuard>
          </AuthProvider>
        </PersistQueryClientProvider>
      </ThemeProvider>
    </GlobalErrorBoundary>
  );
};

export default App;
