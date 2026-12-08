'use client';
import { useState } from 'react';
import { api } from '@/lib/api';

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
