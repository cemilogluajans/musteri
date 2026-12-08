// Farklı kaynaklardan gelen işletme kayıtlarını tek profile eşleştirme kuralları.
import { extractDomain, normalizeAddress, normalizeName, normalizePhone } from './normalize';

export interface CandidateRecord {
  provider: string;
  externalId: string;
  name: string;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  districtId?: string | null;
}

export interface ExistingBusiness {
  id: string;
  normalizedName: string;
  normalizedPhone: string | null;
  websiteDomain: string | null;
  address: string | null;
  districtId: string | null;
  sourceKeys: string[]; // "PROVIDER:externalId"
}

export type MatchReason = 'source_id' | 'phone' | 'domain' | 'name_address';

export interface MatchResult {
  businessId: string;
  reason: MatchReason;
}

/** Benzerlik: kelime kümesi Jaccard oranı. */
export function nameSimilarity(a: string, b: string): number {
  const sa = new Set(a.split(' ').filter(Boolean));
  const sb = new Set(b.split(' ').filter(Boolean));
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/**
 * Adayı mevcut işletmelerle eşleştirir. Sıra: platform kimliği, telefon, alan adı, ad + adres.
 * Zincir işletmelerin farklı şubeleri aynı alan adını paylaşabilir; bu yüzden alan adı eşleşmesinde
 * ilçe veya adres farklıysa şube ayrı tutulur.
 */
export function findMatch(candidate: CandidateRecord, existing: ExistingBusiness[]): MatchResult | null {
  const key = `${candidate.provider}:${candidate.externalId}`;
  const bySource = existing.find((b) => b.sourceKeys.includes(key));
  if (bySource) return { businessId: bySource.id, reason: 'source_id' };

  const phone = normalizePhone(candidate.phone);
  const domain = extractDomain(candidate.website);
  const name = normalizeName(candidate.name);
  const address = normalizeAddress(candidate.address);

  if (phone) {
    const byPhone = existing.find((b) => b.normalizedPhone === phone);
    if (byPhone) return { businessId: byPhone.id, reason: 'phone' };
  }

  if (domain) {
    const sameDomain = existing.filter((b) => b.websiteDomain === domain);
    const sameBranch = sameDomain.find((b) => sameBranchLocation(b, candidate.districtId ?? null, address));
    if (sameBranch) return { businessId: sameBranch.id, reason: 'domain' };
  }

  const byName = existing.find(
    (b) =>
      nameSimilarity(b.normalizedName, name) >= 0.8 &&
      b.districtId === (candidate.districtId ?? null) &&
      !!address &&
      !!b.address &&
      nameSimilarity(normalizeAddress(b.address) ?? '', address) >= 0.6,
  );
  if (byName) return { businessId: byName.id, reason: 'name_address' };

  return null;
}

function sameBranchLocation(b: ExistingBusiness, districtId: string | null, address: string | null): boolean {
  if (b.districtId && districtId && b.districtId !== districtId) return false;
  if (address && b.address) return nameSimilarity(normalizeAddress(b.address) ?? '', address) >= 0.5;
  return true;
}
