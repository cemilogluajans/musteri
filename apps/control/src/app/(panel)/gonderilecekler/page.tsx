'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ANALYSIS_LABELS } from '@/lib/api';

type Status = 'QUEUED' | 'OPENED' | 'SENT' | 'SKIPPED' | 'BLOCKED';
interface Item {
  id: string;
  phone: string;
  body: string;
  status: Status;
  openedAt: string | null;
  sentAt: string | null;
  skippedReason: string | null;
  business: {
    id: string; name: string; analysisClasses: string[]; websiteUrl: string | null;
    sector: { name: string }; district: { name: string } | null; province: { name: string } | null;
    demos: { previewUrl: string | null }[];
  };
}
interface ListResponse {
  items: Item[];
  total: number;
  counts: { status: Status; _count: number }[];
  today: { used: number; cap: number; remaining: number };
  hours: { start: number; end: number; open: boolean };
}

const TABS: [Status, string][] = [['QUEUED', 'Bekleyenler'], ['OPENED', 'Açıldı, onay bekliyor'], ['SENT', 'Gönderildi'], ['SKIPPED', 'Atlananlar'], ['BLOCKED', 'Engellenenler']];

function formatPhone(e164: string) {
  const d = e164.replace('+90', '0');
  return d.replace(/^(\d{4})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
}

export default function OutreachPage() {
  const [status, setStatus] = useState<Status>('QUEUED');
  const [data, setData] = useState<ListResponse | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => api<ListResponse>(`/outreach?status=${status}`).then(setData), [status]);
  useEffect(() => { load(); }, [load]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    try { await fn(); if (ok) setMsg(ok); } catch (err) { setMsg((err as Error).message); }
    load();
  }

  async function openWhatsapp(item: Item) {
    // Pencereyi kullanıcı tıklamasıyla hemen aç, bağlantıyı sonra ver (açılır pencere engelleyicisine takılmaz).
    const win = window.open('about:blank', '_blank');
    try {
      const { waUrl } = await api<{ waUrl: string }>(`/outreach/${item.id}/open`, { method: 'POST' });
      if (win) win.location.href = waUrl; else window.location.href = waUrl;
      setMsg(`${item.business.name} için WhatsApp açıldı. Mesajı gönderdikten sonra "Gönderdim" düğmesine bas.`);
    } catch (err) {
      win?.close();
      setMsg((err as Error).message);
    }
    load();
  }

  const count = (s: Status) => data?.counts.find((c) => c.status === s)?._count ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Gönderilecekler</h1>
        {data && (
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="card py-2">Bugün: <b>{data.today.used}</b> / {data.today.cap} gönderim</span>
            <span className={`card py-2 ${data.hours.open ? '' : 'text-amber-600'}`}>
              Gönderim saatleri {data.hours.start}:00 ile {data.hours.end}:00 arası {data.hours.open ? '' : '(şu an kapalı)'}
            </span>
          </div>
        )}
      </div>
      <p className="text-sm text-slate-500">
        Mesajı sistem göndermez. &quot;WhatsApp&apos;ta aç&quot; dediğinde mesaj WhatsApp Business uygulamasında hazır açılır, sen gönderirsin.
        Her işletmeye ilk teklif bir kez gönderilir. İşletme istemediğini söylerse &quot;İletişim istemiyor&quot; ile kalıcı olarak engelle.
      </p>
      <div className="flex flex-wrap gap-2">
        {TABS.map(([s, label]) => (
          <button key={s} className={s === status ? 'btn-primary' : 'btn-ghost'} onClick={() => setStatus(s)}>{label} ({count(s)})</button>
        ))}
      </div>
      {msg && <div className="card text-sm">{msg}</div>}
      {data && data.items.length === 0 && <div className="card text-sm text-slate-500">Bu listede kayıt yok.</div>}
      <div className="grid gap-3 lg:grid-cols-2">
        {data?.items.map((item) => {
          const b = item.business;
          const demo = b.demos[0]?.previewUrl;
          return (
            <div key={item.id} className="card space-y-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link href={`/isletmeler/${b.id}`} className="font-medium underline">{b.name}</Link>
                  <div className="text-slate-500">{b.sector.name} · {[b.district?.name, b.province?.name].filter(Boolean).join(', ')} · {formatPhone(item.phone)}</div>
                </div>
                {demo && <a className="btn-ghost" href={demo} target="_blank" rel="noreferrer">Demoyu gör</a>}
              </div>
              <div className="flex flex-wrap gap-1">
                {b.analysisClasses.map((c) => <span key={c} className="rounded bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">{ANALYSIS_LABELS[c] ?? c}</span>)}
              </div>
              {editing === item.id ? (
                <div className="space-y-2">
                  <textarea className="input min-h-48 font-mono text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} />
                  <div className="flex gap-2">
                    <button className="btn-primary" onClick={() => run(async () => { await api(`/outreach/${item.id}`, { method: 'PATCH', body: JSON.stringify({ body: draft }) }); setEditing(null); }, 'Mesaj kaydedildi.')}>Kaydet</button>
                    <button className="btn-ghost" onClick={() => setEditing(null)}>Vazgeç</button>
                  </div>
                </div>
              ) : (
                <pre className="whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-sm dark:bg-slate-900">{item.body}</pre>
              )}
              <div className="flex flex-wrap gap-2">
                {item.status === 'QUEUED' && editing !== item.id && (
                  <>
                    <button className="btn-primary" disabled={!data.hours.open || data.today.remaining === 0} onClick={() => openWhatsapp(item)}>WhatsApp&apos;ta aç</button>
                    <button className="btn-ghost" onClick={() => { setEditing(item.id); setDraft(item.body); }}>Mesajı düzenle</button>
                    <button className="btn-ghost" onClick={() => run(() => api(`/outreach/${item.id}/skip`, { method: 'POST', body: '{}' }), 'Atlandı.')}>Atla</button>
                  </>
                )}
                {item.status === 'OPENED' && (
                  <>
                    <button className="btn-primary" onClick={() => run(() => api(`/outreach/${item.id}/sent`, { method: 'POST' }), 'Gönderildi olarak işaretlendi.')}>Gönderdim</button>
                    <button className="btn-ghost" onClick={() => openWhatsapp(item)}>Tekrar aç</button>
                    <button className="btn-ghost" onClick={() => run(() => api(`/outreach/${item.id}/cancel`, { method: 'POST' }), 'Kuyruğa geri alındı.')}>Göndermedim</button>
                  </>
                )}
                {(item.status === 'QUEUED' || item.status === 'OPENED' || item.status === 'SENT') && (
                  <button className="btn-danger" onClick={() => { if (confirm(`${b.name} kalıcı olarak engellensin mi? Bu numaraya bir daha yazılmaz.`)) run(() => api(`/outreach/${item.id}/opt-out`, { method: 'POST', body: '{}' }), 'Kalıcı olarak engellendi.'); }}>İletişim istemiyor</button>
                )}
                {item.sentAt && <span className="self-center text-xs text-slate-500">Gönderildi: {new Date(item.sentAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span>}
                {item.skippedReason && <span className="self-center text-xs text-slate-500">Neden: {item.skippedReason === 'opted_out' ? 'İletişim istemiyor' : item.skippedReason}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
