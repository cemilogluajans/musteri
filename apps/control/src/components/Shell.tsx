'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

// Yalnızca çalışan ekranlar menüde. Sonraki aşamaların ekranları hazır oldukça eklenir.
const MENU = [
  { href: '/', label: 'Genel Bakış' },
  { href: '/isletmeler', label: 'İşletmeler' },
  { href: '/gonderilecekler', label: 'Gönderilecekler' },
  { href: '/konusmalar', label: 'Konuşmalar' },
  { href: '/ilgilenenler', label: 'İlgilenen Müşteriler' },
  { href: '/sektorler', label: 'Sektörler' },
  { href: '/iller', label: 'İller' },
  { href: '/ilceler', label: 'İlçeler' },
  { href: '/arastirmalar', label: 'İşletme Araştırmaları' },
  { href: '/demolar', label: 'Demo İnternet Siteleri' },
  { href: '/otomasyon', label: 'Otomasyon Ayarları' },
  { href: '/entegrasyonlar', label: 'API Entegrasyonları' },
  { href: '/ayarlar', label: 'Genel Ayarlar' },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [me, setMe] = useState<{ email: string; role: string } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => { api<{ email: string; role: string }>('/auth/me').then(setMe).catch(() => undefined); }, []);

  function toggleTheme() {
    const dark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }

  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    window.location.href = '/control/login';
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className={`${open ? 'block' : 'hidden'} border-r border-slate-200 bg-white p-4 md:block md:w-60 dark:border-slate-800 dark:bg-slate-900`}>
        <div className="mb-6 text-base font-semibold">Müşteri Kazanım</div>
        <nav className="space-y-1">
          {MENU.map((m) => {
            const active = m.href === '/' ? path === '/' : path.startsWith(m.href);
            return (
              <Link key={m.href} href={m.href} onClick={() => setOpen(false)}
                className={`block rounded-lg px-3 py-2 text-sm ${active ? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                {m.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="flex-1">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button className="btn-ghost md:hidden" onClick={() => setOpen(!open)}>Menü</button>
          <div className="text-sm text-slate-500">{me ? `${me.email} · ${me.role}` : ''}</div>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={toggleTheme}>Tema</button>
            <button className="btn-ghost" onClick={logout}>Çıkış</button>
          </div>
        </header>
        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
