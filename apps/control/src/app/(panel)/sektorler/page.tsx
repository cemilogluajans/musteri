'use client';
import { useEffect, useState } from 'react';
import { api, fmtDate } from '@/lib/api';

interface Sector {
  id: string; name: string; isActive: boolean; lastResearchedAt: string | null; businessesFound: number;
  businessesContacted: number; replyRate: number | null; conversionRate: number | null;
  aliases: { alias: string }[]; _count: { businesses: number };
}

const pct = (v: number | null) => (v == null ? '—' : `%${(v * 100).toFixed(1)}`);

export default function SectorsPage() {
  const [items, setItems] = useState<Sector[]>([]);
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<Sector[]>('/sectors').then(setItems);
  useEffect(() => { void load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/sectors', { method: 'POST', body: JSON.stringify({ name, aliases: aliases.split(',').map((s) => s.trim()).filter(Boolean) }) });
      setName(''); setAliases(''); setErr(null);
      await load();
    } catch (e) { setErr((e as Error).message); }
  }

  async function toggle(s: Sector) {
    await api(`/sectors/${s.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !s.isActive }) });
    await load();
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Sektörler ({items.length})</h1>
      <form onSubmit={add} className="card grid gap-2 md:grid-cols-4">
        <input className="input" placeholder="Yeni sektör adı" value={name} onChange={(e) => setName(e.target.value)} required />
        <input className="input md:col-span-2" placeholder="Arama terimleri, virgülle (ör. dişçi, diş kliniği)" value={aliases} onChange={(e) => setAliases(e.target.value)} />
        <button className="btn-primary justify-center">Ekle</button>
        {err && <p className="text-sm text-red-600 md:col-span-4">{err}</p>}
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Sektör</th><th>Arama terimleri</th><th>Son araştırma</th><th>Bulunan işletme</th><th>İletişim kurulan</th><th>Cevap oranı</th><th>Dönüşüm</th><th>Durum</th></tr></thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.name}</td>
                <td className="text-slate-500">{s.aliases.map((a) => a.alias).join(', ')}</td>
                <td>{fmtDate(s.lastResearchedAt)}</td>
                <td>{s._count.businesses}</td>
                <td>{s.businessesContacted}</td>
                <td>{pct(s.replyRate)}</td>
                <td>{pct(s.conversionRate)}</td>
                <td><button className="btn-ghost" onClick={() => toggle(s)}>{s.isActive ? 'Aktif' : 'Pasif'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
