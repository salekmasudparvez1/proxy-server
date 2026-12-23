import type { ReaderBlock, ReaderDocument, ReaderLink } from '../types';

export function normalizeUserUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject dangerous schemes explicitly
  if (/^(?:javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
    return null;
  }

  // Already has http(s) scheme
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
    } catch {
      return null;
    }
  }

  // Looks like a domain or host:port/path (no spaces and has a dot or localhost-like structure)
  const looksLikeHost =
    !/\s/.test(trimmed) && (trimmed.includes('.') || trimmed.startsWith('localhost') || /^[\w-]+:\d+/.test(trimmed));

  if (looksLikeHost) {
    try {
      const u = new URL(`https://${trimmed}`);
      return u.toString();
    } catch {
      return null;
    }
  }

  // Otherwise route through lightweight DuckDuckGo HTML search via our single proxy
  return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function extractHtmlTitle(html: string, fallbackUrl: string): string {
  try {
    const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    if (match && match[1]) {
      const cleaned = match[1].replace(/\s+/g, ' ').trim();
      if (cleaned) {
        const doc = new DOMParser().parseFromString(cleaned, 'text/html');
        return (doc.body.textContent || cleaned).trim().slice(0, 140);
      }
    }
  } catch {
    // ignore parse failures
  }
  return getHostname(fallbackUrl);
}

export function statusLabel(code: number): string {
  if (code >= 200 && code < 300) return `${code} OK`;
  if (code === 301 || code === 302 || code === 307 || code === 308) return `${code} Redirect`;
  if (code === 400) return '400 Bad Request';
  if (code === 403) return '403 Blocked';
  if (code === 404) return '404 Not Found';
  if (code === 413) return '413 Too Large';
  if (code === 429) return '429 Rate Limited';
  if (code === 502) return '502 Unreachable';
  if (code === 504) return '504 Timed Out';
  return `${code}`;
}

export function extractReaderDocument(html: string, baseUrl: string): ReaderDocument {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove non-content elements so extracted prose stays clean
  doc
    .querySelectorAll('script, style, noscript, svg, iframe, template, nav, footer, header, aside, form')
    .forEach((node) => node.remove());

  const title = (doc.querySelector('h1')?.textContent || doc.title || getHostname(baseUrl))
    .replace(/\s+/g, ' ')
    .trim();

  const root =
    doc.querySelector('article') ||
    doc.querySelector('main') ||
    doc.querySelector('[role="main"]') ||
    doc.body;

  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();

  const candidates = root.querySelectorAll('h1, h2, h3, p, blockquote, ul, ol');
  candidates.forEach((el) => {
    if (blocks.length >= 120) return;
    const tag = el.tagName.toLowerCase();

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.querySelectorAll(':scope > li'))
        .map((li) => (li.textContent || '').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length >= 2)
        .slice(0, 20);
      if (items.length > 0) {
        blocks.push({ type: 'list', items });
      }
      return;
    }

    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length < 3 || seenText.has(text)) return;
    if (tag === 'h1' && text === title) return;
    seenText.add(text);

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      blocks.push({ type: 'heading', level: Number(tag[1]), text });
    } else if (tag === 'blockquote') {
      blocks.push({ type: 'quote', text });
    } else if (text.length >= 12) {
      blocks.push({ type: 'paragraph', text });
    }
  });

  // Fallback for ultra-minimal pages with text directly in body
  if (blocks.length === 0) {
    const rawText = (root.textContent || '').replace(/\s+/g, ' ').trim();
    if (rawText) {
      blocks.push({ type: 'paragraph', text: rawText.slice(0, 2400) });
    }
  }

  const links: ReaderLink[] = [];
  const seenUrls = new Set<string>();
  const rawDoc = parser.parseFromString(html, 'text/html');
  rawDoc.querySelectorAll('a[href]').forEach((a) => {
    if (links.length >= 24) return;
    const rawHref = a.getAttribute('data-relay-href') || a.getAttribute('href') || '';
    const label = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!rawHref || !label || label.length < 2) return;
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      const hrefStr = resolved.toString();
      if (seenUrls.has(hrefStr)) return;
      seenUrls.add(hrefStr);
      links.push({ text: label.slice(0, 90), url: hrefStr });
    } catch {
      // skip invalid links
    }
  });

  return {
    title,
    hostname: getHostname(baseUrl),
    blocks,
    links,
  };
}

export function buildProxyEndpointUrl(targetUrl: string): string {
  return `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
}
