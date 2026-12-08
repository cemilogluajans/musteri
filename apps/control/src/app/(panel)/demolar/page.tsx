'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, BASE, fmtDate } from '@/lib/api';

interface Demo {
  id: string; slug: string; previewUrl: string | null; status: string; createdAt: string; expiresAt: string | null;
  template: { key: string } | null; business: { id: string; name: string; sector: { name: string } }; _count: { analytics: number };
}
const STATUS: Record<string, string> = { DRAFT: 'Taslak', GENERATING: 'Hazırlanıyor', PUBLISHED: 'Yayında', FAILED: 'Kalite kontrolden geçemedi', UNPUBLISHED: 'Yayından kaldırıldı', EXPIRED: 'Süresi doldu' };

export default function DemosPage() {
  const [data, setData] = useState<{ total: number; items: Demo[]; summary: { status: string; _count: number }[] } | null>(null);
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => api<typeof data>(`/demos${status ? `?status=${status}` : ''}`).then(setData);
  useEffect(() => { void load(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(d: Demo, action: 'publish' | 'unpublish' | 'regenerate' | 'delete') {
    if (action === 'delete' && !window.confirm(`${d.business.name} demosu silinsin mi?`)) return;
    if (action === 'publish' || action === 'unpublish') await api(`/demos/${d.id}`, { method: 'PATCH', body: JSON.stringify({ status: action === 'publish' ? 'PUBLISHED' : 'UNPUBLISHED' }) });
    if (action === 'regenerate') await api(`/demos/${d.id}/regenerate`, { method: 'POST' });
    if (action === 'delete') await api(`/demos/${d.id}`, { method: 'DELETE' });
    setMsg(action === 'regenerate' ? 'Yeni demo kuyruğa alındı.' : 'Güncellendi.');
    await load();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Demo İnternet Siteleri {data && <span className="text-slate-500">({data.total})</span>}</h1>
      <div className="flex flex-wrap gap-2">
        <button className={status === '' ? 'btn-primary' : 'btn-ghost'} onClick={() => setStatus('')}>Tümü</button>
        {data?.summary.map((s) => (
          <button key={s.status} className={status === s.status ? 'btn-primary' : 'btn-ghost'} onClick={() => setStatus(s.status)}>{STATUS[s.status]}: {s._count}</button>
        ))}
      </div>
      {msg && <p className="text-sm text-slate-500">{msg}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>İşletme</th><th>Sektör</th><th>Şablon</th><th>Durum</th><th>Görüntülenme</th><th>Oluşturulma</th><th>Geçerlilik</th><th>İşlemler</th></tr></thead>
          <tbody>
            {data?.items.map((d) => (
              <tr key={d.id}>
                <td><Link className="font-medium text-blue-600 hover:underline" href={`/isletmeler/${d.business.id}`}>{d.business.name}</Link></td>
                <td>{d.business.sector.name}</td>
                <td className="text-slate-500">{d.template?.key ?? '—'}</td>
                <td><span className="badge">{STATUS[d.status]}</span></td>
                <td>{d._count.analytics}</td>
                <td className="whitespace-nowrap">{fmtDate(d.createdAt)}</td>
                <td className="whitespace-nowrap">{fmtDate(d.expiresAt)}</td>
                <td className="whitespace-nowrap space-x-1">
                  {d.previewUrl && d.status === 'PUBLISHED' && <a className="btn-ghost" href={d.previewUrl} target="_blank" rel="noopener noreferrer">Aç</a>}
                  {d.status === 'PUBLISHED' ? <button className="btn-ghost" onClick={() => act(d, 'unpublish')}>Yayından kaldır</button>
                    : (d.status === 'DRAFT' || d.status === 'UNPUBLISHED') && <button className="btn-ghost" onClick={() => act(d, 'publish')}>Yayınla</button>}
                  <button className="btn-ghost" onClick={() => act(d, 'regenerate')}>Yeniden oluştur</button>
                  <a className="btn-ghost" href={`${BASE}/demos/${d.id}/zip`}>ZIP</a>
                  <button className="btn-ghost text-red-600" onClick={() => act(d, 'delete')}>Sil</button>
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-500">Henüz demo yok. Otomasyon Ayarları'ndan demo üretimini açabilir veya işletme sayfasından tek tek oluşturabilirsin.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
