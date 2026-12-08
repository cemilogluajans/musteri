// Sektör grupları, renk paletleri, düzen varyasyonları ve ikonlar.

export type SectorGroup = 'beauty' | 'pet' | 'auto' | 'food' | 'home' | 'professional' | 'hospitality' | 'retail' | 'education' | 'sport' | 'tech' | 'general';

const GROUP_BY_SLUG: [RegExp, SectorGroup][] = [
  [/kuafor|guzellik/, 'beauty'],
  [/petshop|veteriner/, 'pet'],
  [/oto|lastik|arac|is-makinesi/, 'auto'],
  [/restoran|kafe|pastane/, 'food'],
  [/hali|nakliyat|temizlik|klima|kombi|elektrik|tesisat|cilingir|cam-balkon|insaat|perde|mobilya/, 'home'],
  [/emlak|mimarlik|matbaa|fotograf|organizasyon/, 'professional'],
  [/otel|pansiyon|turizm|dugun/, 'hospitality'],
  [/cicek|butik/, 'retail'],
  [/surucu|egitim/, 'education'],
  [/spor|pilates/, 'sport'],
  [/bilgisayar|telefon/, 'tech'],
];

export function sectorGroup(sectorSlug: string): SectorGroup {
  return GROUP_BY_SLUG.find(([re]) => re.test(sectorSlug))?.[1] ?? 'general';
}

export interface Palette { primary: string; accent: string; dark: string; light: string }

const PALETTES: Record<SectorGroup, Palette[]> = {
  beauty: [{ primary: '#b4537a', accent: '#f2c6d5', dark: '#2d1b24', light: '#fdf6f8' }, { primary: '#8c5e3c', accent: '#e8d3c0', dark: '#2b2118', light: '#fbf7f3' }, { primary: '#1f2933', accent: '#d4af37', dark: '#111418', light: '#f7f7f5' }],
  pet: [{ primary: '#2f855a', accent: '#f6ad55', dark: '#1c2b22', light: '#f5fbf7' }, { primary: '#3182ce', accent: '#fbd38d', dark: '#1a2533', light: '#f4f8fc' }, { primary: '#c05621', accent: '#9ae6b4', dark: '#2b1c12', light: '#fdf8f4' }],
  auto: [{ primary: '#c53030', accent: '#2d3748', dark: '#171923', light: '#f7f7f8' }, { primary: '#2b6cb0', accent: '#ecc94b', dark: '#1a202c', light: '#f5f7fa' }, { primary: '#dd6b20', accent: '#4a5568', dark: '#1a1a1a', light: '#f8f8f8' }],
  food: [{ primary: '#9c4221', accent: '#f6e05e', dark: '#2a1a10', light: '#fffaf0' }, { primary: '#276749', accent: '#fbd38d', dark: '#1b2a20', light: '#f7fbf5' }, { primary: '#702459', accent: '#fed7e2', dark: '#2a1020', light: '#fff8fb' }],
  home: [{ primary: '#2b6cb0', accent: '#90cdf4', dark: '#1a2533', light: '#f5f9fd' }, { primary: '#2c7a7b', accent: '#b2f5ea', dark: '#163030', light: '#f4fbfb' }, { primary: '#4a5568', accent: '#f6ad55', dark: '#1a202c', light: '#f7f8fa' }],
  professional: [{ primary: '#1a365d', accent: '#c9a227', dark: '#0f1c2e', light: '#f6f7fa' }, { primary: '#2d3748', accent: '#68d391', dark: '#121821', light: '#f7f8f9' }, { primary: '#553c9a', accent: '#d6bcfa', dark: '#1e1533', light: '#f9f7fd' }],
  hospitality: [{ primary: '#285e61', accent: '#f6e05e', dark: '#142c2e', light: '#f5fafa' }, { primary: '#744210', accent: '#fbd38d', dark: '#2a1a08', light: '#fffaf2' }, { primary: '#2a4365', accent: '#feb2b2', dark: '#131f30', light: '#f6f8fc' }],
  retail: [{ primary: '#b83280', accent: '#fbb6ce', dark: '#2a1020', light: '#fff7fb' }, { primary: '#2f855a', accent: '#faf089', dark: '#16281c', light: '#f6fcf8' }, { primary: '#1a202c', accent: '#e2e8f0', dark: '#0d1016', light: '#fafafa' }],
  education: [{ primary: '#2b6cb0', accent: '#f6e05e', dark: '#152a44', light: '#f5f8fd' }, { primary: '#c05621', accent: '#bee3f8', dark: '#2b170b', light: '#fdf9f5' }, { primary: '#2f855a', accent: '#fefcbf', dark: '#16281c', light: '#f6fbf7' }],
  sport: [{ primary: '#e53e3e', accent: '#1a202c', dark: '#111', light: '#f8f8f8' }, { primary: '#319795', accent: '#fbd38d', dark: '#122b2a', light: '#f3fafa' }, { primary: '#6b46c1', accent: '#9ae6b4', dark: '#1f1538', light: '#f8f6fd' }],
  tech: [{ primary: '#3182ce', accent: '#4fd1c5', dark: '#0f1a2a', light: '#f4f8fc' }, { primary: '#2d3748', accent: '#f6ad55', dark: '#11151c', light: '#f6f7f9' }, { primary: '#805ad5', accent: '#90cdf4', dark: '#1b1433', light: '#f8f6fd' }],
  general: [{ primary: '#2b6cb0', accent: '#f6ad55', dark: '#1a2533', light: '#f6f8fb' }, { primary: '#2f855a', accent: '#faf089', dark: '#17281d', light: '#f6fbf7' }, { primary: '#4a5568', accent: '#90cdf4', dark: '#1a202c', light: '#f7f8fa' }],
};

/** Ada göre kararlı (deterministik) seçim: aynı işletme her üretimde aynı temayı alır, farklı işletmeler farklılaşır. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function pickPalette(group: SectorGroup, seed: string): Palette {
  const list = PALETTES[group];
  return list[hash(seed) % list.length];
}

export type Layout = 'classic' | 'split' | 'bold';
export const LAYOUTS: Layout[] = ['classic', 'split', 'bold'];
export function pickLayout(seed: string): Layout {
  return LAYOUTS[hash(`${seed}:layout`) % LAYOUTS.length];
}

// Basit çizgi ikonlar (24x24). Lisans gerektirmeyen, elle çizilmiş şekiller.
export const ICONS: Record<SectorGroup, string> = {
  beauty: '<path d="M6 3l6 9M18 3l-6 9M12 12v9M8 21h8"/>',
  pet: '<circle cx="7" cy="9" r="2"/><circle cx="17" cy="9" r="2"/><circle cx="10" cy="5" r="2"/><circle cx="14" cy="5" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5-2 3-4 3-4 0-4-3z"/>',
  auto: '<path d="M3 13l2-5h14l2 5v5H3z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  food: '<path d="M4 3v8a3 3 0 006 0V3M7 3v18M17 3c-2 0-3 3-3 6s1 4 3 4v8"/>',
  home: '<path d="M3 11l9-8 9 8v10H3z"/><path d="M9 21v-6h6v6"/>',
  professional: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3"/>',
  hospitality: '<path d="M3 20V8l9-5 9 5v12"/><path d="M8 20v-6h8v6"/>',
  retail: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 016 0"/>',
  education: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  sport: '<path d="M3 12h4M17 12h4M7 8v8M17 8v8M7 12h10"/>',
  tech: '<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  general: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
};
