// Harici siteleri güvenli şekilde çeker: özel/iç ağ adreslerine istek atmaz, boyut ve süre sınırı uygular.
// Gelen içerik güvenilmeyen veri olarak işlenir.
import { lookup } from 'dns/promises';
import { isIP } from 'net';

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v === '::') return true;
    const mapped = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? isPrivateAddress(mapped[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

export async function assertPublicHost(hostname: string): Promise<void> {
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) throw new Error('İç ağ adresi engellendi');
  const addrs = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true });
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error('İç ağ adresi engellendi');
}

export interface FetchedPage {
  finalUrl: string;
  status: number;
  html: string;
  bytes: number;
  elapsedMs: number;
  https: boolean;
  headers: Record<string, string>;
}

export async function safeFetch(url: string, opts: { allowPrivate?: boolean; method?: 'GET' | 'HEAD' } = {}): Promise<FetchedPage> {
  let current = url;
  const started = Date.now();
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const u = new URL(current);
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Desteklenmeyen protokol');
    if (!opts.allowPrivate) await assertPublicHost(u.hostname);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(current, {
        method: opts.method ?? 'GET',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SiteAudit/1.0)', Accept: 'text/html,application/xhtml+xml' },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location')!, current).toString();
        continue;
      }
      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (reader && opts.method !== 'HEAD') {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > MAX_BYTES) { await reader.cancel(); break; }
          chunks.push(value);
        }
      }
      return {
        finalUrl: current,
        status: res.status,
        html: Buffer.concat(chunks).toString('utf8'),
        bytes,
        elapsedMs: Date.now() - started,
        https: u.protocol === 'https:',
        headers: Object.fromEntries(res.headers.entries()),
      };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Çok fazla yönlendirme');
}
