'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, STATUS_LABELS } from '@/lib/api';

interface Message { id: string; direction: 'INBOUND' | 'OUTBOUND'; sender: 'AI' | 'HUMAN' | 'BUSINESS' | 'SYSTEM'; body: string; sentAt: string; status: string | null }
interface ConvRow {
  id: string; waContact: string; humanTakeover: boolean; aiEnabled: boolean; lastMessageAt: string | null; windowExpiresAt: string | null;
  business: { id: string; name: string; status: string; sector: { name: string } };
  messages: Message[];
}
interface ConvDetail extends ConvRow {
  intents: { id: string; status: string; confidence: number; summary: string | null; createdAt: string }[];
  business: ConvRow['business'] & { demos: { previewUrl: string | null }[]; leads: { summary: string | null; callbacks: { preferredAt: string | null; completedAt: string | null }[] }[] };
}

const WA_STATUS: Record<string, string> = { sent: 'gönderildi', delivered: 'teslim edildi', read: 'okundu', failed: 'gönderilemedi' };
const TZ = { timeZone: 'Europe/Istanbul' } as const;
const SENDER: Record<Message['sender'], string> = { AI: 'Yapay zekâ', HUMAN: 'Ekip', BUSINESS: 'İşletme', SYSTEM: 'Sistem' };

function Conversations() {
  const params = useSearchParams();
  const [filter, setFilter] = useState<'all' | 'needs_human' | 'ai'>('all');
  const [rows, setRows] = useState<ConvRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConvDetail | null>(null);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const loadList = useCallback(() => {
    const b = params.get('isletme');
    api<ConvRow[]>(`/conversations?filter=${filter}${b ? `&businessId=${encodeURIComponent(b)}` : ''}`).then((r) => {
      setRows(r);
      if (!selected && r[0]) setSelected(r[0].id);
    });
  }, [filter, params, selected]);
  const loadDetail = useCallback(() => { if (selected) api<ConvDetail>(`/conversations/${selected}`).then(setDetail); }, [selected]);
  useEffect(() => { loadList(); const t = setInterval(loadList, 15_000); return () => clearInterval(t); }, [loadList]);
  useEffect(() => { loadDetail(); const t = setInterval(loadDetail, 10_000); return () => clearInterval(t); }, [loadDetail]);

  async function patch(data: Partial<Pick<ConvRow, 'humanTakeover' | 'aiEnabled'>>) {
    try { await api(`/conversations/${selected}`, { method: 'PATCH', body: JSON.stringify(data) }); setMsg(null); } catch (e) { setMsg((e as Error).message); }
    loadDetail(); loadList();
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    try { await api(`/conversations/${selected}/messages`, { method: 'POST', body: JSON.stringify({ text }) }); setText(''); setMsg(null); } catch (err) { setMsg((err as Error).message); }
    loadDetail();
  }

  const windowOpen = detail?.windowExpiresAt ? new Date(detail.windowExpiresAt) > new Date() : false;
  const lead = detail?.business.leads[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Konuşmalar</h1>
        <div className="flex gap-2">
          {([['all', 'Tümü'], ['needs_human', 'Ekip devraldı'], ['ai', 'Yapay zekâda']] as const).map(([k, l]) => (
            <button key={k} className={filter === k ? 'btn-primary' : 'btn-ghost'} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="card max-h-[75vh] space-y-1 overflow-y-auto p-2">
          {rows.length === 0 && <p className="p-3 text-sm text-slate-500">Henüz konuşma yok. İşletmeler teklife cevap verdikçe burada görünür.</p>}
          {rows.map((c) => (
            <button key={c.id} onClick={() => setSelected(c.id)} className={`w-full rounded-lg p-3 text-left text-sm ${selected === c.id ? 'bg-blue-50 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-900'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{c.business.name}</span>
                {c.humanTakeover && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800">Ekip</span>}
              </div>
              <div className="truncate text-slate-500">{c.messages[0]?.body ?? '—'}</div>
              <div className="text-xs text-slate-400">{STATUS_LABELS[c.business.status] ?? c.business.status}</div>
            </button>
          ))}
        </div>
        {detail && (
          <div className="card flex max-h-[75vh] flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <Link className="font-medium underline" href={`/isletmeler/${detail.business.id}`}>{detail.business.name}</Link>
                <div className="text-sm text-slate-500">{detail.business.sector.name} · {detail.waContact} · {STATUS_LABELS[detail.business.status] ?? detail.business.status}</div>
                {lead && <div className="text-sm">Özet: {lead.summary ?? '—'}{lead.callbacks[0]?.preferredAt ? ` · Uygun zaman: ${lead.callbacks[0].preferredAt}` : ''}</div>}
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.business.demos[0]?.previewUrl && <a className="btn-ghost" href={detail.business.demos[0].previewUrl} target="_blank" rel="noreferrer">Demo</a>}
                {detail.humanTakeover
                  ? <button className="btn-ghost" onClick={() => patch({ humanTakeover: false })}>Yapay zekâya geri ver</button>
                  : <button className="btn-primary" onClick={() => patch({ humanTakeover: true })}>Konuşmayı devral</button>}
              </div>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {detail.messages.map((m) => (
                <div key={m.id} className={`flex ${m.direction === 'OUTBOUND' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${m.direction === 'OUTBOUND' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>
                    <div className="whitespace-pre-wrap">{m.body}</div>
                    <div className={`mt-1 text-[11px] ${m.direction === 'OUTBOUND' ? 'text-blue-100' : 'text-slate-500'}`}>
                      {SENDER[m.sender]} · {new Date(m.sentAt).toLocaleString('tr-TR', TZ)}{m.status ? ` · ${WA_STATUS[m.status] ?? m.status}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {msg && <p className="text-sm text-red-600">{msg}</p>}
            <form onSubmit={send} className="flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <input className="input" disabled={!windowOpen} placeholder={windowOpen ? 'Mesaj yaz (gönderince konuşmayı ekip devralır)' : '24 saatlik pencere kapalı. İşletme yazınca yeniden açılır.'} value={text} onChange={(e) => setText(e.target.value)} />
              <button className="btn-primary" disabled={!windowOpen || !text.trim()}>Gönder</button>
            </form>
            {detail.intents.length > 0 && (
              <details className="text-xs text-slate-500">
                <summary>Niyet geçmişi</summary>
                <ul className="mt-1 space-y-1">{detail.intents.map((i) => <li key={i.id}>{new Date(i.createdAt).toLocaleString('tr-TR', TZ)}: {STATUS_LABELS[i.status] ?? i.status} (%{Math.round(i.confidence * 100)}) {i.summary}</li>)}</ul>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ConversationsPage() {
  return <Suspense><Conversations /></Suspense>;
}
