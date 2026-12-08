'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export interface SeoProjectValues {
  name: string; websiteUrl: string; gscSiteUrl: string; gbpLocationName: string; gbpAccountName: string; placeId: string;
  repo: string; city: string; keywords: string;
}

export const EMPTY_PROJECT: SeoProjectValues = { name: '', websiteUrl: '', gscSiteUrl: '', gbpLocationName: '', gbpAccountName: '', placeId: '', repo: '', city: '', keywords: '' };

interface Site { siteUrl: string; permissionLevel: string }
interface Loc { account: string; accountName: string | null; name: string; title: string | null; address: string | null; websiteUri: string | null; placeId: string | null }
interface Place { id: string; name: string; address: string | null }

export function toPayload(v: SeoProjectValues) {
  return {
    name: v.name, websiteUrl: v.websiteUrl || null, gscSiteUrl: v.gscSiteUrl || null, gbpLocationName: v.gbpLocationName || null,
    gbpAccountName: v.gbpAccountName || null, placeId: v.placeId || null, repo: v.repo || null, city: v.city || null,
    keywords: v.keywords.split(/[,\n]/).map((k) => k.trim()).filter(Boolean),
  };
}

export function SeoProjectForm({ initial, submitLabel, onSubmit }: { initial: SeoProjectValues; submitLabel: string; onSubmit: (v: SeoProjectValues) => Promise<void> }) {
  const [v, setV] = useState(initial);
  const [sites, setSites] = useState<Site[] | null>(null);
  const [locs, setLocs] = useState<Loc[] | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [placeQ, setPlaceQ] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ connected: boolean }>('/seo/google/status').then((s) => {
      if (!s.connected) return;
      api<Site[]>('/seo/google/sites').then(setSites).catch(() => setSites([]));
      api<Loc[]>('/seo/google/locations').then(setLocs).catch((e) => { setLocs([]); setLocError((e as Error).message); });
    }).catch(() => undefined);
  }, []);

  const set = (k: keyof SeoProjectValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  function pickLocation(name: string) {
    const l = locs?.find((x) => x.name === name);
    setV({
      ...v, gbpLocationName: name, gbpAccountName: l?.account ?? '', placeId: l?.placeId ?? v.placeId,
      name: v.name || l?.title || '', websiteUrl: v.websiteUrl || l?.websiteUri || '',
    });
  }

  async function searchPlaces() {
    try { setPlaces(await api<Place[]>(`/seo/places/search?q=${encodeURIComponent(placeQ)}`)); } catch (e) { setMsg((e as Error).message); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try { await onSubmit(v); } catch (err) { setMsg((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <section className="card space-y-3 text-sm">
        <h2 className="font-medium">Genel</h2>
        <label className="block space-y-1"><span>Proje adı *</span><input className="input" required value={v.name} onChange={set('name')} placeholder="ör. Cemiloğlu Ajans" /></label>
        <label className="block space-y-1"><span>Şehir / hizmet bölgesi</span><input className="input" value={v.city} onChange={set('city')} placeholder="ör. İstanbul Kadıköy" /></label>
        <label className="block space-y-1"><span>Hedef anahtar kelimeler (virgülle)</span><textarea className="input" rows={2} value={v.keywords} onChange={set('keywords')} placeholder="ör. kadıköy diş kliniği, implant kadıköy" /></label>
      </section>

      <section className="card space-y-3 text-sm">
        <h2 className="font-medium">İnternet sitesi</h2>
        <label className="block space-y-1"><span>Site adresi</span><input className="input" value={v.websiteUrl} onChange={set('websiteUrl')} placeholder="https://ornek.com" /></label>
        <label className="block space-y-1"><span>Search Console mülkü</span>
          {sites && sites.length > 0 ? (
            <select className="input" value={v.gscSiteUrl} onChange={set('gscSiteUrl')}>
              <option value="">Seçilmedi</option>
              {sites.map((s) => <option key={s.siteUrl} value={s.siteUrl}>{s.siteUrl}</option>)}
            </select>
          ) : <input className="input" value={v.gscSiteUrl} onChange={set('gscSiteUrl')} placeholder="sc-domain:ornek.com veya https://ornek.com/ (Google hesabı bağlanınca listeden seçilir)" />}
        </label>
        <label className="block space-y-1"><span>GitHub deposu (isteğe bağlı)</span><input className="input" value={v.repo} onChange={set('repo')} placeholder="kullanici/depo" /></label>
      </section>

      <section className="card space-y-3 text-sm">
        <h2 className="font-medium">Google Haritalar işletmesi</h2>
        {locs && locs.length > 0 && (
          <label className="block space-y-1"><span>Business Profile konumu</span>
            <select className="input" value={v.gbpLocationName} onChange={(e) => pickLocation(e.target.value)}>
              <option value="">Seçilmedi</option>
              {locs.map((l) => <option key={l.name} value={l.name}>{l.title ?? l.name}{l.address ? ` · ${l.address}` : ''}</option>)}
            </select>
          </label>
        )}
        {locError && <p className="text-xs text-amber-600">{locError}. Business Profile API onayı gelene kadar işletmeyi aşağıdan Places ile bulabilirsiniz.</p>}
        <div className="space-y-1">
          <span>Haritada ara (Places)</span>
          <div className="flex gap-2">
            <input className="input" value={placeQ} onChange={(e) => setPlaceQ(e.target.value)} placeholder="İşletme adı ve semt" />
            <button type="button" className="btn-ghost" onClick={searchPlaces} disabled={placeQ.length < 2}>Ara</button>
          </div>
          {places.map((p) => (
            <button type="button" key={p.id} onClick={() => { setV({ ...v, placeId: p.id, name: v.name || p.name }); setPlaces([]); }}
              className="block w-full rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
              <b>{p.name}</b> <span className="text-slate-500">{p.address}</span>
            </button>
          ))}
        </div>
        <label className="block space-y-1"><span>Place ID</span><input className="input" value={v.placeId} onChange={set('placeId')} placeholder="Listeden seçince dolar" /></label>
      </section>

      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={busy}>{busy ? 'Kaydediliyor…' : submitLabel}</button>
        {msg && <span className="text-sm text-red-600">{msg}</span>}
      </div>
    </form>
  );
}
