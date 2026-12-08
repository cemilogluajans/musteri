'use client';
import { useEffect, useState } from 'react';
import { api, STATUS_LABELS } from '@/lib/api';

interface Overview {
  totalBusinesses: number;
  todayBusinesses: number;
  activeSector: string | null;
  researchProgress: { done: number; total: number } | null;
  publishedDemos: number;
  byStatus: Record<string, number>;
  emergencyStop: boolean;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="card">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () => api<Overview>('/overview').then(setData).catch((e) => setError(e.message));
    load();
    const t = setInterval(load, 15_000); // canlıya yakın güncelleme
    return () => clearInterval(t);
  }, []);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!data) return <p>Yükleniyor…</p>;

  const p = data.researchProgress;
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Genel Bakış</h1>
      {data.emergencyStop && <div className="rounded-lg bg-red-100 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">Acil durdurma aktif: hiçbir otomasyon çalışmıyor.</div>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Toplam işletme" value={data.totalBusinesses} />
        <Stat label="Bugün bulunan" value={data.todayBusinesses} />
        <Stat label="Aktif araştırma sektörü" value={data.activeSector ?? '—'} />
        <Stat label="Araştırma ilerlemesi" value={p ? `${p.done} / ${p.total}` : 'Bugün çalışmadı'} />
        <Stat label="Yayındaki demo siteler" value={data.publishedDemos} />
      </div>
      <div className="card">
        <h2 className="mb-3 font-medium">Müşteri durumları</h2>
        {Object.keys(data.byStatus).length === 0 ? (
          <p className="text-sm text-slate-500">Henüz işletme kaydı yok. İlk araştırmayı İşletme Araştırmaları ekranından başlatabilirsin.</p>
        ) : (
          <table className="table">
            <tbody>
              {Object.entries(data.byStatus).map(([k, v]) => (
                <tr key={k}><td>{STATUS_LABELS[k] ?? k}</td><td className="text-right font-medium">{v}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
