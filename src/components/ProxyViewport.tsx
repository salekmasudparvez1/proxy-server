import { AlertCircle, Check, Copy, ExternalLink, RotateCw } from 'lucide-react';
import { type RefObject, useMemo, useState } from 'react';
import { extractReaderDocument, getHostname, isSafeHttpUrl } from '../lib/urlUtils';
import type { LoadedPage, ProxyErrorState, ViewportMode } from '../types';

interface ProxyViewportProps {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  loading: boolean;
  loadingUrl: string;
  page: LoadedPage | null;
  error: ProxyErrorState | null;
  viewportMode: ViewportMode;
  onViewportModeChange: (mode: ViewportMode) => void;
  onNavigate: (url: string) => void;
  onRetry: () => void;
  onGoHome: () => void;
  onCancel: () => void;
}

export function ProxyViewport({
  iframeRef,
  loading,
  loadingUrl,
  page,
  error,
  viewportMode,
  onViewportModeChange,
  onNavigate,
  onRetry,
  onGoHome,
  onCancel,
}: ProxyViewportProps) {
  const [copiedSource, setCopiedSource] = useState(false);

  const readerDoc = useMemo(() => {
    if (!page || page.kind !== 'html' || !page.html || viewportMode !== 'reader') {
      return null;
    }
    return extractReaderDocument(page.html, page.finalUrl);
  }, [page, viewportMode]);

  const handleCopySource = async () => {
    const content = page?.kind === 'html' ? page.html : page?.text;
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedSource(true);
      setTimeout(() => setCopiedSource(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  if (error) {
    const safeUrl = isSafeHttpUrl(error.url) ? error.url : null;
    return (
      <div className="max-w-xl mx-auto px-6 py-20">
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721] p-7">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[#B91C1C] dark:text-[#F87171] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Could not load {getHostname(error.url)}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">{error.message}</p>
              <div className="mt-3 text-xs font-mono text-[#64748B] dark:text-[#94A3B8] break-all">
                {error.status ? `Status ${error.status} · ` : ''}
                {error.url}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-2 h-9 px-4 text-sm font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={onGoHome}
                  className="inline-flex items-center h-9 px-4 text-sm font-medium rounded-md border border-[#E4E7EC] dark:border-[#232A38] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8F9FB] dark:hover:bg-[#1E2534] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  Back to Start
                </button>
                {safeUrl && (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] transition-colors"
                  >
                    Open directly
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex-1 flex flex-col min-h-[calc(100vh-132px)] bg-white dark:bg-[#0B0E14]">
      {/* Slim loading overlay bar */}
      {loading && (
        <div
          aria-live="polite"
          className="absolute inset-x-0 top-0 z-20 flex flex-col"
        >
          <div className="h-[2px] w-full bg-[#E4E7EC] dark:bg-[#232A38] overflow-hidden">
            <div className="h-full w-1/3 bg-[#1D4ED8] dark:bg-[#3B82F6] animate-[pulse_1s_ease-in-out_infinite]" />
          </div>
          {!page && (
            <div className="max-w-md mx-auto mt-24 px-6 text-center">
              <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Fetching {getHostname(loadingUrl)}
              </p>
              <p className="mt-1.5 text-xs font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
                via /api/proxy
              </p>
              <button
                type="button"
                onClick={onCancel}
                className="mt-5 h-9 px-4 text-xs font-medium rounded-md border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8F9FB] dark:hover:bg-[#1E2534] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active HTML Page — isolated sandboxed iframe WITHOUT allow-same-origin */}
      {page && page.kind === 'html' && viewportMode === 'page' && (
        <iframe
          ref={iframeRef}
          title={page.title || getHostname(page.finalUrl)}
          srcDoc={page.html || ''}
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          className={`w-full flex-1 min-h-[calc(100vh-148px)] border-0 bg-white transition-opacity duration-150 ${
            loading ? 'opacity-60' : 'opacity-100'
          }`}
        />
      )}

      {/* Reader Mode — rendered purely as React nodes (never raw HTML injection) */}
      {page && page.kind === 'html' && viewportMode === 'reader' && readerDoc && (
        <article className="max-w-[72ch] w-full mx-auto px-5 sm:px-8 py-12 text-[#0F172A] dark:text-[#E2E8F0]">
          <div className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8]">{readerDoc.hostname}</div>
          <h1 className="mt-2 text-3xl sm:text-[2.1rem] leading-tight font-bold tracking-tight [text-wrap:balance]">
            {readerDoc.title}
          </h1>

          <div className="mt-8 space-y-5 text-[16px] leading-[1.75] text-[#1E293B] dark:text-[#CBD5E1]">
            {readerDoc.blocks.map((block, index) => {
              if (block.type === 'heading') {
                return (
                  <h2
                    key={index}
                    className={`font-semibold text-[#0F172A] dark:text-[#F1F5F9] pt-4 ${
                      block.level === 3 ? 'text-lg' : 'text-xl'
                    }`}
                  >
                    {block.text}
                  </h2>
                );
              }
              if (block.type === 'quote') {
                return (
                  <blockquote
                    key={index}
                    className="py-3 px-4 rounded-md bg-[#F8F9FB] dark:bg-[#121721] border border-[#E4E7EC] dark:border-[#232A38] italic text-[#475569] dark:text-[#94A3B8]"
                  >
                    {block.text}
                  </blockquote>
                );
              }
              if (block.type === 'list' && block.items) {
                return (
                  <ul key={index} className="list-disc pl-6 space-y-1.5">
                    {block.items.map((item, liIndex) => (
                      <li key={liIndex}>{item}</li>
                    ))}
                  </ul>
                );
              }
              return <p key={index}>{block.text}</p>;
            })}
          </div>

          {readerDoc.links.length > 0 && (
            <section className="mt-12 pt-6 border-t border-[#E4E7EC] dark:border-[#232A38]">
              <h3 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">Links on this page</h3>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {readerDoc.links.map((link, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onNavigate(link.url)}
                    className="text-left text-sm text-[#1D4ED8] dark:text-[#60A5FA] hover:underline truncate cursor-pointer py-1"
                  >
                    {link.text}
                  </button>
                ))}
              </div>
            </section>
          )}
        </article>
      )}

      {/* Source / Text / JSON Viewer */}
      {page && (viewportMode === 'source' || page.kind === 'text') && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#E4E7EC] dark:border-[#232A38]">
            <div className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
              {page.contentType} · {page.finalUrl}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {page.kind === 'html' && (
                <button
                  type="button"
                  onClick={() => onViewportModeChange('page')}
                  className="h-8 px-3 text-xs font-medium rounded-md border border-[#E4E7EC] dark:border-[#232A38] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8F9FB] dark:hover:bg-[#1E2534] cursor-pointer"
                >
                  Back to Page
                </button>
              )}
              <button
                type="button"
                onClick={handleCopySource}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-md border border-[#E4E7EC] dark:border-[#232A38] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8F9FB] dark:hover:bg-[#1E2534] cursor-pointer"
              >
                {copiedSource ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSource ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <pre className="mt-4 p-4 rounded-lg border border-[#E4E7EC] dark:border-[#232A38] bg-[#F8F9FB] dark:bg-[#121721] text-xs font-mono leading-relaxed text-[#1E293B] dark:text-[#CBD5E1] overflow-auto max-h-[calc(100vh-240px)] whitespace-pre-wrap break-words">
            {page.kind === 'html' ? page.html : page.text}
          </pre>
        </div>
      )}

      {/* Image Viewer */}
      {page && page.kind === 'image' && page.imageObjectUrl && (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[#F8F9FB] dark:bg-[#0B0E14]">
          <img
            src={page.imageObjectUrl}
            alt={page.title || getHostname(page.finalUrl)}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[calc(100vh-220px)] rounded-md border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721]"
          />
          <div className="mt-4 text-xs font-mono text-[#64748B] dark:text-[#94A3B8]">{page.finalUrl}</div>
        </div>
      )}
    </div>
  );
}
