'use client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { api } from '@/lib/api';

interface District {
  id: string;
  name: string;
  isActive: boolean;
  province: { id: string; name: string; isActive: boolean };
  _count: { businesses: number };
}

function Districts() {
  const params = useSearchParams();
  const [provinces, setProvinces] = useState<{ id: string; name: string; isActive: boolean }[]>([]);
  const [provinceId, setProvinceId] = useState(params.get('il') ?? '');
  const [items, setItems] = useState<District[]>([]);
  const load = () => api<District[]>(`/districts${provinceId ? `?provinceId=${encodeURIComponent(provinceId)}` : ''}`)
    .then((ds) => setItems(ds.sort((a, b) => a.province.name === b.province.name ? a.name.localeCompare(b.name, 'tr') : 0)));
  useEffect(() => { api<typeof provinces>('/provinces').then(setProvinces); }, []);
  useEffect(() => { load(); }, [provinceId]);

  async function toggle(d: District) {
    await api(`/districts/${d.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !d.isActive }) });
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">İlçeler ({items.length})</h1>
        <select className="input max-w-xs" value={provinceId} onChange={(e) => setProvinceId(e.target.value)}>
          <option value="">Bütün iller</option>
          {provinces.map((p) => <option key={p.id} value={p.id}>{p.name}{p.isActive ? '' : ' (kapalı)'}</option>)}
        </select>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>İl</th><th>İlçe</th><th>Araştırma</th><th className="text-right">İşletme sayısı</th></tr></thead>
          <tbody>
            {items.map((d) => (
              <tr key={d.id}>
                <td>{d.province.name}</td>
                <td>{d.name}</td>
                <td>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={d.isActive} onChange={() => toggle(d)} />
                    {d.isActive ? (d.province.isActive ? 'Açık' : 'Açık (il kapalı)') : 'Kapalı'}
                  </label>
                </td>
                <td className="text-right">{d._count.businesses}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DistrictsPage() {
  return <Suspense><Districts /></Suspense>;
}
