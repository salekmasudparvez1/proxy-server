import { Check, Copy, Play } from 'lucide-react';
import { useState } from 'react';
import { buildProxyEndpointUrl, formatBytes, formatLatency, statusLabel } from '../lib/urlUtils';

const VERCEL_CONFIG_SNIPPET = `{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "functions": {
    "api/proxy.ts": {
      "maxDuration": 10,
      "memory": 512
    }
  },
  "rewrites": [
    { "source": "/api/proxy", "destination": "/api/proxy" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}`;

const SPECS = [
  {
    label: 'Serverless Functions',
    value: '1 / 12 limit',
    detail: 'All traffic routes through api/proxy.ts only',
  },
  {
    label: 'Timeout Guard',
    value: '8.5 s / 10 s max',
    detail: 'Aborts slow origins cleanly before Vercel cuts off',
  },
  {
    label: 'Response Cap',
    value: '4.2 MB / 4.5 MB max',
    detail: 'Protects against Hobby tier payload limit errors',
  },
  {
    label: 'Edge Caching',
    value: '1 hr static assets',
    detail: 'CSS, JS, images, and fonts cache at Vercel edge',
  },
  {
    label: 'HTML Rewriter',
    value: 'Zero DOM deps',
    detail: 'Lightweight string rewriting for minimal cold start',
  },
  {
    label: 'Network Safety',
    value: 'Public HTTP/S only',
    detail: 'Blocks local, private, and cloud metadata addresses',
  },
];

interface ProbeResult {
  status: number;
  latencyMs: number;
  bytes: number;
  contentType: string;
  finalUrl: string;
  error?: string;
}

export function DeployGuideView() {
  const [copied, setCopied] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testUrl, setTestUrl] = useState('https://example.com');
  const [probe, setProbe] = useState<ProbeResult | null>(null);

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(VERCEL_CONFIG_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleRunTest = async () => {
    const trimmed = testUrl.trim();
    if (!trimmed) return;
    setTesting(true);
    setProbe(null);
    const startedAt = performance.now();
    try {
      const res = await fetch(buildProxyEndpointUrl(trimmed), {
        method: 'GET',
      });
      const elapsed = Math.round(performance.now() - startedAt);
      const buf = await res.arrayBuffer();
      const serverLatency = Number(res.headers.get('X-Proxy-Latency-Ms') || elapsed);
      const upstreamBytes = Number(res.headers.get('X-Proxy-Bytes') || buf.byteLength);
      const contentType = res.headers.get('X-Proxy-Content-Type') || res.headers.get('content-type') || 'unknown';
      const finalUrl = res.headers.get('X-Proxy-Final-Url') || trimmed;

      if (!res.ok) {
        let message = `Request failed with status ${res.status}.`;
        try {
          const text = new TextDecoder().decode(buf);
          const parsed = JSON.parse(text) as { error?: string };
          if (parsed.error) message = parsed.error;
        } catch {
          // keep fallback
        }
        setProbe({
          status: res.status,
          latencyMs: serverLatency,
          bytes: upstreamBytes,
          contentType,
          finalUrl,
          error: message,
        });
      } else {
        setProbe({
          status: res.status,
          latencyMs: serverLatency,
          bytes: upstreamBytes,
          contentType,
          finalUrl,
        });
      }
    } catch (err: unknown) {
      setProbe({
        status: 0,
        latencyMs: Math.round(performance.now() - startedAt),
        bytes: 0,
        contentType: 'error',
        finalUrl: trimmed,
        error: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-6 py-10 space-y-12">
      {/* Header */}
      <section className="max-w-2xl">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          Deploy on Vercel Free Tier
        </h1>
        <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-[#475569] dark:text-[#94A3B8]">
          This project is already structured for Vercel Hobby with a single serverless proxy function (
          <span className="font-mono text-[0.92em] text-[#0F172A] dark:text-[#E2E8F0]">api/proxy.ts</span>) and a
          prebuilt <span className="font-mono text-[0.92em] text-[#0F172A] dark:text-[#E2E8F0]">vercel.json</span>.
        </p>
      </section>

      {/* Live Endpoint Speed Test */}
      <section className="rounded-lg border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Test Single Proxy Endpoint
            </h2>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Runs a real <span className="font-mono">GET /api/proxy</span> fetch and reports measured response time and
              payload size.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={testUrl}
            onChange={(e) => setTestUrl(e.target.value)}
            aria-label="Test target URL"
            className="flex-1 h-10 px-3 text-sm font-mono rounded-md bg-[#F8F9FB] dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#232A38] text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#3B82F6]"
          />
          <button
            type="button"
            onClick={handleRunTest}
            disabled={testing}
            className="inline-flex items-center justify-center gap-2 h-10 px-5 text-sm font-medium rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {testing ? 'Testing...' : 'Run Speed Test'}
          </button>
        </div>

        {probe && (
          <div className="mt-5 pt-4 border-t border-[#E4E7EC] dark:border-[#232A38]">
            {probe.error ? (
              <p className="text-sm text-[#B91C1C] dark:text-[#F87171]">
                {statusLabel(probe.status)} · {probe.error}
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
                <div>
                  <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">Status</div>
                  <div className="mt-0.5 text-sm font-mono font-medium text-[#15803D] dark:text-[#4ADE80]">
                    {statusLabel(probe.status)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">Measured Latency</div>
                  <div className="mt-0.5 text-sm font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    {formatLatency(probe.latencyMs)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">Payload Size</div>
                  <div className="mt-0.5 text-sm font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    {formatBytes(probe.bytes)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">Content Type</div>
                  <div className="mt-0.5 text-sm font-mono font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">
                    {probe.contentType}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Free-Tier Spec Matrix */}
      <section>
        <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9] pb-3 border-b border-[#E4E7EC] dark:border-[#232A38]">
          Free-Tier Architecture Limits
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#232A38] text-sm">
              {SPECS.map((row) => (
                <tr key={row.label}>
                  <td className="py-3.5 pr-4 font-medium text-[#0F172A] dark:text-[#F1F5F9] whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-[#1D4ED8] dark:text-[#60A5FA] whitespace-nowrap tabular-nums">
                    {row.value}
                  </td>
                  <td className="py-3.5 pl-4 text-[#475569] dark:text-[#94A3B8]">{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3-Step Deploy Instructions + Config */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-6">
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9] pb-3 border-b border-[#E4E7EC] dark:border-[#232A38]">
            Three Steps to Go Live
          </h2>
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">01. Push to GitHub</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
              Commit this repository including <span className="font-mono text-[0.9em]">api/proxy.ts</span>,{' '}
              <span className="font-mono text-[0.9em]">lib/proxyCore.ts</span>, and{' '}
              <span className="font-mono text-[0.9em]">vercel.json</span>.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">02. Import in Vercel</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
              Select your repo on Vercel Hobby. Vite is detected automatically and zero environment variables or
              databases are required.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">03. Start Browsing</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
              Your site serves globally from Vercel&rsquo;s CDN while every website fetch routes through your single{' '}
              <span className="font-mono text-[0.9em]">/api/proxy</span> function.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-lg border border-[#E4E7EC] dark:border-[#232A38] bg-white dark:bg-[#121721] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E4E7EC] dark:border-[#232A38] flex items-center justify-between">
            <span className="text-xs font-mono text-[#475569] dark:text-[#CBD5E1]">vercel.json</span>
            <button
              type="button"
              onClick={handleCopyConfig}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-md border border-[#E4E7EC] dark:border-[#232A38] text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8F9FB] dark:hover:bg-[#1E2534] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed text-[#1E293B] dark:text-[#CBD5E1] overflow-x-auto bg-[#F8F9FB] dark:bg-[#0B0E14]">
            {VERCEL_CONFIG_SNIPPET}
          </pre>
        </div>
      </section>
    </main>
  );
}
