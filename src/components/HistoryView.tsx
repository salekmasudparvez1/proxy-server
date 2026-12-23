import { Bookmark, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBytes, formatLatency, formatRelativeTime, getHostname, statusLabel } from '../lib/urlUtils';
import type { BookmarkEntry, HistoryEntry } from '../types';

interface HistoryViewProps {
  history: HistoryEntry[];
  bookmarks: BookmarkEntry[];
  onVisitUrl: (url: string) => void;
  onToggleBookmark: (url: string, title: string) => void;
  onRemoveHistoryItem: (id: string) => void;
  onClearHistory: () => void;
}

type FilterTab = 'all' | 'bookmarks';

export function HistoryView({
  history,
  bookmarks,
  onVisitUrl,
  onToggleBookmark,
  onRemoveHistoryItem,
  onClearHistory,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');

  const bookmarkSet = useMemo(() => new Set(bookmarks.map((b) => b.url)), [bookmarks]);
  const normalizedQuery = query.trim().toLowerCase();

  const filteredHistory = useMemo(() => {
    if (!normalizedQuery) return history;
    return history.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) || item.url.toLowerCase().includes(normalizedQuery),
    );
  }, [history, normalizedQuery]);

  const filteredBookmarks = useMemo(() => {
    if (!normalizedQuery) return bookmarks;
    return bookmarks.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) || item.url.toLowerCase().includes(normalizedQuery),
    );
  }, [bookmarks, normalizedQuery]);

  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E4E7EC] dark:border-[#232A38]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            History &amp; Bookmarks
          </h1>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
            Stored locally in this browser—never sent to a database or third-party server.
          </p>
        </div>
        {history.length > 0 && filter === 'all' && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-2 h-9 px-3.5 text-xs font-medium rounded-md border border-[#E4E7EC] dark:border-[#232A38] text-[#475569] dark:text-[#CBD5E1] hover:text-[#B91C1C] dark:hover:text-[#F87171] hover:border-[#FCA5A5] dark:hover:border-[#7F1D1D] transition-colors self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear History
          </button>
        )}
      </div>

      {/* Controls */}
      <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-md bg-[#EEF1F5] dark:bg-[#171C28] self-start"
          role="tablist"
          aria-label="Filter saved items"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'all'
                ? 'bg-white dark:bg-[#252D3F] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
            }`}
          >
            Recent ({history.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'bookmarks'}
            onClick={() => setFilter('bookmarks')}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'bookmarks'
                ? 'bg-white dark:bg-[#252D3F] text-[#0F172A] dark:text-[#F1F5F9] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
            }`}
          >
            Bookmarks ({bookmarks.length})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-[#94A3B8] dark:text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by title or domain..."
            aria-label="Filter history"
            className="w-full h-9 pl-9 pr-3 text-sm rounded-md bg-white dark:bg-[#121721] border border-[#E4E7EC] dark:border-[#232A38] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
        </div>
      </div>

      {/* Table Content */}
      <div className="mt-5 rounded-lg border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721] overflow-x-auto">
        {filter === 'all' ? (
          filteredHistory.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                {history.length === 0 ? 'No pages visited yet' : 'No matching history entries'}
              </p>
              <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
                {history.length === 0
                  ? 'Websites you open through the proxy will appear here with real load times and sizes.'
                  : 'Try a different domain or clear your filter.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] dark:border-[#232A38] text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-3 pl-4 pr-3 font-medium">Website</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Response</th>
                  <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Size</th>
                  <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Visited</th>
                  <th className="py-3 pl-3 pr-4 text-right font-medium w-20">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#232A38] text-sm">
                {filteredHistory.map((item) => {
                  const saved = bookmarkSet.has(item.url);
                  const isErr = item.status >= 400;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[#F8F9FB] dark:hover:bg-[#181F2C] transition-colors"
                    >
                      <td className="py-3 pl-4 pr-3 max-w-[360px]">
                        <button
                          type="button"
                          onClick={() => onVisitUrl(item.url)}
                          className="text-left w-full group cursor-pointer focus-visible:outline-none focus-visible:underline"
                        >
                          <div className="font-medium text-[#0F172A] dark:text-[#F1F5F9] group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] truncate">
                            {item.title}
                          </div>
                          <div className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
                            {getHostname(item.url)}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs font-mono tabular-nums">
                        <span
                          className={
                            isErr ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#15803D] dark:text-[#4ADE80]'
                          }
                        >
                          {statusLabel(item.status)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap text-xs font-mono text-[#475569] dark:text-[#CBD5E1] tabular-nums">
                        {formatLatency(item.latencyMs)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap text-xs font-mono text-[#475569] dark:text-[#CBD5E1] tabular-nums">
                        {formatBytes(item.bytes)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {formatRelativeTime(item.visitedAt)}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(item.url, item.title)}
                            aria-label={saved ? 'Remove bookmark' : 'Add bookmark'}
                            className={`w-8 h-8 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                              saved
                                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                                : 'text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
                            }`}
                          >
                            <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveHistoryItem(item.id)}
                            aria-label="Remove entry"
                            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#94A3B8] hover:text-[#B91C1C] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : filteredBookmarks.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              {bookmarks.length === 0 ? 'No bookmarks saved yet' : 'No matching bookmarks'}
            </p>
            <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
              Click the bookmark icon in the address bar while visiting any site to pin it here.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E4E7EC] dark:border-[#232A38] text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-3 pl-4 pr-3 font-medium">Bookmark</th>
                <th className="py-3 px-3 font-medium whitespace-nowrap">Address</th>
                <th className="py-3 px-3 font-medium text-right whitespace-nowrap">Saved</th>
                <th className="py-3 pl-3 pr-4 text-right font-medium w-16">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#232A38] text-sm">
              {filteredBookmarks.map((bm) => (
                <tr key={bm.url} className="hover:bg-[#F8F9FB] dark:hover:bg-[#181F2C] transition-colors">
                  <td className="py-3 pl-4 pr-3 font-medium">
                    <button
                      type="button"
                      onClick={() => onVisitUrl(bm.url)}
                      className="text-[#0F172A] dark:text-[#F1F5F9] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] text-left cursor-pointer"
                    >
                      {bm.title}
                    </button>
                  </td>
                  <td className="py-3 px-3 font-mono text-xs text-[#64748B] dark:text-[#94A3B8] max-w-[340px] truncate">
                    {bm.url}
                  </td>
                  <td className="py-3 px-3 text-right text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap tabular-nums">
                    {formatRelativeTime(bm.addedAt)}
                  </td>
                  <td className="py-3 pl-3 pr-4 text-right">
                    <button
                      type="button"
                      onClick={() => onToggleBookmark(bm.url, bm.title)}
                      aria-label={`Remove bookmark ${bm.title}`}
                      className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#1D4ED8] dark:text-[#60A5FA] hover:text-[#B91C1C] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                    >
                      <Bookmark className="w-4 h-4 fill-current" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}
