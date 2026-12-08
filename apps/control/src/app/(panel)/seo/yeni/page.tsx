'use client';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { EMPTY_PROJECT, SeoProjectForm, toPayload } from '@/components/SeoProjectForm';

export default function NewSeoProjectPage() {
  const router = useRouter();
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Site / işletme ekle</h1>
        <p className="text-sm text-slate-500">Site, harita profili veya Search Console mülkünden en az birini girin. Kaydettiğiniz anda ilk analiz başlar.</p>
      </div>
      <SeoProjectForm initial={EMPTY_PROJECT} submitLabel="Ekle ve analiz et" onSubmit={async (v) => {
        const p = await api<{ id: string }>('/seo/projects', { method: 'POST', body: JSON.stringify(toPayload(v)) });
        router.push(`/seo/${p.id}`);
      }} />
    </div>
  );
}
