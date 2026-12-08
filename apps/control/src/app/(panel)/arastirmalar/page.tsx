'use client';
import { useEffect, useState } from 'react';
import { api, fmtDate } from '@/lib/api';

interface Job {
  id: string; query: string; status: string; resultCount: number; newCount: number; duplicateCount: number;
  error: string | null; runDate: string; finishedAt: string | null;
  sector: { name: string }; district: { name: string };
}
const STATUS: Record<string, string> = { PENDING: 'Bekliyor', RUNNING: 'Çalışıyor', COMPLETED: 'Tamamlandı', FAILED: 'Başarısız', CANCELLED: 'İptal' };

export default function ResearchPage() {
  const [data, setData] = useState<{ items: Job[]; summary: { status: string; _count: number }[] } | null>(null);
  const [sectors, setSectors] = useState<{ id: string; name: string }[]>([]);
  const [sectorId, setSectorId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => api<typeof data>('/research/jobs').then(setData);
  useEffect(() => {
    void load();
    api<typeof sectors>('/sectors').then(setSectors);
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, []);

  async function run() {
    const r = await api<{ queued: boolean; reason?: string }>('/research/run', { method: 'POST', body: JSON.stringify(sectorId ? { sectorId } : {}) });
    setMsg(r.queued ? 'Araştırma kuyruğa alındı. Görevler birkaç saniye içinde aşağıda görünecek.' : `Başlatılamadı: ${r.reason}`);
    setTimeout(load, 2000);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">İşletme Araştırmaları</h1>
      <div className="card flex flex-wrap items-center gap-2">
        <select className="input max-w-xs" value={sectorId} onChange={(e) => setSectorId(e.target.value)}>
          <option value="">Sektörü sistem seçsin</option>
          {sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="btn-primary" onClick={run}>Araştırmayı şimdi başlat</button>
        {msg && <span className="text-sm text-slate-500">{msg}</span>}
      </div>
      {data && (
        <div className="flex flex-wrap gap-2 text-sm">
          {data.summary.map((s) => <span key={s.status} className="badge">{STATUS[s.status]}: {s._count}</span>)}
        </div>
      )}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Tarih</th><th>Sektör</th><th>İlçe</th><th>Sorgu</th><th>Durum</th><th>Sonuç</th><th>Yeni</th><th>Tekrarlanan</th><th>Hata</th></tr></thead>
          <tbody>
            {data?.items.map((j) => (
              <tr key={j.id}>
                <td className="whitespace-nowrap">{fmtDate(j.finishedAt ?? j.runDate)}</td>
                <td>{j.sector.name}</td><td>{j.district.name}</td><td className="text-slate-500">{j.query}</td>
                <td><span className="badge">{STATUS[j.status]}</span></td>
                <td>{j.resultCount}</td><td>{j.newCount}</td><td>{j.duplicateCount}</td>
                <td className="max-w-xs truncate text-red-600" title={j.error ?? ''}>{j.error ?? ''}</td>
              </tr>
            ))}
            {data && data.items.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-slate-500">Henüz araştırma yapılmadı.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
