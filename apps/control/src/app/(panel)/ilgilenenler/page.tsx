'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, STATUS_LABELS } from '@/lib/api';

interface Lead {
  id: string; summary: string | null; availability: string | null; isCalled: boolean; createdAt: string;
  business: { id: string; name: string; normalizedPhone: string | null; status: string; sector: { name: string }; district: { name: string } | null; province: { name: string } | null; conversations: { id: string }[] };
  callbacks: { preferredAt: string | null; completedAt: string | null }[];
}

function phone(e164: string | null) {
  return e164 ? e164.replace(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/, '0$1 $2 $3 $4') : '—';
}

export default function LeadsPage() {
  const [open, setOpen] = useState<'1' | '0'>('1');
  const [items, setItems] = useState<Lead[]>([]);
  const load = useCallback(() => api<Lead[]>(`/leads?open=${open}`).then(setItems), [open]);
  useEffect(() => { load(); }, [load]);
  async function act(id: string, action: string) {
    await api(`/leads/${id}/${action}`, { method: 'POST' });
    load();
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">İlgilenen Müşteriler</h1>
        <div className="flex gap-2">
          <button className={open === '1' ? 'btn-primary' : 'btn-ghost'} onClick={() => setOpen('1')}>Aranacaklar</button>
          <button className={open === '0' ? 'btn-primary' : 'btn-ghost'} onClick={() => setOpen('0')}>Arananlar</button>
        </div>
      </div>
      <p className="text-sm text-slate-500">Yapay zekâ ilgilenen veya aranmak isteyen işletmeleri buraya ekler ve Telegram&apos;a bildirir. Fiyat, ödeme ve sözleşme konuşmaları her zaman ekipte kalır.</p>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>İşletme</th><th>Telefon</th><th>Özet</th><th>Uygun zaman</th><th>Durum</th><th></th></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={6} className="text-slate-500">Kayıt yok.</td></tr>}
            {items.map((l) => (
              <tr key={l.id}>
                <td>
                  <Link className="underline" href={`/isletmeler/${l.business.id}`}>{l.business.name}</Link>
                  <div className="text-xs text-slate-500">{l.business.sector.name} · {[l.business.district?.name, l.business.province?.name].filter(Boolean).join(', ')}</div>
                </td>
                <td className="whitespace-nowrap"><a className="underline" href={`tel:${l.business.normalizedPhone ?? ''}`}>{phone(l.business.normalizedPhone)}</a></td>
                <td>{l.summary ?? '—'}</td>
                <td>{l.callbacks[0]?.preferredAt ?? l.availability ?? '—'}</td>
                <td>{STATUS_LABELS[l.business.status] ?? l.business.status}</td>
                <td className="whitespace-nowrap text-right">
                  {l.business.conversations[0] && <Link className="btn-ghost" href={`/konusmalar?isletme=${l.business.id}`}>Konuşma</Link>}
                  {!l.isCalled && <button className="btn-ghost" onClick={() => act(l.id, 'called')}>Aradım</button>}
                  <button className="btn-ghost" onClick={() => act(l.id, 'won')}>Satış oldu</button>
                  <button className="btn-ghost" onClick={() => act(l.id, 'lost')}>İlgilenmiyor</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
