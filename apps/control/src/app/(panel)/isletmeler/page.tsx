'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, ANALYSIS_LABELS, BASE, fmtDate, STATUS_LABELS } from '@/lib/api';

interface Row {
  id: string; name: string; normalizedPhone: string | null; websiteUrl: string | null; status: string;
  analysisClasses: string[]; updatedAt: string;
  sector: { name: string }; district: { name: string } | null; province: { name: string } | null;
  contacts: { value: string }[]; demos: { previewUrl: string | null }[];
}
interface Opt { id: string; name: string }

export default function BusinessesPage() {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; items: Row[]; pageSize: number } | null>(null);
  const [sectors, setSectors] = useState<Opt[]>([]);
  const [districts, setDistricts] = useState<Opt[]>([]);
  const [provinces, setProvinces] = useState<Opt[]>([]);

  const qs = useCallback((extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), ...extra });
    return p.toString();
  }, [filters]);

  useEffect(() => {
    api<Opt[]>('/sectors').then(setSectors);
    api<Opt[]>('/provinces').then((ps) => setProvinces(ps.filter((p) => (p as Opt & { _count: { businesses: number } })._count.businesses > 0 || (p as Opt & { isActive: boolean }).isActive)));
  }, []);

  useEffect(() => {
    api<Opt[]>(`/districts${filters.provinceId ? `?provinceId=${encodeURIComponent(filters.provinceId)}` : ''}`).then(setDistricts);
  }, [filters.provinceId]);

  useEffect(() => {
    api<{ total: number; items: Row[]; pageSize: number }>(`/businesses?${qs({ page: String(page) })}`).then(setData);
  }, [qs, page]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setPage(1); setFilters({ ...filters, [k]: e.target.value }); };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">İşletmeler {data && <span className="text-slate-500">({data.total})</span>}</h1>
        <div className="flex gap-2">
          <a className="btn-ghost" href={`${BASE}/businesses/export?${qs({ format: 'csv' })}`}>CSV indir</a>
          <a className="btn-ghost" href={`${BASE}/businesses/export?${qs({ format: 'xlsx' })}`}>Excel indir</a>
        </div>
      </div>
      <div className="card grid grid-cols-1 gap-2 md:grid-cols-6">
        <input className="input md:col-span-2" placeholder="Ad veya telefon ara" onChange={set('q')} />
        <select className="input" onChange={set('sectorId')}><option value="">Tüm sektörler</option>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select className="input" onChange={(e) => { setPage(1); setFilters({ ...filters, provinceId: e.target.value, districtId: '' }); }}><option value="">Tüm iller</option>{provinces.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select className="input" value={filters.districtId ?? ''} onChange={set('districtId')}><option value="">Tüm ilçeler</option>{districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select className="input" onChange={set('website')}><option value="">İnternet sitesi: tümü</option><option value="has">Sitesi olanlar</option><option value="none">Sitesi olmayanlar</option></select>
        <select className="input" onChange={set('status')}><option value="">Tüm durumlar</option>{Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="input" onChange={set('analysis')}><option value="">Dijital durum: tümü</option>{Object.entries(ANALYSIS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="input" type="date" title="Başlangıç tarihi" onChange={set('from')} />
        <input className="input" type="date" title="Bitiş tarihi" onChange={set('to')} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>İşletme adı</th><th>Sektör</th><th>İl / İlçe</th><th>Telefon</th><th>E-posta</th><th>İnternet sitesi</th><th>Dijital durum</th><th>Demo</th><th>Müşteri durumu</th><th>Son işlem</th></tr></thead>
          <tbody>
            {data?.items.map((b) => (
              <tr key={b.id}>
                <td><Link className="font-medium text-blue-600 hover:underline" href={`/isletmeler/${b.id}`}>{b.name}</Link></td>
                <td>{b.sector.name}</td>
                <td>{[b.province?.name, b.district?.name].filter(Boolean).join(' / ') || '—'}</td>
                <td>{b.normalizedPhone ?? '—'}</td>
                <td>{b.contacts[0]?.value ?? '—'}</td>
                <td>{b.websiteUrl ? <a className="text-blue-600 hover:underline" href={b.websiteUrl} target="_blank" rel="noopener noreferrer">Aç</a> : 'Bulunamadı'}</td>
                <td>{b.analysisClasses.length ? b.analysisClasses.map((a) => <span key={a} className="badge mr-1">{ANALYSIS_LABELS[a]}</span>) : <span className="text-slate-400">Analiz bekliyor</span>}</td>
                <td>{b.demos[0]?.previewUrl ? <a className="text-blue-600 hover:underline" href={b.demos[0].previewUrl} target="_blank" rel="noopener noreferrer">Demo</a> : '—'}</td>
                <td><span className="badge">{STATUS_LABELS[b.status]}</span></td>
                <td className="whitespace-nowrap">{fmtDate(b.updatedAt)}</td>
              </tr>
            ))}
            {data && data.items.length === 0 && <tr><td colSpan={10} className="py-8 text-center text-slate-500">Filtreye uyan işletme yok.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-2 text-sm">
        <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Önceki</button>
        <span>{page} / {pages}</span>
        <button className="btn-ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Sonraki</button>
      </div>
    </div>
  );
}
