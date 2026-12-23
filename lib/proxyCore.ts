import dns from 'node:dns/promises';
import net from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 8500;
const MAX_RESPONSE_BYTES = 4_200_000; // Stay safely under Vercel Hobby 4.5 MB payload cap
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 240; // Allows full pages with many CSS/JS/img subresources

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 RelayProxy/1.0';

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
]);

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  // Occasional light cleanup so memory stays bounded on long-running Node servers
  if (rateBuckets.size > 500) {
    for (const [key, entry] of rateBuckets) {
      if (now > entry.resetAt) rateBuckets.delete(key);
    }
  }
  const existing = rateBuckets.get(clientKey);
  if (!existing || now > existing.resetAt) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

function isBlockedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIPv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().split('%')[0];
  if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
    return true;
  }
  // IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    const rest = ip.slice(7);
    if (net.isIPv4(rest)) return isBlockedIPv4(rest);
    const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      const mapped = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isBlockedIPv4(mapped);
    }
    return true;
  }
  const firstHextet = Number.parseInt(ip.split(':')[0] || '0', 16);
  if (Number.isNaN(firstHextet)) return true;
  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIPv4(ip);
  if (version === 6) return isBlockedIPv6(ip);
  return true;
}

async function validateTargetUrl(rawUrl: string, ownHost: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ProxyHttpError(400, 'Please enter a valid web address (starting with http:// or https://).');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ProxyHttpError(400, 'Only http:// and https:// addresses are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new ProxyHttpError(400, 'Addresses containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new ProxyHttpError(400, 'Missing hostname in web address.');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new ProxyHttpError(403, 'Local and private network addresses cannot be accessed through this proxy.');
  }

  // Prevent recursive loops back to our own proxy route
  if (ownHost && parsed.host.toLowerCase() === ownHost.toLowerCase() && parsed.pathname.startsWith('/api/proxy')) {
    throw new ProxyHttpError(400, 'Circular proxy request blocked.');
  }

  // Check literal IP or resolve DNS records to block private/metadata destinations
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new ProxyHttpError(403, 'Private or reserved IP addresses cannot be accessed.');
    }
  } else {
    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new ProxyHttpError(502, `Could not resolve hostname "${hostname}". Check the spelling and try again.`);
    }
    if (!records.length) {
      throw new ProxyHttpError(502, `No DNS records found for "${hostname}".`);
    }
    for (const record of records) {
      if (isBlockedIp(record.address)) {
        throw new ProxyHttpError(403, 'Destination resolves to a private or reserved network address.');
      }
    }
  }

  return parsed;
}

class ProxyHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getSafeProxyOrigin(req: IncomingMessage): { origin: string; host: string } {
  const rawProto = req.headers['x-forwarded-proto'];
  const protoStr = Array.isArray(rawProto) ? rawProto[0] : rawProto;
  const proto = protoStr && protoStr.split(',')[0].trim() === 'https' ? 'https' : 'http';

  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  const hostStr = (Array.isArray(rawHost) ? rawHost[0] : rawHost).split(',')[0].trim();
  const safeHost = /^[a-zA-Z0-9.:-]+$/.test(hostStr) ? hostStr : '';

  if (!safeHost) {
    return { origin: '', host: '' };
  }
  return { origin: `${proto}://${safeHost}`, host: safeHost };
}

function getClientKey(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (first) {
    const ip = first.split(',')[0].trim();
    if (ip) return ip;
  }
  return req.socket?.remoteAddress || 'unknown';
}

function toProxyUrl(target: string, baseUrl: string, proxyOrigin: string): string {
  const trimmed = target.trim().replace(/&amp;/g, '&');
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:')
  ) {
    return trimmed;
  }

  // Already rewritten
  if (trimmed.includes('/api/proxy?url=')) {
    return trimmed;
  }

  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return trimmed;
    }
    const prefix = proxyOrigin ? `${proxyOrigin}/api/proxy?url=` : '/api/proxy?url=';
    return `${prefix}${encodeURIComponent(resolved.toString())}`;
  } catch {
    return trimmed;
  }
}

function rewriteSrcset(srcset: string, baseUrl: string, proxyOrigin: string): string {
  return srcset
    .split(',')
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return '';
      const spaceIdx = trimmed.search(/\s/);
      if (spaceIdx === -1) {
        return toProxyUrl(trimmed, baseUrl, proxyOrigin);
      }
      const urlPart = trimmed.slice(0, spaceIdx);
      const descriptor = trimmed.slice(spaceIdx);
      return `${toProxyUrl(urlPart, baseUrl, proxyOrigin)}${descriptor}`;
    })
    .filter(Boolean)
    .join(', ');
}

function rewriteCss(css: string, baseUrl: string, proxyOrigin: string): string {
  // Rewrite @import "..." / @import '...'
  let out = css.replace(
    /@import\s+(['"])([^'"]+)\1/gi,
    (_m, quote: string, urlValue: string) => `@import ${quote}${toProxyUrl(urlValue, baseUrl, proxyOrigin)}${quote}`,
  );
  // Rewrite url(...)
  out = out.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (_m, quote: string, urlValue: string) => {
    const q = quote || '';
    const trimmed = urlValue.trim();
    if (trimmed.startsWith('data:') || trimmed.startsWith('#')) {
      return `url(${q}${trimmed}${q})`;
    }
    return `url(${q}${toProxyUrl(trimmed, baseUrl, proxyOrigin)}${q})`;
  });
  return out;
}

function buildBridgeScript(baseUrl: string, proxyOrigin: string): string {
  // Lightweight inline bridge so clicking links or submitting GET forms navigates
  // cleanly inside the parent Relay address bar instead of breaking out of sandbox.
  const safeBase = JSON.stringify(baseUrl).replace(/</g, '\\u003c');
  const safeOrigin = JSON.stringify(proxyOrigin).replace(/</g, '\\u003c');
  return `<script data-relay-bridge="1">
(function(){
  var BASE = ${safeBase};
  var PROXY_ORIGIN = ${safeOrigin};
  function unwrap(raw){
    if(!raw) return null;
    try{
      if(raw.indexOf('/api/proxy?url=') !== -1){
        var u = new URL(raw, PROXY_ORIGIN || 'https://relay.invalid');
        var inner = u.searchParams.get('url');
        if(inner) return inner;
      }
      var abs = new URL(raw, BASE);
      if(abs.protocol === 'http:' || abs.protocol === 'https:') return abs.toString();
    }catch(e){}
    return null;
  }
  document.addEventListener('click', function(ev){
    var el = ev.target;
    while(el && el.tagName !== 'A'){ el = el.parentElement; }
    if(!el) return;
    var href = el.getAttribute('data-relay-href') || el.getAttribute('href');
    if(!href || href.charAt(0) === '#' || /^mailto:|^tel:|^javascript:/i.test(href)) return;
    var target = unwrap(href);
    if(target){
      ev.preventDefault();
      try{ window.parent.postMessage({ type: 'relay:navigate', url: target }, '*'); }catch(e){}
    }
  }, true);
  document.addEventListener('submit', function(ev){
    var form = ev.target;
    if(!form || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if(method !== 'get') return;
    var action = form.getAttribute('data-relay-action') || form.getAttribute('action') || BASE;
    var resolved = unwrap(action) || BASE;
    try{
      var url = new URL(resolved);
      var data = new FormData(form);
      data.forEach(function(val, key){
        if(typeof val === 'string'){ url.searchParams.set(key, val); }
      });
      ev.preventDefault();
      window.parent.postMessage({ type: 'relay:navigate', url: url.toString() }, '*');
    }catch(e){}
  }, true);
})();
</script>`;
}

function rewriteHtml(html: string, baseUrl: string, proxyOrigin: string): string {
  let out = html;

  // Detect optional <base href="..."> inside the page before stripping it
  let effectiveBase = baseUrl;
  const baseMatch = out.match(/<base\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/i);
  if (baseMatch) {
    const rawBase = baseMatch[1] ?? baseMatch[2] ?? baseMatch[3] ?? '';
    try {
      const candidate = new URL(rawBase, baseUrl);
      if (candidate.protocol === 'http:' || candidate.protocol === 'https:') {
        effectiveBase = candidate.toString();
      }
    } catch {
      // keep upstream URL as base
    }
    out = out.replace(/<base\b[^>]*>/gi, '');
  }

  // Strip meta CSP and X-Frame directives that would conflict with our sandboxed viewport
  out = out.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:content-security-policy|x-frame-options)["']?[^>]*>/gi, '');

  // Strip integrity & nonce attributes because rewritten assets come from /api/proxy
  out = out.replace(/\s+(?:integrity|nonce)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Temporarily stash <script>...</script> bodies so JS string literals are not mangled
  const scriptSlots: string[] = [];
  out = out.replace(
    /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi,
    (_m, openTag: string, body: string, closeTag: string) => {
      const rewrittenOpen = openTag.replace(
        /(\bsrc\s*=\s*)(["'])([^"']+)\2/i,
        (_sm, attr: string, quote: string, value: string) => {
          return `${attr}${quote}${toProxyUrl(value, effectiveBase, proxyOrigin)}${quote}`;
        },
      );
      const token = `__RELAY_SCRIPT_SLOT_${scriptSlots.length}__`;
      scriptSlots.push(`${rewrittenOpen}${body}${closeTag}`);
      return token;
    },
  );

  // Rewrite <style> blocks
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open: string, body: string, close: string) => {
    return `${open}${rewriteCss(body, effectiveBase, proxyOrigin)}${close}`;
  });

  // Rewrite inline style="...url(...)..."
  out = out.replace(
    /(\bstyle\s*=\s*)(["'])([\s\S]*?)\2/gi,
    (_m, attr: string, quote: string, value: string) => {
      return `${attr}${quote}${rewriteCss(value, effectiveBase, proxyOrigin)}${quote}`;
    },
  );

  // Rewrite srcset / imagesrcset
  out = out.replace(
    /(\b(?:srcset|imagesrcset)\s*=\s*)(["'])([\s\S]*?)\2/gi,
    (_m, attr: string, quote: string, value: string) => {
      return `${attr}${quote}${rewriteSrcset(value, effectiveBase, proxyOrigin)}${quote}`;
    },
  );

  // Rewrite resource attributes (src, poster, data-src, data-href)
  out = out.replace(
    /(\b(?:src|poster|data-src|data-lazy-src)\s*=\s*)(["'])([^"']+)\2/gi,
    (_m, attr: string, quote: string, value: string) => {
      return `${attr}${quote}${toProxyUrl(value, effectiveBase, proxyOrigin)}${quote}`;
    },
  );

  // Rewrite href attributes: stylesheets/icons go through /api/proxy, anchors preserve original target
  out = out.replace(/<([a-zA-Z][\w-]*)\b([^>]*?)(\/?)>/g, (full, tag: string, attrs: string, selfClose: string) => {
    const lowerTag = tag.toLowerCase();
    if (lowerTag === 'a' || lowerTag === 'area') {
      const updatedAttrs = attrs.replace(
        /(\bhref\s*=\s*)(["'])([^"']+)\2/i,
        (_hm, attr: string, quote: string, value: string) => {
          const trimmed = value.trim();
          if (trimmed.startsWith('#') || /^(?:mailto|tel|javascript|vbscript):/i.test(trimmed)) {
            return `${attr}${quote}${trimmed}${quote}`;
          }
          try {
            const abs = new URL(trimmed, effectiveBase);
            if (abs.protocol !== 'http:' && abs.protocol !== 'https:') {
              return `${attr}${quote}#${quote}`;
            }
            const safeAbs = abs.toString().replace(/"/g, '&quot;');
            return `${attr}${quote}${safeAbs}${quote} data-relay-href="${safeAbs}"`;
          } catch {
            return `${attr}${quote}${trimmed}${quote}`;
          }
        },
      );
      return `<${tag}${updatedAttrs}${selfClose}>`;
    }

    if (lowerTag === 'form') {
      const updatedAttrs = attrs.replace(
        /(\baction\s*=\s*)(["'])([^"']*)\2/i,
        (_fm, attr: string, quote: string, value: string) => {
          try {
            const abs = new URL(value || effectiveBase, effectiveBase);
            if (abs.protocol !== 'http:' && abs.protocol !== 'https:') {
              return `${attr}${quote}${quote}`;
            }
            const safeAbs = abs.toString().replace(/"/g, '&quot;');
            return `${attr}${quote}${safeAbs}${quote} data-relay-action="${safeAbs}"`;
          } catch {
            return `${attr}${quote}${value}${quote}`;
          }
        },
      );
      return `<${tag}${updatedAttrs}${selfClose}>`;
    }

    // For <link>, <script>, <image>, etc. rewrite href / xlink:href through proxy
    if (lowerTag === 'link' || lowerTag === 'image' || lowerTag === 'use') {
      const updatedAttrs = attrs.replace(
        /(\b(?:href|xlink:href)\s*=\s*)(["'])([^"']+)\2/i,
        (_lm, attr: string, quote: string, value: string) => {
          return `${attr}${quote}${toProxyUrl(value, effectiveBase, proxyOrigin)}${quote}`;
        },
      );
      return `<${tag}${updatedAttrs}${selfClose}>`;
    }

    return full;
  });

  // Neutralize target="_top" / target="_parent" so links stay contained
  out = out.replace(/\btarget\s*=\s*["']_(?:top|parent)["']/gi, 'target="_self"');

  // Restore original script blocks
  out = out.replace(/__RELAY_SCRIPT_SLOT_(\d+)__/g, (_m, idx: string) => scriptSlots[Number(idx)] ?? '');

  const bridge = buildBridgeScript(effectiveBase, proxyOrigin);
  if (/<head\b[^>]*>/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (match) => `${match}\n${bridge}`);
  } else {
    out = `${bridge}\n${out}`;
  }

  return out;
}

async function readResponseWithLimit(response: Response, limit: number): Promise<Buffer> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (!Number.isNaN(declared) && declared > limit) {
      throw new ProxyHttpError(
        413,
        `Page exceeds the ${(limit / 1_000_000).toFixed(1)} MB limit designed for Vercel's free tier.`,
      );
    }
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > limit) {
      throw new ProxyHttpError(
        413,
        `Page exceeds the ${(limit / 1_000_000).toFixed(1)} MB limit designed for Vercel's free tier.`,
      );
    }
    return Buffer.from(ab);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel().catch(() => {});
          throw new ProxyHttpError(
            413,
            `Page exceeds the ${(limit / 1_000_000).toFixed(1)} MB limit designed for Vercel's free tier.`,
          );
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

function isStaticAssetContentType(contentType: string): boolean {
  return (
    contentType.includes('image/') ||
    contentType.includes('font/') ||
    contentType.includes('text/css') ||
    contentType.includes('javascript') ||
    contentType.includes('application/octet-stream')
  );
}

function sendJsonError(res: ServerResponse, status: number, message: string): void {
  const payload = JSON.stringify({ error: message, status });
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(payload);
}

export async function handleProxyRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const startedAt = Date.now();

  // Only allow safe read methods
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.end();
    return;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    sendJsonError(res, 405, 'Only GET and HEAD requests are supported.');
    return;
  }

  const clientKey = getClientKey(req);
  if (!checkRateLimit(clientKey)) {
    sendJsonError(res, 429, 'Too many requests in a short window. Wait a moment and try again.');
    return;
  }

  const { origin: proxyOrigin, host: ownHost } = getSafeProxyOrigin(req);

  let rawTarget = '';
  try {
    const requestUrl = new URL(req.url || '/', proxyOrigin || 'http://localhost');
    rawTarget = (requestUrl.searchParams.get('url') || '').trim();
  } catch {
    sendJsonError(res, 400, 'Malformed request URL.');
    return;
  }

  if (!rawTarget) {
    sendJsonError(res, 400, 'Missing "url" query parameter. Example: /api/proxy?url=https://example.com');
    return;
  }

  // Normalize missing protocol convenience if someone passes example.com
  const normalizedInput = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawTarget) ? rawTarget : `https://${rawTarget}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let currentUrl = await validateTargetUrl(normalizedInput, ownHost);
    let upstreamRes: Response | null = null;
    let redirects = 0;

    while (redirects <= MAX_REDIRECTS) {
      upstreamRes = await fetch(currentUrl.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept:
            (typeof req.headers.accept === 'string' && req.headers.accept) ||
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language':
            (typeof req.headers['accept-language'] === 'string' && req.headers['accept-language']) || 'en-US,en;q=0.9',
        },
      });

      const location = upstreamRes.headers.get('location');
      if (
        location &&
        (upstreamRes.status === 301 ||
          upstreamRes.status === 302 ||
          upstreamRes.status === 303 ||
          upstreamRes.status === 307 ||
          upstreamRes.status === 308)
      ) {
        if (redirects >= MAX_REDIRECTS) {
          throw new ProxyHttpError(502, 'Too many redirects while loading this website.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validateTargetUrl(nextUrl, ownHost);
        redirects += 1;
        continue;
      }
      break;
    }

    if (!upstreamRes) {
      throw new ProxyHttpError(502, 'No response received from the destination server.');
    }

    const contentType = (upstreamRes.headers.get('content-type') || 'application/octet-stream').toLowerCase();
    const finalUrl = currentUrl.toString();

    if (method === 'HEAD') {
      const latencyMs = Date.now() - startedAt;
      res.statusCode = upstreamRes.status;
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Proxy-Final-Url', finalUrl);
      res.setHeader('X-Proxy-Latency-Ms', String(latencyMs));
      res.setHeader('X-Proxy-Upstream-Status', String(upstreamRes.status));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'X-Proxy-Final-Url, X-Proxy-Latency-Ms, X-Proxy-Upstream-Status, X-Proxy-Bytes, X-Proxy-Content-Type',
      );
      res.end();
      return;
    }

    const rawBody = await readResponseWithLimit(upstreamRes, MAX_RESPONSE_BYTES);
    let outputBody: Buffer = rawBody;
    let outputContentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';

    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
      const decoded = rawBody.toString('utf8');
      const rewritten = rewriteHtml(decoded, finalUrl, proxyOrigin);
      outputBody = Buffer.from(rewritten, 'utf8');
      outputContentType = 'text/html; charset=utf-8';
    } else if (contentType.includes('text/css')) {
      const decoded = rawBody.toString('utf8');
      const rewritten = rewriteCss(decoded, finalUrl, proxyOrigin);
      outputBody = Buffer.from(rewritten, 'utf8');
      outputContentType = 'text/css; charset=utf-8';
    }

    const latencyMs = Date.now() - startedAt;

    res.statusCode = upstreamRes.status;
    res.setHeader('Content-Type', outputContentType);
    res.setHeader('Content-Length', String(outputBody.byteLength));
    res.setHeader('X-Proxy-Final-Url', finalUrl);
    res.setHeader('X-Proxy-Latency-Ms', String(latencyMs));
    res.setHeader('X-Proxy-Bytes', String(rawBody.byteLength));
    res.setHeader('X-Proxy-Upstream-Status', String(upstreamRes.status));
    res.setHeader('X-Proxy-Content-Type', contentType.split(';')[0].trim());
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Unauthenticated public asset/proxy response: required so opaque sandboxed iframes can load CSS/fonts/images
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-Proxy-Final-Url, X-Proxy-Latency-Ms, X-Proxy-Upstream-Status, X-Proxy-Bytes, X-Proxy-Content-Type',
    );

    if (upstreamRes.status === 200 && isStaticAssetContentType(contentType)) {
      // Edge cache static assets on Vercel CDN for speed and lower function usage
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=120');
    }

    res.end(outputBody);
  } catch (err: unknown) {
    if (err instanceof ProxyHttpError) {
      sendJsonError(res, err.status, err.message);
      return;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      sendJsonError(
        res,
        504,
        'The destination website took longer than 8.5 seconds to respond. Try a lighter page or retry.',
      );
      return;
    }
    const msg =
      err instanceof Error ? err.message : 'Unable to reach the requested website. Check the address and try again.';
    sendJsonError(res, 502, `Connection failed: ${msg}`);
  } finally {
    clearTimeout(timeoutId);
  }
}
