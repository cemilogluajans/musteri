// Günün sektörünü seçme kuralı (Ajan 1'in deterministik çekirdeği).

export interface SectorStat {
  id: string;
  name: string;
  isActive: boolean;
  lastResearchedAt: Date | null;
  conversionRate: number | null;
}

export interface SelectionOptions {
  today: Date;
  /** Bir sektör en erken kaç gün sonra yeniden araştırılabilir. */
  minDaysBetween: number;
}

/**
 * Hiç araştırılmamış sektörler önce gelir. Hepsi araştırıldıysa, bekleme süresini doldurmuşlar arasından
 * dönüşüm oranı yüksek olan, eşitlikte en eski araştırılan seçilir. Uygun sektör yoksa null.
 */
export function selectSector(sectors: SectorStat[], opts: SelectionOptions): SectorStat | null {
  const active = sectors.filter((s) => s.isActive);
  const never = active.filter((s) => !s.lastResearchedAt).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  if (never.length) return never[0];

  const msPerDay = 86_400_000;
  const eligible = active.filter(
    (s) => s.lastResearchedAt && (opts.today.getTime() - s.lastResearchedAt.getTime()) / msPerDay >= opts.minDaysBetween,
  );
  if (!eligible.length) return null;
  eligible.sort((a, b) => {
    const cr = (b.conversionRate ?? 0) - (a.conversionRate ?? 0);
    if (cr !== 0) return cr;
    return a.lastResearchedAt!.getTime() - b.lastResearchedAt!.getTime();
  });
  return eligible[0];
}
