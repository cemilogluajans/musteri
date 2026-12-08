'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, fmtDate, scoreClass, SEO_KIND_LABELS } from '@/lib/api';

interface Project {
  id: string; name: string; websiteUrl: string | null; gscSiteUrl: string | null; gbpLocationName: string | null; placeId: string | null;
  isActive: boolean; lastAuditAt: string | null; scores: Record<string, number | null>; openTasks: number; doneTasks: number;
}
interface GoogleStatus { connected: boolean; email: string | null; clientConfigured: boolean }

export default function SeoProjectsPage() {
  const [items, setItems] = useState<Project[] | null>(null);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  useEffect(() => {
    api<Project[]>('/seo/projects').then(setItems);
    api<GoogleStatus>('/seo/google/status').then(setGoogle).catch(() => undefined);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">SEO Asistanı</h1>
          <p className="text-sm text-slate-500">Siteleriniz ve Google Haritalar profilleriniz: analiz, görevler, ilerleme ve haftalık rapor.</p>
        </div>
        <div className="flex gap-2">
          <Link className="btn-ghost" href="/seo/google">Google hesabı</Link>
          <Link className="btn-primary" href="/seo/yeni">Site / işletme ekle</Link>
        </div>
      </div>

      {google && !google.connected && (
        <div className="card border-amber-300 text-sm dark:border-amber-800">
          Google hesabı bağlı değil. Search Console verisi ve Business Profile analizi için <Link className="text-blue-600" href="/seo/google">hesabınızı bağlayın</Link>. Bağlamadan da site analizi ve (Places anahtarı varsa) harita analizi çalışır.
        </div>
      )}

      {!items ? <p>Yükleniyor…</p> : items.length === 0 ? (
        <div className="card text-sm text-slate-500">Henüz proje yok. &quot;Site / işletme ekle&quot; ile ilk sitenizi veya harita profilinizi ekleyin; eklendiği anda analiz başlar.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => (
            <Link key={p.id} href={`/seo/${p.id}`} className={`card block space-y-3 hover:border-blue-400 ${p.isActive ? '' : 'opacity-60'}`}>
              <div>
                <div className="font-medium">{p.name}</div>
                <div className="truncate text-xs text-slate-500">{p.websiteUrl ?? p.gscSiteUrl ?? (p.gbpLocationName || p.placeId ? 'Harita profili' : '')}</div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                {(['SITE', 'MAPS', 'SEARCH_CONSOLE'] as const).map((k) => (
                  <div key={k}>
                    <div className={`text-2xl font-semibold ${scoreClass(p.scores[k])}`}>{p.scores[k] ?? '—'}</div>
                    <div className="text-xs text-slate-500">{SEO_KIND_LABELS[k]}</div>
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>{p.openTasks} açık görev · {p.doneTasks} tamamlandı</span>
                <span>{p.lastAuditAt ? fmtDate(p.lastAuditAt) : 'Analiz bekliyor'}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
