'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, fmtDate } from '@/lib/api';

interface Status { clientConfigured: boolean; connected: boolean; email: string | null; connectedAt: string | null; redirectUri: string; placesConfigured: boolean }

const ERRORS: Record<string, string> = {
  state: 'Bağlantı isteğinin süresi doldu veya geçersiz. Tekrar deneyin.',
  config: 'OAuth istemci bilgileri eksik.',
  exchange: 'Google yetki kodu doğrulanamadı. İstemci kimliği, gizli anahtar ve yönlendirme adresini kontrol edin.',
  no_refresh_token: 'Google kalıcı erişim vermedi. Google hesabınızın "Üçüncü taraf erişimi" sayfasından uygulamayı kaldırıp tekrar bağlayın.',
  access_denied: 'İzin verilmedi.',
  user: 'Kullanıcı bulunamadı.',
};

export default function GoogleConnectionPage() {
  const [s, setS] = useState<Status | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => api<Status>('/seo/google/status').then(setS);

  useEffect(() => {
    void load();
    const q = new URLSearchParams(window.location.search);
    if (q.get('connected')) setMsg('Google hesabı bağlandı.');
    if (q.get('error')) setMsg(ERRORS[q.get('error')!] ?? `Bağlantı başarısız: ${q.get('error')}`);
  }, []);

  async function connect() {
    try {
      const { url } = await api<{ url: string }>('/seo/google/connect');
      window.location.href = url;
    } catch (e) { setMsg((e as Error).message); }
  }

  async function disconnect() {
    await api('/seo/google/disconnect', { method: 'POST' });
    setMsg('Bağlantı kaldırıldı.');
    await load();
  }

  if (!s) return <p>Yükleniyor…</p>;
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-xl font-semibold">Google hesabı bağlantısı</h1>
      {msg && <div className="card text-sm">{msg}</div>}

      <section className="card space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Durum</h2>
          <span className={`badge ${s.connected ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200' : ''}`}>{s.connected ? 'Bağlı' : 'Bağlı değil'}</span>
        </div>
        {s.connected && <p>Hesap: {s.email || 'bilinmiyor'} · Bağlanma: {fmtDate(s.connectedAt)}</p>}
        <p>OAuth istemcisi: {s.clientConfigured ? 'Girildi' : <>Girilmedi — <Link className="text-blue-600" href="/entegrasyonlar">API Entegrasyonları</Link> sayfasından girin</>}</p>
        <p>Google Places anahtarı (harita profili için yedek kaynak): {s.placesConfigured ? 'Girildi' : 'Girilmedi'}</p>
        <div className="flex gap-2 pt-1">
          <button className="btn-primary" onClick={connect} disabled={!s.clientConfigured}>{s.connected ? 'Hesabı yeniden bağla' : 'Google hesabını bağla'}</button>
          {s.connected && <button className="btn-ghost" onClick={disconnect}>Bağlantıyı kaldır</button>}
        </div>
      </section>

      <section className="card space-y-2 text-sm">
        <h2 className="font-medium">İlk kurulum (bir kez)</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Google Cloud Console&apos;da bir proje açın.</li>
          <li>&quot;API ve Hizmetler &gt; Kitaplık&quot; bölümünden şunları etkinleştirin: <b>Google Search Console API</b>, <b>My Business Account Management API</b>, <b>My Business Business Information API</b>, <b>Business Profile Performance API</b>, <b>Google My Business API</b> (yorumlar, fotoğraflar, gönderiler).</li>
          <li>&quot;OAuth izin ekranı&quot;nı yapılandırın (Harici veya Dahili), kendi e-postanızı test kullanıcısı olarak ekleyin.</li>
          <li>&quot;Kimlik bilgileri &gt; OAuth istemci kimliği&quot; oluşturun, tür: <b>Web uygulaması</b>. Yetkili yönlendirme URI&apos;si olarak şunu ekleyin:
            <code className="mt-1 block break-all rounded bg-slate-100 p-2 dark:bg-slate-800">{s.redirectUri}</code></li>
          <li>İstemci kimliğini ve gizli anahtarı <Link className="text-blue-600" href="/entegrasyonlar">API Entegrasyonları</Link> &gt; &quot;Google OAuth istemcisi&quot; kartına girin.</li>
          <li>Bu sayfada &quot;Google hesabını bağla&quot;ya basın ve Search Console ile işletme profillerinize erişimi olan hesabı seçin.</li>
        </ol>
        <p className="text-xs text-slate-500">Business Profile API&apos;leri Google&apos;ın erişim onayını gerektirir (başvuru formu, genelde birkaç iş günü). Onay gelene kadar harita analizi Places API ile herkese açık verilerden yapılır; yorum yanıtı, gönderi ve doğrulama kontrolleri onaydan sonra eklenir.</p>
      </section>
    </div>
  );
}
