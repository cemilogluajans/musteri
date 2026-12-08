import { describe, expect, it } from 'vitest';
import { normalizePhone, isMobilePhone, normalizeName, extractDomain } from './normalize';
import { findMatch, ExistingBusiness } from './dedup';
import { selectSector } from './sector-selection';
import { encrypt, decrypt, hashPassword, verifyPassword } from './crypto';

describe('normalizePhone', () => {
  it.each([
    ['0532 123 45 67', '+905321234567'],
    ['+90 (532) 123-4567', '+905321234567'],
    ['00905321234567', '+905321234567'],
    ['5321234567', '+905321234567'],
    ['0216 345 67 89', '+902163456789'],
  ])('%s → %s', (raw, e164) => expect(normalizePhone(raw)).toBe(e164));

  it('geçersiz numarada null döner', () => {
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone('0800 123 45 67')).toBeNull();
  });

  it('cep numarasını ayırt eder', () => {
    expect(isMobilePhone('+905321234567')).toBe(true);
    expect(isMobilePhone('+902163456789')).toBe(false);
  });
});

describe('normalizeName / extractDomain', () => {
  it('Türkçe karakterleri ve şirket eklerini sadeleştirir', () => {
    expect(normalizeName('PATİ DÜNYASI Petshop Ltd. Şti.')).toBe('pati dunyasi petshop');
    expect(normalizeName('Işık Kuaför')).toBe('isik kuafor');
  });
  it('alan adını çıkarır, sosyal medyayı alan adı saymaz', () => {
    expect(extractDomain('https://www.ornek.com.tr/iletisim')).toBe('ornek.com.tr');
    expect(extractDomain('ornek.com')).toBe('ornek.com');
    expect(extractDomain('https://instagram.com/ornek')).toBeNull();
  });
});

describe('findMatch', () => {
  const existing: ExistingBusiness[] = [
    { id: 'b1', normalizedName: 'pati dunyasi petshop', normalizedPhone: '+905321234567', websiteDomain: null, address: 'Moda Cad. No 5', districtId: 'kadikoy', sourceKeys: ['GOOGLE_PLACES:abc'] },
    { id: 'b2', normalizedName: 'zincir pet', normalizedPhone: null, websiteDomain: 'zincirpet.com', address: 'Bağdat Cad. No 100', districtId: 'kadikoy', sourceKeys: [] },
  ];

  it('platform kimliğiyle eşleşir', () => {
    expect(findMatch({ provider: 'GOOGLE_PLACES', externalId: 'abc', name: 'x' }, existing)).toEqual({ businessId: 'b1', reason: 'source_id' });
  });
  it('farklı platformdaki aynı telefonu birleştirir', () => {
    expect(findMatch({ provider: 'YANDEX', externalId: 'y1', name: 'Pati Dünyası', phone: '0532 123 45 67' }, existing)?.businessId).toBe('b1');
  });
  it('aynı alan adlı farklı ilçedeki şubeyi ayrı tutar', () => {
    expect(findMatch({ provider: 'GOOGLE_PLACES', externalId: 'z2', name: 'Zincir Pet', website: 'https://zincirpet.com', districtId: 'besiktas' }, existing)).toBeNull();
  });
  it('aynı alan adlı aynı şubeyi birleştirir', () => {
    expect(findMatch({ provider: 'GOOGLE_PLACES', externalId: 'z3', name: 'Zincir Pet', website: 'zincirpet.com', districtId: 'kadikoy', address: 'Bağdat Caddesi No:100' }, existing)?.businessId).toBe('b2');
  });
  it('ad + adres benzerliğiyle eşleşir', () => {
    expect(findMatch({ provider: 'APPLE', externalId: 'a1', name: 'Pati Dünyası Petshop', districtId: 'kadikoy', address: 'Moda Caddesi No: 5' }, existing)?.businessId).toBe('b1');
  });
  it('eşleşme yoksa null', () => {
    expect(findMatch({ provider: 'GOOGLE_PLACES', externalId: 'n1', name: 'Yepyeni Kuaför', districtId: 'kadikoy' }, existing)).toBeNull();
  });
});

describe('selectSector', () => {
  const today = new Date('2026-12-08T00:00:00Z');
  const d = (days: number) => new Date(today.getTime() - days * 86_400_000);

  it('önce hiç araştırılmamış sektörü seçer', () => {
    const s = selectSector(
      [
        { id: '1', name: 'Kafeler', isActive: true, lastResearchedAt: d(40), conversionRate: 0.5 },
        { id: '2', name: 'Petshoplar', isActive: true, lastResearchedAt: null, conversionRate: null },
      ],
      { today, minDaysBetween: 30 },
    );
    expect(s?.id).toBe('2');
  });
  it('pasif ve bekleme süresi dolmamış sektörleri atlar, dönüşümü yüksek olanı seçer', () => {
    const s = selectSector(
      [
        { id: '1', name: 'A', isActive: true, lastResearchedAt: d(10), conversionRate: 0.9 },
        { id: '2', name: 'B', isActive: true, lastResearchedAt: d(45), conversionRate: 0.1 },
        { id: '3', name: 'C', isActive: true, lastResearchedAt: d(35), conversionRate: 0.3 },
        { id: '4', name: 'D', isActive: false, lastResearchedAt: null, conversionRate: null },
      ],
      { today, minDaysBetween: 30 },
    );
    expect(s?.id).toBe('3');
  });
  it('uygun sektör yoksa null', () => {
    expect(selectSector([{ id: '1', name: 'A', isActive: true, lastResearchedAt: d(1), conversionRate: 0 }], { today, minDaysBetween: 30 })).toBeNull();
  });
});

describe('crypto', () => {
  const key = 'x'.repeat(40);
  it('şifreler ve çözer', () => {
    const enc = encrypt('gizli-anahtar', key);
    expect(enc).not.toContain('gizli');
    expect(decrypt(enc, key)).toBe('gizli-anahtar');
  });
  it('parola doğrular', () => {
    const h = hashPassword('parola123');
    expect(verifyPassword('parola123', h)).toBe(true);
    expect(verifyPassword('yanlis', h)).toBe(false);
  });
});
