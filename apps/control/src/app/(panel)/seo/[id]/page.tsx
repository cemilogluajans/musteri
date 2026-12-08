'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, fmtDate, fmtDay, scoreClass, SEO_KIND_LABELS, SEO_PRIORITY_LABELS, SEO_TASK_STATUS_LABELS } from '@/lib/api';
import { SeoProjectForm, toPayload } from '@/components/SeoProjectForm';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Check { key: string; ok: boolean; severity: string; title: string; detail?: string }
interface Audit { id: string; kind: string; score: number | null; checks: Check[]; metrics: any; error: string | null; createdAt: string }
interface Task { id: string; title: string; description: string | null; priority: string; status: string; kind: string | null; isAuto: boolean; completedAt: string | null; verifiedAt: string | null; createdAt: string }
interface Detail {
  project: any;
  audits: Record<string, Audit | null>;
  history: { kind: string; score: number | null; createdAt: string }[];
  tasks: Task[];
  reports: { id: string; periodStart: string; periodEnd: string; summary: string }[];
}

const PRIORITY_BADGE: Record<string, string> = {
  HIGH: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  MEDIUM: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  LOW: '',
};

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 120, h = 28;
  const d = points.map((p, i) => `${(i / (points.length - 1)) * w},${h - (p / 100) * h}`).join(' ');
  return <svg width={w} height={h} className="text-blue-500" aria-hidden><polyline fill="none" stroke="currentColor" strokeWidth="2" points={d} /></svg>;
}

function TaskItem({ t, onChange }: { t: Task; onChange: (id: string, body: object) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-b border-slate-100 py-2 dark:border-slate-800">
      <div className="flex flex-wrap items-start gap-2">
        <button className="flex-1 text-left" onClick={() => setOpen(!open)}>
          <span className={`badge mr-2 ${PRIORITY_BADGE[t.priority]}`}>{SEO_PRIORITY_LABELS[t.priority]}</span>
          {t.kind && <span className="badge mr-2">{SEO_KIND_LABELS[t.kind]}</span>}
          <span className={t.status === 'DONE' ? 'text-slate-500 line-through' : ''}>{t.title}</span>
          {t.status === 'DONE' && <span className="ml-2 text-xs text-green-600">{t.verifiedAt ? 'Doğrulandı ✓' : 'Doğrulama bekliyor'}</span>}
        </button>
        <div className="flex gap-1">
          {t.status === 'OPEN' && <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => onChange(t.id, { status: 'IN_PROGRESS' })}>Başladım</button>}
          {(t.status === 'OPEN' || t.status === 'IN_PROGRESS') && <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => onChange(t.id, { status: 'DONE' })}>Tamamlandı</button>}
          {(t.status === 'OPEN' || t.status === 'IN_PROGRESS') && <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => onChange(t.id, { status: 'DISMISSED' })}>Yoksay</button>}
          {(t.status === 'DONE' || t.status === 'DISMISSED') && <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => onChange(t.id, { status: 'OPEN' })}>Yeniden aç</button>}
        </div>
      </div>
      {open && t.description && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{t.description}</p>}
      {open && <p className="mt-1 text-xs text-slate-500">Açıldı: {fmtDate(t.createdAt)}{t.completedAt ? ` · Tamamlandı: ${fmtDate(t.completedAt)}` : ''}{t.isAuto ? ' · Otomatik' : ' · Elle eklendi'}</p>}
    </li>
  );
}

export default function SeoProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [tab, setTab] = useState<'active' | 'DONE' | 'DISMISSED'>('active');
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [newTask, setNewTask] = useState({ title: '', priority: 'MEDIUM' });

  const load = () => api<Detail>(`/seo/projects/${id}`).then(setD);
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function trigger(kind: 'audit' | 'report') {
    try {
      const r = await api<{ queued: boolean; reason?: string }>(`/seo/projects/${id}/${kind}`, { method: 'POST' });
      setMsg(r.queued ? (kind === 'audit' ? 'Analiz başladı; birkaç dakika içinde sonuçlar burada görünecek.' : 'Rapor hazırlanıyor; önce güncel analiz çalışır.') : r.reason ?? 'Kuyruğa alınamadı');
      setTimeout(load, 15_000);
    } catch (e) { setMsg((e as Error).message); }
  }

  async function changeTask(taskId: string, body: object) {
    await api(`/seo/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(body) });
    await load();
  }

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    await api(`/seo/projects/${id}/tasks`, { method: 'POST', body: JSON.stringify(newTask) });
    setNewTask({ title: '', priority: 'MEDIUM' });
    await load();
  }

  async function remove() {
    if (!window.confirm('Proje ve tüm geçmişi silinsin mi?')) return;
    await api(`/seo/projects/${id}`, { method: 'DELETE' });
    router.push('/seo');
  }

  if (!d) return <p>Yükleniyor…</p>;
  const p = d.project;
  const tasks = d.tasks.filter((t) => (tab === 'active' ? t.status === 'OPEN' || t.status === 'IN_PROGRESS' : t.status === tab));
  const counts = {
    active: d.tasks.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length,
    DONE: d.tasks.filter((t) => t.status === 'DONE').length,
    DISMISSED: d.tasks.filter((t) => t.status === 'DISMISSED').length,
  };
  const gsc = d.audits.SEARCH_CONSOLE?.metrics;
  const maps = d.audits.MAPS?.metrics;
  const kinds = (['SITE', 'MAPS', 'SEARCH_CONSOLE'] as const).filter((k) => d.audits[k] || (k === 'SITE' ? p.websiteUrl : k === 'MAPS' ? p.gbpLocationName || p.placeId : p.gscSiteUrl));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href="/seo" className="text-sm text-slate-500">← SEO Asistanı</Link>
          <h1 className="text-xl font-semibold">{p.name}</h1>
          <p className="text-sm text-slate-500">
            {p.websiteUrl && <a className="text-blue-600" href={p.websiteUrl} target="_blank" rel="noopener noreferrer">{p.websiteUrl}</a>}
            {p.city && <> · {p.city}</>} · Son analiz: {fmtDate(p.lastAuditAt)}
          </p>
          {p.keywords.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{p.keywords.map((k: string) => <span key={k} className="badge">{k}</span>)}</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => trigger('audit')}>Analizi çalıştır</button>
          <button className="btn-ghost" onClick={() => trigger('report')}>Rapor oluştur</button>
          <button className="btn-ghost" onClick={() => setEditing(!editing)}>{editing ? 'Düzenlemeyi kapat' : 'Düzenle'}</button>
        </div>
      </div>
      {msg && <div className="card text-sm">{msg}</div>}

      {editing && (
        <div className="space-y-2">
          <SeoProjectForm submitLabel="Kaydet" initial={{
            name: p.name, websiteUrl: p.websiteUrl ?? '', gscSiteUrl: p.gscSiteUrl ?? '', gbpLocationName: p.gbpLocationName ?? '', gbpAccountName: p.gbpAccountName ?? '',
            placeId: p.placeId ?? '', repo: p.repo ?? '', city: p.city ?? '', keywords: p.keywords.join(', '),
          }} onSubmit={async (v) => {
            await api(`/seo/projects/${id}`, { method: 'PATCH', body: JSON.stringify(toPayload(v)) });
            setEditing(false); await load();
          }} />
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={async () => { await api(`/seo/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !p.isActive }) }); await load(); }}>
              {p.isActive ? 'Otomatik analizi durdur' : 'Otomatik analizi aç'}
            </button>
            <button className="btn-danger" onClick={remove}>Projeyi sil</button>
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {kinds.map((k) => {
          const a = d.audits[k];
          const hist = d.history.filter((h) => h.kind === k && h.score != null).map((h) => h.score!);
          const failed = a?.checks.filter((c) => !c.ok).length ?? 0;
          return (
            <div key={k} className="card space-y-1">
              <div className="text-sm text-slate-500">{SEO_KIND_LABELS[k]}</div>
              <div className="flex items-end justify-between">
                <div className={`text-3xl font-semibold ${scoreClass(a?.score)}`}>{a?.score ?? '—'}<span className="text-base text-slate-400">/100</span></div>
                <Sparkline points={hist.slice(-20)} />
              </div>
              {a?.error ? <p className="text-xs text-red-600">{a.error}</p> : a ? <p className="text-xs text-slate-500">{a.checks.length - failed}/{a.checks.length} kontrol geçti · {fmtDate(a.createdAt)}</p> : <p className="text-xs text-slate-500">Analiz bekleniyor</p>}
            </div>
          );
        })}
      </div>

      <section className="card">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Görevler</h2>
          <div className="flex gap-1 text-sm">
            {([['active', 'Yapılacak'], ['DONE', 'Tamamlanan'], ['DISMISSED', 'Yoksayılan']] as const).map(([k, l]) => (
              <button key={k} className={`rounded-lg px-3 py-1 ${tab === k ? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`} onClick={() => setTab(k)}>
                {l} ({counts[k]})
              </button>
            ))}
          </div>
        </div>
        {tasks.length === 0 ? <p className="text-sm text-slate-500">{tab === 'active' ? 'Açık görev yok.' : 'Kayıt yok.'}</p> : (
          <ul className="text-sm">{tasks.map((t) => <TaskItem key={t.id} t={t} onChange={changeTask} />)}</ul>
        )}
        <p className="mt-2 text-xs text-slate-500">Tamamladığınız otomatik görevler bir sonraki analizde kontrol edilir: sorun gerçekten düzeldiyse &quot;Doğrulandı&quot; olur, düzelmediyse yeniden açılır.</p>
        <form onSubmit={addTask} className="mt-3 flex flex-wrap gap-2">
          <input className="input flex-1" placeholder="Elle görev ekle (ör. 5 yeni müşteri yorumu iste)" value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} />
          <select className="input !w-auto" value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })}>
            {Object.entries(SEO_PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn-ghost" disabled={newTask.title.trim().length < 3}>Ekle</button>
        </form>
      </section>

      {gsc && (
        <section className="card text-sm">
          <h2 className="mb-2 font-medium">Search Console (son 28 gün · {fmtDay(gsc.periodStart)} – {fmtDay(gsc.periodEnd)})</h2>
          <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {([['Tıklama', gsc.clicks, gsc.previous?.clicks, (x: number) => x.toLocaleString('tr-TR')], ['Gösterim', gsc.impressions, gsc.previous?.impressions, (x: number) => x.toLocaleString('tr-TR')],
              ['Tıklama oranı', gsc.ctr, gsc.previous?.ctr, (x: number) => `%${(x * 100).toFixed(1)}`], ['Ort. sıra', gsc.position, gsc.previous?.position, (x: number) => x?.toFixed(1) ?? '—']] as [string, number, number | undefined, (x: number) => string][]).map(([l, v, prev, f]) => (
              <div key={l}><div className="text-xs text-slate-500">{l}</div><div className="text-lg font-semibold">{v == null ? '—' : f(v)}</div>{prev != null && <div className="text-xs text-slate-500">önceki: {f(prev)}</div>}</div>
            ))}
          </div>
          <table className="table">
            <thead><tr><th>Sorgu</th><th>Tıklama</th><th>Gösterim</th><th>Sıra</th></tr></thead>
            <tbody>{(gsc.topQueries ?? []).slice(0, 15).map((r: any) => <tr key={r.keys[0]}><td>{r.keys[0]}</td><td>{r.clicks}</td><td>{r.impressions}</td><td>{r.position.toFixed(1)}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      {maps && (
        <section className="card space-y-1 text-sm">
          <h2 className="font-medium">Harita profili {maps.source === 'places' ? '(Places verisi)' : '(Business Profile)'}</h2>
          <p>{maps.title ?? '—'} · {maps.primaryCategory ?? 'Kategori yok'}</p>
          <p>Puan: {maps.rating ?? '—'} · Yorum: {maps.reviewCount ?? '—'}{maps.unansweredReviews != null && <> · Yanıtsız: {maps.unansweredReviews}</>} · Fotoğraf: {maps.photoCount ?? '—'}</p>
          <p>Telefon: {maps.phone ?? '—'} · Site: {maps.website ?? '—'}</p>
          {maps.mapsUri && <a className="text-blue-600" href={maps.mapsUri} target="_blank" rel="noopener noreferrer">Haritada aç</a>}
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {kinds.filter((k) => d.audits[k]?.checks.length).map((k) => (
          <section key={k} className="card text-sm">
            <h2 className="mb-2 font-medium">{SEO_KIND_LABELS[k]} kontrolleri</h2>
            <ul className="space-y-1">
              {d.audits[k]!.checks.filter((c) => !c.ok).map((c) => (
                <li key={c.key} className="flex gap-2">
                  <span className="text-red-600">✗</span>
                  <span>{c.title}{c.detail && <span className="block text-xs text-slate-500">{c.detail}</span>}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-green-700 dark:text-green-400">✓ {d.audits[k]!.checks.filter((c) => c.ok).length} kontrol sorunsuz geçti</p>
          </section>
        ))}
      </div>

      <section className="card text-sm">
        <h2 className="mb-2 font-medium">Raporlar</h2>
        {d.reports.length === 0 ? <p className="text-slate-500">Henüz rapor yok. &quot;Rapor oluştur&quot;a basın veya Otomasyon Ayarları&apos;ndan haftalık SEO raporunu açın.</p> : (
          <ul className="space-y-2">{d.reports.map((r) => (
            <li key={r.id}><Link className="font-medium text-blue-600" href={`/seo/rapor/${r.id}`}>{fmtDay(r.periodStart)} – {fmtDay(r.periodEnd)}</Link><p className="text-slate-600 dark:text-slate-300">{r.summary}</p></li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
