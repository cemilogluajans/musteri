'use client';
import { useEffect, useState } from 'react';
import { api, fmtDate } from '@/lib/api';

interface Integration { key: string; label: string; fields: string[]; isConfigured: boolean; status: string; updatedAt: string | null }

const FIELD_LABELS: Record<string, string> = {
  apiKey: 'API anahtarı', provider: 'Sağlayıcı', model: 'Model', accessToken: 'Erişim tokeni', phoneNumberId: 'Telefon numarası kimliği',
  wabaId: 'WhatsApp Business hesap kimliği', appSecret: 'Uygulama gizli anahtarı', verifyToken: 'Webhook doğrulama tokeni',
  clientId: 'OAuth istemci kimliği (Client ID)', clientSecret: 'OAuth istemci gizli anahtarı (Client secret)',
  botToken: 'Bot tokeni', allowedChatIds: 'Yetkili Telegram ID listesi (virgülle)',
};

function IntegrationCard({ item, onSaved }: { item: Integration; onSaved: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(`/integrations/${item.key}`, { method: 'PATCH', body: JSON.stringify(values) });
      setValues({}); setMsg('Kaydedildi'); onSaved();
    } catch (err) { setMsg((err as Error).message); }
  }
  return (
    <form onSubmit={save} className="card space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">{item.label}</h2>
        <span className={`badge ${item.isConfigured ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200' : ''}`}>{item.status}</span>
      </div>
      {item.fields.map((f) => (
        <label key={f} className="block space-y-1 text-sm">
          <span>{FIELD_LABELS[f] ?? f}</span>
          <input className="input" type={/key|token|secret/i.test(f) ? 'password' : 'text'} autoComplete="off" value={values[f] ?? ''} onChange={(e) => setValues({ ...values, [f]: e.target.value })}
            placeholder={item.isConfigured ? 'Kayıtlı (değiştirmek için yeni değer girin)' : ''} />
        </label>
      ))}
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={!Object.values(values).some(Boolean)}>Kaydet</button>
        {item.updatedAt && <span className="text-xs text-slate-500">Son güncelleme: {fmtDate(item.updatedAt)}</span>}
        {msg && <span className="text-xs text-slate-500">{msg}</span>}
      </div>
    </form>
  );
}

export default function IntegrationsPage() {
  const [items, setItems] = useState<Integration[]>([]);
  const load = () => api<Integration[]>('/integrations').then(setItems);
  useEffect(() => { void load(); }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">API Entegrasyonları</h1>
      <p className="text-sm text-slate-500">Anahtarlar şifrelenerek saklanır ve panelde bir daha gösterilmez.</p>
      <div className="grid gap-4 md:grid-cols-2">{items.map((i) => <IntegrationCard key={i.key} item={i} onSaved={load} />)}</div>
    </div>
  );
}
