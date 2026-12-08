'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface OutreachSettings { dailyCap: number; sendStartHour: number; sendEndHour: number }

function OutreachSettingsCard() {
  const [s, setS] = useState<OutreachSettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { api<OutreachSettings>('/settings/outreach').then(setS); }, []);
  if (!s) return null;
  const num = (k: keyof OutreachSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try { await api('/settings/outreach', { method: 'PATCH', body: JSON.stringify(s) }); setMsg('Kaydedildi.'); }
    catch (err) { setMsg((err as Error).message); }
  }
  return (
    <form onSubmit={save} className="card space-y-3 text-sm">
      <h2 className="font-medium">WhatsApp gönderim kuralları</h2>
      <p className="text-slate-500">Yeni bir numarayla günde çok fazla kişiye ilk mesaj atmak numaranın kısıtlanmasına yol açabilir. Düşük başlayıp yavaş artırmak daha güvenli.</p>
      <label className="block">Günlük en fazla ilk mesaj
        <input className="input mt-1" type="number" min={1} max={200} value={s.dailyCap} onChange={num('dailyCap')} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">Başlangıç saati
          <input className="input mt-1" type="number" min={0} max={23} value={s.sendStartHour} onChange={num('sendStartHour')} />
        </label>
        <label className="block">Bitiş saati
          <input className="input mt-1" type="number" min={1} max={24} value={s.sendEndHour} onChange={num('sendEndHour')} />
        </label>
      </div>
      <button className="btn-primary">Kaydet</button>
      {msg && <p className="text-slate-500">{msg}</p>}
    </form>
  );
}

export default function SettingsPage() {
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  async function start() {
    setSetup(await api('/auth/2fa/setup', { method: 'POST' }));
    setMsg(null);
  }
  async function enable(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) });
      setMsg('İki faktörlü doğrulama açıldı. Bir sonraki girişte kod istenecek.');
      setSetup(null);
    } catch (err) { setMsg((err as Error).message); }
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">Genel Ayarlar</h1>
      <OutreachSettingsCard />
      <section className="card space-y-3 text-sm">
        <h2 className="font-medium">İki faktörlü doğrulama</h2>
        {!setup ? (
          <button className="btn-primary" onClick={start}>Kurulumu başlat</button>
        ) : (
          <form onSubmit={enable} className="space-y-2">
            <p>Google Authenticator veya benzeri bir uygulamaya bu anahtarı ekleyin:</p>
            <code className="block break-all rounded bg-slate-100 p-2 dark:bg-slate-800">{setup.secret}</code>
            <p className="text-xs text-slate-500">Uygulamada &quot;anahtarı elle gir&quot; seçeneğini kullanabilirsiniz.</p>
            <input className="input" inputMode="numeric" pattern="\d{6}" placeholder="6 haneli kod" value={code} onChange={(e) => setCode(e.target.value)} required />
            <button className="btn-primary">Etkinleştir</button>
          </form>
        )}
        {msg && <p className="text-slate-500">{msg}</p>}
      </section>
    </div>
  );
}
