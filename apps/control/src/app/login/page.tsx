'use client';
import { useState } from 'react';
import { api } from '@/lib/api';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'password' | 'totp'>('password');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (step === 'password') {
        const r = await api<{ requires2fa: boolean }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        if (r.requires2fa) { setStep('totp'); return; }
      } else {
        await api('/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ code }) });
      }
      window.location.href = '/control';
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <h1 className="text-lg font-semibold">Kontrol Paneli</h1>
        {step === 'password' ? (
          <>
            <label className="block space-y-1 text-sm">
              <span>E-posta</span>
              <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="block space-y-1 text-sm">
              <span>Parola</span>
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
          </>
        ) : (
          <label className="block space-y-1 text-sm">
            <span>Doğrulama uygulamasındaki 6 haneli kod</span>
            <input className="input" inputMode="numeric" pattern="\d{6}" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
          </label>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>{step === 'password' ? 'Giriş yap' : 'Doğrula'}</button>
      </form>
    </main>
  );
}
