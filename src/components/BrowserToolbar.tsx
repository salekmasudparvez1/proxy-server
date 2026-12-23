import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ExternalLink,
  Globe,
  Home,
  RotateCw,
  Square,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { formatBytes, formatLatency, getHostname, isSafeHttpUrl, statusLabel } from '../lib/urlUtils';
import type { LoadedPage, ViewportMode } from '../types';

interface BrowserToolbarProps {
  addressInput: string;
  onAddressChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onHome: () => void;
  onCancel: () => void;
  loading: boolean;
  page: LoadedPage | null;
  viewportMode: ViewportMode;
  onViewportModeChange: (mode: ViewportMode) => void;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
}

export function BrowserToolbar({
  addressInput,
  onAddressChange,
  onSubmit,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onReload,
  onHome,
  onCancel,
  loading,
  page,
  viewportMode,
  onViewportModeChange,
  isBookmarked,
  onToggleBookmark,
}: BrowserToolbarProps) {
  const safeExternalUrl = page && isSafeHttpUrl(page.finalUrl) ? page.finalUrl : null;
  const statusIsError = page ? page.status >= 400 : false;

  return (
    <div className="border-b border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-2 sm:gap-3">
        {/* Navigation buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onBack}
            disabled={!canGoBack}
            aria-label="Go back"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E2534] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onForward}
            disabled={!canGoForward}
            aria-label="Go forward"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E2534] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={loading ? onCancel : onReload}
            aria-label={loading ? 'Stop loading' : 'Reload page'}
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E2534] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            {loading ? <Square className="w-3.5 h-3.5 fill-current" /> : <RotateCw className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onHome}
            aria-label="Return to start page"
            className="w-9 h-9 hidden sm:inline-flex items-center justify-center rounded-md text-[#475569] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E2534] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>

        {/* Address bar form */}
        <form onSubmit={onSubmit} className="flex-1 flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Globe
              aria-hidden="true"
              className="w-4 h-4 text-[#94A3B8] dark:text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={addressInput}
              onChange={(e) => onAddressChange(e.target.value)}
              placeholder="Enter website URL or search term..."
              aria-label="Website address"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
              className="w-full h-9 pl-9 pr-3 text-sm font-mono rounded-md bg-[#F8F9FB] dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#232A38] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:ring-2 focus:ring-[#1D4ED8]/15"
            />
          </div>
          <button
            type="submit"
            className="h-9 px-4 text-sm font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#121721]"
          >
            Go
          </button>
        </form>

        {/* Page actions */}
        {page && (
          <div className="hidden md:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleBookmark}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
              className={`w-9 h-9 inline-flex items-center justify-center rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                isBookmarked
                  ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:text-[#60A5FA] dark:border-[#3B82F6]/40'
                  : 'border-[#E4E7EC] dark:border-[#232A38] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`} />
            </button>
            {safeExternalUrl && (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open original site in new tab"
                title="Open original site in new tab"
                className="w-9 h-9 inline-flex items-center justify-center rounded-md border border-[#E4E7EC] dark:border-[#232A38] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* Slim real-data response strip when a page is loaded */}
      {page && (
        <div className="border-t border-[#E4E7EC] dark:border-[#232A38] bg-[#F8F9FB] dark:bg-[#0B0E14]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-9 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8] min-w-0 truncate tabular-nums">
              <span
                className={`font-medium shrink-0 ${
                  statusIsError ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#15803D] dark:text-[#4ADE80]'
                }`}
              >
                {statusLabel(page.status)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono shrink-0">{formatLatency(page.latencyMs)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono shrink-0">{formatBytes(page.bytes)}</span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline font-mono truncate">{page.contentType}</span>
              <span aria-hidden="true" className="hidden lg:inline">
                ·
              </span>
              <span className="hidden lg:inline truncate">{getHostname(page.finalUrl)}</span>
            </div>

            {page.kind === 'html' && (
              <div className="flex items-center gap-1 shrink-0" role="tablist" aria-label="View mode">
                {(['page', 'reader', 'source'] as const).map((mode) => {
                  const active = viewportMode === mode;
                  const label = mode === 'page' ? 'Page' : mode === 'reader' ? 'Reader' : 'Source';
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onViewportModeChange(mode)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                        active
                          ? 'bg-white dark:bg-[#1E2534] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs border border-[#E4E7EC] dark:border-[#334155]'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
