import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserToolbar } from './components/BrowserToolbar';
import { DeployGuideView } from './components/DeployGuideView';
import { Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { ProxyViewport } from './components/ProxyViewport';
import { StartScreen } from './components/StartScreen';
import {
  buildProxyEndpointUrl,
  extractHtmlTitle,
  getHostname,
  isSafeHttpUrl,
  normalizeUserUrl,
} from './lib/urlUtils';
import type {
  AppSection,
  BookmarkEntry,
  HistoryEntry,
  LoadedPage,
  ProxyErrorState,
  ViewportMode,
} from './types';

const HISTORY_KEY = 'relay_history_v1';
const BOOKMARKS_KEY = 'relay_bookmarks_v1';
const THEME_KEY = 'relay_theme_v1';
const MAX_HISTORY_ITEMS = 100;

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return false;
  });

  const [activeSection, setActiveSection] = useState<AppSection>('browser');
  const [addressInput, setAddressInput] = useState('');
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadStoredJson<HistoryEntry[]>(HISTORY_KEY, []));
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(() =>
    loadStoredJson<BookmarkEntry[]>(BOOKMARKS_KEY, []),
  );

  // Browser tab navigation stack (Back / Forward)
  const [navStack, setNavStack] = useState<string[]>([]);
  const [navIndex, setNavIndex] = useState<number>(-1);

  const [loading, setLoading] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState('');
  const [currentPage, setCurrentPage] = useState<LoadedPage | null>(null);
  const [error, setError] = useState<ProxyErrorState | null>(null);
  const [viewportMode, setViewportMode] = useState<ViewportMode>('page');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const navStackRef = useRef<string[]>([]);
  const navIndexRef = useRef<number>(-1);

  // Sync Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem(THEME_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem(THEME_KEY, 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // ignore quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore quota errors
    }
  }, [bookmarks]);

  const releaseObjectUrl = useCallback(() => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      releaseObjectUrl();
    };
  }, [releaseObjectUrl]);

  const fetchViaProxy = useCallback(
    async (targetUrl: string, pushToStack: boolean) => {
      if (!isSafeHttpUrl(targetUrl)) {
        setError({
          url: targetUrl,
          message: 'Only valid http:// and https:// web addresses can be loaded.',
        });
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setActiveSection('browser');
      setAddressInput(targetUrl);
      setLoading(true);
      setLoadingUrl(targetUrl);
      setError(null);

      if (pushToStack) {
        const nextStack = navStackRef.current.slice(0, navIndexRef.current + 1);
        nextStack.push(targetUrl);
        navStackRef.current = nextStack;
        navIndexRef.current = nextStack.length - 1;
        setNavStack(nextStack);
        setNavIndex(nextStack.length - 1);
      }

      const startedAt = performance.now();
      try {
        const res = await fetch(buildProxyEndpointUrl(targetUrl), {
          method: 'GET',
          signal: controller.signal,
        });

        const clientElapsed = Math.round(performance.now() - startedAt);
        const serverLatency = Number(res.headers.get('X-Proxy-Latency-Ms') || clientElapsed);
        const rawCt = (res.headers.get('X-Proxy-Content-Type') || res.headers.get('content-type') || 'text/plain')
          .split(';')[0]
          .trim()
          .toLowerCase();
        const finalUrl = res.headers.get('X-Proxy-Final-Url') || targetUrl;

        if (!res.ok && rawCt === 'application/json') {
          let message = `Unable to reach this site (status ${res.status}).`;
          try {
            const payload = (await res.json()) as { error?: string };
            if (payload?.error) message = payload.error;
          } catch {
            // keep default error text
          }
          setCurrentPage(null);
          releaseObjectUrl();
          setError({ url: targetUrl, status: res.status, message });
          return;
        }

        if (rawCt.startsWith('image/')) {
          const blob = await res.blob();
          const bytes = Number(res.headers.get('X-Proxy-Bytes') || blob.size);
          releaseObjectUrl();
          const objectUrl = URL.createObjectURL(blob);
          activeObjectUrlRef.current = objectUrl;
          const title = getHostname(finalUrl);
          const loaded: LoadedPage = {
            requestedUrl: targetUrl,
            finalUrl,
            title,
            status: res.status,
            latencyMs: serverLatency,
            bytes,
            contentType: rawCt,
            kind: 'image',
            imageObjectUrl: objectUrl,
          };
          setCurrentPage(loaded);
          setAddressInput(finalUrl);
          setViewportMode('page');
          setHistory((prev) =>
            [
              {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                url: finalUrl,
                title,
                visitedAt: Date.now(),
                status: res.status,
                latencyMs: serverLatency,
                bytes,
                contentType: rawCt,
              },
              ...prev,
            ].slice(0, MAX_HISTORY_ITEMS),
          );
          return;
        }

        const text = await res.text();
        const bytes = Number(res.headers.get('X-Proxy-Bytes') || new TextEncoder().encode(text).byteLength);
        const isHtml = rawCt.includes('html') || /^\s*<!doctype html/i.test(text) || /^\s*<html/i.test(text);
        releaseObjectUrl();

        if (isHtml) {
          const title = extractHtmlTitle(text, finalUrl);
          setCurrentPage({
            requestedUrl: targetUrl,
            finalUrl,
            title,
            status: res.status,
            latencyMs: serverLatency,
            bytes,
            contentType: rawCt || 'text/html',
            kind: 'html',
            html: text,
          });
          setAddressInput(finalUrl);
          setViewportMode((prev) => (prev === 'reader' ? 'reader' : 'page'));
          setHistory((prev) =>
            [
              {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                url: finalUrl,
                title,
                visitedAt: Date.now(),
                status: res.status,
                latencyMs: serverLatency,
                bytes,
                contentType: rawCt || 'text/html',
              },
              ...prev,
            ].slice(0, MAX_HISTORY_ITEMS),
          );
        } else {
          const title = getHostname(finalUrl);
          setCurrentPage({
            requestedUrl: targetUrl,
            finalUrl,
            title,
            status: res.status,
            latencyMs: serverLatency,
            bytes,
            contentType: rawCt,
            kind: 'text',
            text,
          });
          setAddressInput(finalUrl);
          setViewportMode('source');
          setHistory((prev) =>
            [
              {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                url: finalUrl,
                title,
                visitedAt: Date.now(),
                status: res.status,
                latencyMs: serverLatency,
                bytes,
                contentType: rawCt,
              },
              ...prev,
            ].slice(0, MAX_HISTORY_ITEMS),
          );
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        setCurrentPage(null);
        releaseObjectUrl();
        setError({
          url: targetUrl,
          message:
            err instanceof Error
              ? err.message
              : 'Network error while connecting to the proxy endpoint.',
        });
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [releaseObjectUrl],
  );

  // Listen for navigation events posted from the isolated iframe bridge
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (!data || data.type !== 'relay:navigate' || typeof data.url !== 'string') {
        return;
      }
      if (!isSafeHttpUrl(data.url)) {
        return;
      }
      void fetchViaProxy(data.url, true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [fetchViaProxy]);

  const handleSubmitAddress = (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeUserUrl(addressInput);
    if (!normalized) {
      setError({
        url: addressInput.trim() || 'invalid address',
        message: 'Please enter a valid http:// or https:// website address or search term.',
      });
      setActiveSection('browser');
      return;
    }
    void fetchViaProxy(normalized, true);
  };

  const handleBack = () => {
    if (navIndexRef.current <= 0) return;
    const nextIdx = navIndexRef.current - 1;
    navIndexRef.current = nextIdx;
    setNavIndex(nextIdx);
    void fetchViaProxy(navStackRef.current[nextIdx], false);
  };

  const handleForward = () => {
    if (navIndexRef.current >= navStackRef.current.length - 1) return;
    const nextIdx = navIndexRef.current + 1;
    navIndexRef.current = nextIdx;
    setNavIndex(nextIdx);
    void fetchViaProxy(navStackRef.current[nextIdx], false);
  };

  const handleReload = () => {
    const target = currentPage?.finalUrl || error?.url || navStackRef.current[navIndexRef.current];
    if (target) {
      void fetchViaProxy(target, false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setLoading(false);
  };

  const handleGoHome = () => {
    abortRef.current?.abort();
    releaseObjectUrl();
    setActiveSection('browser');
    setCurrentPage(null);
    setError(null);
    setLoading(false);
    setAddressInput('');
  };

  const handleToggleBookmark = (url: string, title: string) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.url === url);
      if (exists) {
        return prev.filter((b) => b.url !== url);
      }
      return [{ url, title: title || getHostname(url), addedAt: Date.now() }, ...prev];
    });
  };

  const isCurrentBookmarked = currentPage
    ? bookmarks.some((b) => b.url === currentPage.finalUrl)
    : false;

  const sessionStats = useMemo(() => {
    const totalBytes = history.reduce((sum, item) => sum + (item.bytes || 0), 0);
    const validLatencies = history.filter((h) => h.latencyMs > 0);
    const avgLatencyMs =
      validLatencies.length > 0
        ? Math.round(validLatencies.reduce((sum, h) => sum + h.latencyMs, 0) / validLatencies.length)
        : 0;
    return {
      pagesVisited: history.length,
      totalBytes,
      avgLatencyMs,
    };
  }, [history]);

  const showViewport = Boolean(currentPage || loading || error);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] dark:bg-[#0B0E14] text-[#0F172A] dark:text-[#F1F5F9]">
      <Header
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onGoHome={handleGoHome}
        historyCount={history.length}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
      />

      {activeSection === 'browser' && (
        <div className="flex-1 flex flex-col">
          {showViewport && (
            <BrowserToolbar
              addressInput={addressInput}
              onAddressChange={setAddressInput}
              onSubmit={handleSubmitAddress}
              canGoBack={navIndex > 0}
              canGoForward={navIndex >= 0 && navIndex < navStack.length - 1}
              onBack={handleBack}
              onForward={handleForward}
              onReload={handleReload}
              onHome={handleGoHome}
              onCancel={handleCancel}
              loading={loading}
              page={currentPage}
              viewportMode={viewportMode}
              onViewportModeChange={setViewportMode}
              isBookmarked={isCurrentBookmarked}
              onToggleBookmark={() => {
                if (currentPage) {
                  handleToggleBookmark(currentPage.finalUrl, currentPage.title);
                }
              }}
            />
          )}

          {showViewport ? (
            <ProxyViewport
              iframeRef={iframeRef}
              loading={loading}
              loadingUrl={loadingUrl}
              page={currentPage}
              error={error}
              viewportMode={viewportMode}
              onViewportModeChange={setViewportMode}
              onNavigate={(url) => void fetchViaProxy(url, true)}
              onRetry={handleReload}
              onGoHome={handleGoHome}
              onCancel={handleCancel}
            />
          ) : (
            <StartScreen
              addressInput={addressInput}
              onAddressChange={setAddressInput}
              onSubmit={handleSubmitAddress}
              onVisitUrl={(url) => void fetchViaProxy(url, true)}
              bookmarks={bookmarks}
              pagesVisited={sessionStats.pagesVisited}
              totalBytes={sessionStats.totalBytes}
              avgLatencyMs={sessionStats.avgLatencyMs}
              onOpenDeployGuide={() => setActiveSection('deploy')}
            />
          )}
        </div>
      )}

      {activeSection === 'history' && (
        <HistoryView
          history={history}
          bookmarks={bookmarks}
          onVisitUrl={(url) => void fetchViaProxy(url, true)}
          onToggleBookmark={handleToggleBookmark}
          onRemoveHistoryItem={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
          onClearHistory={() => setHistory([])}
        />
      )}

      {activeSection === 'deploy' && <DeployGuideView />}
    </div>
  );
}
