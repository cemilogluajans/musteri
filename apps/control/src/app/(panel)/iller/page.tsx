'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

interface Province {
  id: string;
  name: string;
  plateCode: number;
  isActive: boolean;
  priority: number;
  districtsSyncedAt: string | null;
  _count: { districts: number; businesses: number };
}

export default function ProvincesPage() {
  const [items, setItems] = useState<Province[]>([]);
  const [filter, setFilter] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => api<Province[]>('/provinces').then(setItems);
  useEffect(() => { load(); }, []);

  const shown = useMemo(() => {
    const f = filter.toLocaleLowerCase('tr');
    return items.filter((p) => !f || p.name.toLocaleLowerCase('tr').includes(f) || String(p.plateCode).padStart(2, '0') === f);
  }, [items, filter]);
  const activeCount = items.filter((p) => p.isActive).length;

  async function patch(p: Province, data: Partial<Pick<Province, 'isActive' | 'priority'>>) {
    await api(`/provinces/${p.id}`, { method: 'PATCH', body: JSON.stringify(data) });
    if (data.isActive && !p.districtsSyncedAt) setMsg(`${p.name} açıldı. İlçeleri OpenStreetMap'ten çekiliyor.`);
    load();
  }
  async function bulk(isActive: boolean) {
    if (!confirm(isActive ? '81 ilin hepsi araştırmaya açılsın mı? Günlük görev sayısı çok artar.' : 'Bütün iller kapatılsın mı?')) return;
    await api('/provinces/bulk', { method: 'POST', body: JSON.stringify({ isActive }) });
    setMsg(isActive ? 'Bütün iller açıldı. İlçesi olmayan illerin ilçeleri bir sonraki günlük çalışmada çekilir.' : 'Bütün iller kapatıldı.');
    load();
  }
  async function sync(p: Province) {
    await api(`/provinces/${p.id}/sync-districts`, { method: 'POST' });
    setMsg(`${p.name} ilçeleri kuyruğa alındı.`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">İller ({activeCount} / {items.length} aktif)</h1>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => bulk(true)}>Hepsini aç</button>
          <button className="btn-ghost" onClick={() => bulk(false)}>Hepsini kapat</button>
        </div>
      </div>
      <p className="text-sm opacity-70">
        Araştırma sadece aktif illerde yapılır. Öncelik numarası küçük olan il önce taranır. Günlük görev sınırı varsa öncelikli iller önce dolar.
      </p>
      {msg && <div className="card text-sm">{msg}</div>}
      <input className="input max-w-xs" placeholder="İl adı veya plaka" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr><th>Plaka</th><th>İl</th><th>Durum</th><th>Öncelik</th><th className="text-right">İlçe</th><th className="text-right">İşletme</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td>{String(p.plateCode).padStart(2, '0')}</td>
                <td><Link className="underline" href={`/ilceler?il=${p.id}`}>{p.name}</Link></td>
                <td>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={p.isActive} onChange={(e) => patch(p, { isActive: e.target.checked })} />
                    {p.isActive ? 'Aktif' : 'Kapalı'}
                  </label>
                </td>
                <td>
                  <input
                    className="input w-20"
                    type="number"
                    min={0}
                    max={1000}
                    defaultValue={p.priority}
                    onBlur={(e) => { const v = Number(e.target.value); if (v !== p.priority) patch(p, { priority: v }); }}
                  />
                </td>
                <td className="text-right">{p._count.districts || (p.districtsSyncedAt ? 0 : '—')}</td>
                <td className="text-right">{p._count.businesses}</td>
                <td className="text-right"><button className="btn-ghost" onClick={() => sync(p)}>İlçeleri güncelle</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs opacity-60">İlçe listeleri © OpenStreetMap katkıcıları (ODbL).</p>
    </div>
  );
}
