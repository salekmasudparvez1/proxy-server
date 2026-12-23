import { ArrowUpRight, Globe } from 'lucide-react';
import type { FormEvent } from 'react';
import { formatBytes, formatLatency, getHostname } from '../lib/urlUtils';
import type { BookmarkEntry } from '../types';

interface StartScreenProps {
  addressInput: string;
  onAddressChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  onVisitUrl: (url: string) => void;
  bookmarks: BookmarkEntry[];
  pagesVisited: number;
  totalBytes: number;
  avgLatencyMs: number;
  onOpenDeployGuide: () => void;
}

const QUICK_SITES = [
  {
    name: 'Example Domain',
    url: 'https://example.com',
    note: 'Minimal HTML baseline test',
  },
  {
    name: 'CERN First Website',
    url: 'https://info.cern.ch',
    note: 'Ultra-fast classic web page',
  },
  {
    name: 'Hacker News',
    url: 'https://news.ycombinator.com',
    note: 'Lightweight tech discussions',
  },
  {
    name: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Proxy_server',
    note: 'Encyclopedia reference article',
  },
  {
    name: 'CNN Lite',
    url: 'https://lite.cnn.com',
    note: 'Fast text-focused headlines',
  },
  {
    name: 'HTTPBin HTML',
    url: 'https://httpbin.org/html',
    note: 'Clean document formatting test',
  },
];

export function StartScreen({
  addressInput,
  onAddressChange,
  onSubmit,
  onVisitUrl,
  bookmarks,
  pagesVisited,
  totalBytes,
  avgLatencyMs,
  onOpenDeployGuide,
}: StartScreenProps) {
  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-6 py-12 sm:py-16">
      {/* Primary Hero Launchpad */}
      <section className="max-w-3xl">
        <h1 className="text-[clamp(2rem,4vw,3.15rem)] leading-[1.1] font-bold tracking-[-0.025em] text-[#0F172A] dark:text-[#F1F5F9] [text-wrap:balance]">
          Browse the web through a single fast proxy.
        </h1>
        <p className="mt-4 text-base sm:text-lg leading-relaxed text-[#475569] dark:text-[#94A3B8] max-w-[60ch]">
          Enter any website address or search query below. Everything routes through one lightweight{' '}
          <span className="font-mono text-[0.92em] text-[#0F172A] dark:text-[#E2E8F0]">/api/proxy</span>{' '}
          endpoint tuned for Vercel&rsquo;s free tier.
        </p>

        <form onSubmit={onSubmit} className="mt-7 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Globe
              aria-hidden="true"
              className="w-4 h-4 text-[#94A3B8] dark:text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={addressInput}
              onChange={(e) => onAddressChange(e.target.value)}
              placeholder="example.com, news.ycombinator.com, or search..."
              aria-label="Enter a URL or search query"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
              className="w-full h-12 pl-10 pr-4 text-sm sm:text-[15px] font-mono rounded-lg bg-white dark:bg-[#121721] border border-[#CBD5E1] dark:border-[#2C3548] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:ring-4 focus:ring-[#1D4ED8]/10 transition-colors"
            />
          </div>
          <button
            type="submit"
            className="h-12 px-7 text-sm font-semibold rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B0E14]"
          >
            Visit Website
          </button>
        </form>
      </section>

      {/* Real Session Figures Row */}
      <section
        aria-label="Session usage"
        className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#E4E7EC] dark:bg-[#232A38] border border-[#E4E7EC] dark:border-[#232A38] rounded-lg overflow-hidden"
      >
        <div className="bg-white dark:bg-[#121721] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Proxy Endpoint</div>
          <div className="mt-1 text-lg font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            /api/proxy
          </div>
        </div>
        <div className="bg-white dark:bg-[#121721] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Pages Visited</div>
          <div className="mt-1 text-lg font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {pagesVisited}
          </div>
        </div>
        <div className="bg-white dark:bg-[#121721] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Data Loaded</div>
          <div className="mt-1 text-lg font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {totalBytes > 0 ? formatBytes(totalBytes) : '0 B'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#121721] px-5 py-4">
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Avg Response</div>
          <div className="mt-1 text-lg font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {avgLatencyMs > 0 ? formatLatency(avgLatencyMs) : '—'}
          </div>
        </div>
      </section>

      {/* Saved Bookmarks (if any exist) */}
      {bookmarks.length > 0 && (
        <section className="mt-12">
          <div className="flex items-baseline justify-between border-b border-[#E4E7EC] dark:border-[#232A38] pb-3">
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Saved Bookmarks</h2>
            <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {bookmarks.length} saved
            </span>
          </div>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {bookmarks.slice(0, 6).map((bookmark) => (
              <button
                key={bookmark.url}
                type="button"
                onClick={() => onVisitUrl(bookmark.url)}
                className="group text-left p-4 rounded-lg border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721] hover:border-[#1D4ED8]/50 dark:hover:border-[#3B82F6]/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                    {bookmark.title}
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] shrink-0 transition-colors" />
                </div>
                <div className="mt-1 text-xs font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
                  {getHostname(bookmark.url)}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Quick Launch Sites */}
      <section className="mt-12">
        <div className="flex items-baseline justify-between border-b border-[#E4E7EC] dark:border-[#232A38] pb-3">
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Quick Launch</h2>
          <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">Fast, proxy-friendly websites</span>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {QUICK_SITES.map((site) => (
            <button
              key={site.url}
              type="button"
              onClick={() => onVisitUrl(site.url)}
              className="group text-left p-4 rounded-lg border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721] hover:border-[#1D4ED8]/50 dark:hover:border-[#3B82F6]/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  {site.name}
                </span>
                <ArrowUpRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] shrink-0 transition-colors" />
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
                <span className="font-mono shrink-0">{getHostname(site.url)}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{site.note}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Architecture Notes */}
      <section className="mt-14 pt-8 border-t border-[#E4E7EC] dark:border-[#232A38] grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            01. Single Serverless Route
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
            Runs entirely on one <span className="font-mono text-[0.9em]">api/proxy.ts</span> file—leaving 11 of
            Vercel&rsquo;s 12 free serverless functions untouched and keeping cold starts minimal.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            02. Free-Tier Speed Guards
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
            Includes an 8.5s timeout, a 4.2 MB response limit, zero heavy DOM libraries, and edge cache headers for
            stylesheets, fonts, and images.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            03. Ready to Deploy
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
            Includes <span className="font-mono text-[0.9em]">vercel.json</span> and a safe isolated viewport.{' '}
            <button
              type="button"
              onClick={onOpenDeployGuide}
              className="text-[#1D4ED8] dark:text-[#60A5FA] font-medium hover:underline cursor-pointer"
            >
              View deploy guide
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}
