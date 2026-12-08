import { describe, expect, it } from 'vitest';
import { buildOfferMessage, isOfferEligible, isOptOutMessage, istanbulDayRange, istanbulHour, OPT_OUT_LINE, waLink } from './outreach';

describe('teklif mesajı', () => {
  const msg = buildOfferMessage({ businessName: 'Pati Dünyası', sectorName: 'Petshoplar', analysisClasses: ['POOR_SEO', 'NO_WEBSITE'], demoUrl: 'https://demo.example/demo/petshoplar/pati-ab12c', agencyName: 'Cemiloğlu Ajans' });
  it('işletme adı, en önemli gözlem, demo bağlantısı ve ret satırı içerir', () => {
    expect(msg).toContain('Pati Dünyası');
    expect(msg).toContain('işletmenize ait bir site göremedik');
    expect(msg).not.toContain('arama motorlarının');
    expect(msg).toContain('https://demo.example/demo/petshoplar/pati-ab12c');
    expect(msg).toContain(OPT_OUT_LINE);
  });
  it('fiyat, garanti veya ödeme bilgisi içermez', () => {
    expect(msg).not.toMatch(/TL|₺|garanti|IBAN|ödeme|indirim/i);
  });
  it('yeterli veya güçlü siteye teklif uygun değildir', () => {
    expect(isOfferEligible(['WEBSITE_ADEQUATE'])).toBe(false);
    expect(isOfferEligible(['STRONG_DIGITAL'])).toBe(false);
    expect(isOfferEligible(['POOR_MOBILE'])).toBe(true);
  });
});

describe('wa.me bağlantısı', () => {
  it('sadece rakamlar ve kodlanmış metin', () => {
    expect(waLink('+905321112233', 'Merhaba dünya & ?')).toBe('https://wa.me/905321112233?text=Merhaba%20d%C3%BCnya%20%26%20%3F');
  });
});

describe('ret algılama', () => {
  it.each(['RET', 'ret.', 'Stop', 'Lütfen bir daha yazmayın', 'istemiyorum teşekkürler', 'Numaramı silin'])('"%s" ret sayılır', (t) => expect(isOptOutMessage(t)).toBe(true));
  it.each(['Fiyat nedir?', 'Merhaba, bilgi alabilir miyim', 'Retro tasarım olur mu'])('"%s" ret sayılmaz', (t) => expect(isOptOutMessage(t)).toBe(false));
});

describe('İstanbul günü', () => {
  it('UTC 22:30 İstanbul’da ertesi gündür', () => {
    const { start } = istanbulDayRange(new Date('2026-12-08T22:30:00Z'));
    expect(start.toISOString()).toBe('2026-12-08T21:00:00.000Z');
    expect(istanbulHour(new Date('2026-12-08T07:00:00Z'))).toBe(10);
  });
});
