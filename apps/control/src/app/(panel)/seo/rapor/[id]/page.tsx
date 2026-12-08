'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, fmtDate, fmtDay, scoreClass, SEO_KIND_LABELS, SEO_PRIORITY_LABELS } from '@/lib/api';

/* eslint-disable @typescript-eslint/no-explicit-any */
const MAPS_LABELS: Record<string, string> = {
  CALL_CLICKS: 'Arama', WEBSITE_CLICKS: 'Site tıklaması', BUSINESS_DIRECTION_REQUESTS: 'Yol tarifi',
  BUSINESS_IMPRESSIONS_MOBILE_MAPS: 'Mobil harita gösterimi', BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 'Mobil arama gösterimi',
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS: 'Masaüstü harita gösterimi', BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: 'Masaüstü arama gösterimi',
};

function Delta({ cur, prev, invert = false }: { cur: number; prev: number | null | undefined; invert?: boolean }) {
  if (prev == null || prev === 0) return null;
  const p = ((cur - prev) / prev) * 100;
  const good = invert ? p < 0 : p > 0;
  return <span className={`ml-1 text-xs ${Math.abs(p) < 1 ? 'text-slate-500' : good ? 'text-green-600' : 'text-red-600'}`}>{p >= 0 ? '+' : ''}{p.toFixed(0)}%</span>;
}

export default function SeoReportPage() {
  const { id } = useParams<{ id: string }>();
  const [r, setR] = useState<any>(null);
  useEffect(() => { api<any>(`/seo/reports/${id}`).then(setR); }, [id]);
  if (!r) return <p>Yükleniyor…</p>;
  const d = r.data;
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-start justify-between gap-2 print:hidden">
        <Link href={`/seo/${r.project.id}`} className="text-sm text-slate-500">← {r.project.name}</Link>
        <button className="btn-ghost" onClick={() => window.print()}>Yazdır / PDF</button>
      </div>
      <div>
        <h1 className="text-xl font-semibold">{r.project.name} · Haftalık SEO raporu</h1>
        <p className="text-sm text-slate-500">{fmtDay(r.periodStart)} – {fmtDay(r.periodEnd)} · Hazırlanma: {fmtDate(r.createdAt)}</p>
      </div>
      <section className="card text-sm leading-relaxed">{r.summary}</section>

      {Object.keys(d.scores).length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-medium">Puanlar</h2>
          <div className="grid grid-cols-3 gap-3 text-center">
            {Object.entries(d.scores).map(([k, v]: [string, any]) => (
              <div key={k}>
                <div className={`text-2xl font-semibold ${scoreClass(v.now)}`}>{v.now ?? '—'}</div>
                <div className="text-xs text-slate-500">{SEO_KIND_LABELS[k]}{v.prev != null && ` · önceki ${v.prev}`}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {d.gsc && (
        <section className="card text-sm">
          <h2 className="mb-2 font-medium">Google aramaları (Search Console, 7 gün)</h2>
          <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div><div className="text-xs text-slate-500">Tıklama</div><b>{d.gsc.current.clicks}</b><Delta cur={d.gsc.current.clicks} prev={d.gsc.previous?.clicks} /></div>
            <div><div className="text-xs text-slate-500">Gösterim</div><b>{d.gsc.current.impressions}</b><Delta cur={d.gsc.current.impressions} prev={d.gsc.previous?.impressions} /></div>
            <div><div className="text-xs text-slate-500">Tıklama oranı</div><b>%{(d.gsc.current.ctr * 100).toFixed(1)}</b></div>
            <div><div className="text-xs text-slate-500">Ort. sıra</div><b>{d.gsc.current.position?.toFixed(1) ?? '—'}</b>{d.gsc.current.position != null && <Delta cur={d.gsc.current.position} prev={d.gsc.previous?.position} invert />}</div>
          </div>
          {d.gsc.current.topQueries.length > 0 && (
            <table className="table">
              <thead><tr><th>En çok görünen sorgular</th><th>Tıklama</th><th>Gösterim</th><th>Sıra</th></tr></thead>
              <tbody>{d.gsc.current.topQueries.map((q: any) => <tr key={q.keys[0]}><td>{q.keys[0]}</td><td>{q.clicks}</td><td>{q.impressions}</td><td>{q.position.toFixed(1)}</td></tr>)}</tbody>
            </table>
          )}
        </section>
      )}

      {d.maps && (
        <section className="card text-sm">
          <h2 className="mb-2 font-medium">Google Haritalar profili (7 gün)</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Object.entries(d.maps.current).map(([k, v]: [string, any]) => (
              <div key={k}><div className="text-xs text-slate-500">{MAPS_LABELS[k] ?? k}</div><b>{v}</b><Delta cur={v} prev={d.maps.previous?.[k]} /></div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card text-sm">
          <h2 className="mb-2 font-medium">Bu hafta tamamlananlar ({d.tasks.completed.length})</h2>
          {d.tasks.completed.length ? <ul className="list-disc space-y-1 pl-5">{d.tasks.completed.map((t: any, i: number) => <li key={i}>{t.title}{t.verified && <span className="ml-1 text-xs text-green-600">doğrulandı</span>}</li>)}</ul> : <p className="text-slate-500">Yok.</p>}
        </section>
        <section className="card text-sm">
          <h2 className="mb-2 font-medium">Yeni tespit edilenler ({d.tasks.created.length})</h2>
          {d.tasks.created.length ? <ul className="list-disc space-y-1 pl-5">{d.tasks.created.map((t: any, i: number) => <li key={i}>{t.title}</li>)}</ul> : <p className="text-slate-500">Yok.</p>}
        </section>
      </div>

      <section className="card text-sm">
        <h2 className="mb-2 font-medium">Bu haftanın görevleri ({d.tasks.open} açık görevden öncelikliler)</h2>
        {d.tasks.next.length ? <ol className="list-decimal space-y-1 pl-5">{d.tasks.next.map((t: any) => <li key={t.id}>{t.title} <span className="text-xs text-slate-500">· {SEO_PRIORITY_LABELS[t.priority]}{t.kind ? ` · ${SEO_KIND_LABELS[t.kind]}` : ''}</span></li>)}</ol> : <p className="text-slate-500">Açık görev yok.</p>}
      </section>

      {d.errors?.length > 0 && <section className="card text-xs text-amber-700">{d.errors.map((e: string, i: number) => <p key={i}>{e}</p>)}</section>}
    </div>
  );
}
