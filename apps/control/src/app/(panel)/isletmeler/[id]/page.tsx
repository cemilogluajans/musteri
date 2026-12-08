'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ANALYSIS_LABELS, fmtDate, STATUS_LABELS } from '@/lib/api';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [b, setB] = useState<any>(null);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => api<any>(`/businesses/${id}`).then((r) => { setB(r); setStatus(r.status); });
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    try {
      await api(`/businesses/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, note: note || undefined }) });
      setNote('');
      setMsg('Kaydedildi');
      await load();
    } catch (e) { setMsg((e as Error).message); }
  }

  if (!b) return <p>Yükleniyor…</p>;
  const audit = b.websiteAudits[0];
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">{b.name}</h1>
        <p className="text-sm text-slate-500">{b.sector.name} · {b.district?.name ?? 'İlçe bilinmiyor'} · <span className="badge">{STATUS_LABELS[b.status]}</span></p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-2 text-sm">
          <h2 className="font-medium">İşletme bilgileri</h2>
          <p>Adres: {b.address ?? 'Bilinmiyor'}</p>
          <p>Mahalle: {b.neighborhood ?? 'Bilinmiyor'}</p>
          <p>Telefon: {b.normalizedPhone ?? 'Bilinmiyor'}</p>
          <p>E-posta: {b.contacts.find((c: any) => c.channel === 'EMAIL')?.value ?? 'Bilinmiyor'}</p>
          <p>İnternet sitesi: {b.websiteUrl ? <a className="text-blue-600" href={b.websiteUrl} target="_blank" rel="noopener noreferrer">{b.websiteUrl}</a> : 'Bulunamadı'}</p>
          <p>Son kontrol: {fmtDate(b.lastCheckedAt)}</p>
        </section>
        <section className="card space-y-2 text-sm">
          <h2 className="font-medium">Harita bağlantıları ve kaynaklar</h2>
          {b.sources.map((s: any) => (
            <p key={s.id}>{s.provider}: {s.mapsUrl ? <a className="text-blue-600" href={s.mapsUrl} target="_blank" rel="noopener noreferrer">Haritada aç</a> : s.externalId}
              {s.rating != null && <> · Puan {s.rating} ({s.reviewCount ?? 0} yorum)</>}</p>
          ))}
        </section>
        <section className="card space-y-2 text-sm">
          <h2 className="font-medium">Dijital analiz</h2>
          {b.analysisClasses.length ? b.analysisClasses.map((a: string) => <span key={a} className="badge mr-1">{ANALYSIS_LABELS[a]}</span>) : <p className="text-slate-500">Analiz 2. aşamada eklenecek; bu işletme henüz analiz edilmedi.</p>}
          {audit && <p>Son site analizi: {fmtDate(audit.auditedAt)}</p>}
          {b.aiNotes && <p className="whitespace-pre-wrap">{b.aiNotes}</p>}
        </section>
        <section className="card space-y-2 text-sm">
          <h2 className="font-medium">Durum değiştir</h2>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <textarea className="input" rows={2} placeholder="Yönetici notu (isteğe bağlı)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn-primary" onClick={save}>Kaydet</button>
          {msg && <p className="text-slate-500">{msg}</p>}
        </section>
      </div>
      <section className="card text-sm">
        <h2 className="mb-2 font-medium">Yönetici notları</h2>
        {b.notes.length ? b.notes.map((n: any) => <p key={n.id} className="border-b border-slate-100 py-1 dark:border-slate-800">{fmtDate(n.createdAt)} · {n.author?.name ?? (n.isAi ? 'Yapay zekâ' : '')}: {n.body}</p>) : <p className="text-slate-500">Not yok.</p>}
      </section>
      <section className="card text-sm">
        <h2 className="mb-2 font-medium">İşlem geçmişi</h2>
        {b.history.length ? b.history.map((h: any) => <p key={h.id}>{fmtDate(h.createdAt)} · {h.action} {h.after?.status ? `→ ${STATUS_LABELS[h.after.status]}` : ''}</p>) : <p className="text-slate-500">Kayıt yok.</p>}
      </section>
    </div>
  );
}
