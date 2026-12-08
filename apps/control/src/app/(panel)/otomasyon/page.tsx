'use client';
import { useEffect, useState } from 'react';
import { api, fmtDate } from '@/lib/api';

interface Item { key: string; label: string; enabled: boolean; schedule: string | null; lastRunAt: string | null; lastStatus: string | null }

// Bu aşamada çalışan otomasyonlar. Diğerleri ilgili aşamada etkinleşir.
const AVAILABLE = new Set(['sector_selection', 'research', 'website_audit', 'demo_generation', 'demo_publish', 'offer_queue', 'ai_replies', 'telegram_instant', 'telegram_daily']);
const BUNDLED: Record<string, string> = { map_audit: 'Site analiziyle birlikte çalışır' };

export default function AutomationPage() {
  const [data, setData] = useState<{ emergencyStop: boolean; items: Item[] } | null>(null);
  const load = () => api<typeof data>('/automation').then(setData);
  useEffect(() => { void load(); }, []);

  async function toggle(i: Item) {
    await api(`/automation/${i.key}`, { method: 'PATCH', body: JSON.stringify({ enabled: !i.enabled }) });
    await load();
  }
  async function setSchedule(i: Item, schedule: string) {
    await api(`/automation/${i.key}`, { method: 'PATCH', body: JSON.stringify({ schedule: schedule || null }) });
    await load();
  }
  async function emergency(stop: boolean) {
    await api(stop ? '/automation/emergency-stop' : '/automation/resume', { method: 'POST' });
    await load();
  }

  if (!data) return <p>Yükleniyor…</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Otomasyon Ayarları</h1>
        {data.emergencyStop
          ? <button className="btn-primary" onClick={() => emergency(false)}>Sistemi yeniden başlat</button>
          : <button className="btn-danger" onClick={() => emergency(true)}>ACİL DURDUR</button>}
      </div>
      {data.emergencyStop && <div className="rounded-lg bg-red-100 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">Acil durdurma aktif. Kuyruklar duraklatıldı.</div>}
      <p className="text-sm text-slate-500">Site analizi ve demo üretimi, açıksa her 10 dakikada bir sıradaki işletmeleri alır; önceki aşama bitmemiş işletmeye dokunmaz. Saatler Europe/Istanbul saat dilimindedir (cron biçimi: dakika saat gün ay haftanın günü). Bütün otomasyonlar varsayılan olarak kapalıdır.</p>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Otomasyon</th><th>Zamanlama</th><th>Son çalışma</th><th>Son durum</th><th>Durum</th></tr></thead>
          <tbody>
            {data.items.map((i) => {
              const available = AVAILABLE.has(i.key);
              return (
                <tr key={i.key} className={available ? '' : 'opacity-60'}>
                  <td>{i.label}</td>
                  <td>{available && i.schedule !== null
                    ? <input className="input max-w-[10rem]" defaultValue={i.schedule ?? ''} onBlur={(e) => e.target.value !== (i.schedule ?? '') && setSchedule(i, e.target.value)} />
                    : <span className="text-slate-500">{i.schedule ?? 'Olay bazlı'}</span>}</td>
                  <td>{fmtDate(i.lastRunAt)}</td>
                  <td className="text-slate-500">{i.lastStatus ?? '—'}</td>
                  <td>{available
                    ? <button className={i.enabled ? 'btn-primary' : 'btn-ghost'} onClick={() => toggle(i)}>{i.enabled ? 'Açık' : 'Kapalı'}</button>
                    : <span className="text-xs text-slate-500">{BUNDLED[i.key] ?? 'Sonraki aşamada'}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
