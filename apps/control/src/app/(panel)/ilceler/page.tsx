'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export default function DistrictsPage() {
  const [items, setItems] = useState<{ id: string; name: string; _count: { businesses: number } }[]>([]);
  useEffect(() => { api<typeof items>('/districts').then(setItems); }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">İlçeler ({items.length})</h1>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>İlçe</th><th className="text-right">İşletme sayısı</th></tr></thead>
          <tbody>{items.map((d) => <tr key={d.id}><td>{d.name}</td><td className="text-right">{d._count.businesses}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
