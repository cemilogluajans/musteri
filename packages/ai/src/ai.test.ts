import { describe, expect, it } from 'vitest';
import { complete, findUnverifiedClaims, parseJson, ruleBasedNote } from './index';

describe('ai katmanı', () => {
  it('OpenAI biçimindeki yanıtı ve maliyeti işler', async () => {
    const fake = (async () => new Response(JSON.stringify({ choices: [{ message: { content: 'merhaba' } }], usage: { prompt_tokens: 1000, completion_tokens: 500 }, model: 'm' }))) as unknown as typeof fetch;
    const r = await complete({ provider: 'openai', apiKey: 'k', model: 'm', inputPerMTok: 2, outputPerMTok: 8 }, [{ role: 'user', content: 'x' }], {}, fake);
    expect(r.text).toBe('merhaba');
    expect(r.costUsd).toBeCloseTo(0.006);
  });

  it('Anthropic biçimindeki yanıtı işler', async () => {
    const fake = (async () => new Response(JSON.stringify({ content: [{ type: 'text', text: 'selam' }], usage: { input_tokens: 10, output_tokens: 5 }, model: 'c' }))) as unknown as typeof fetch;
    const r = await complete({ provider: 'anthropic', apiKey: 'k', model: 'c' }, [{ role: 'system', content: 's' }, { role: 'user', content: 'x' }], {}, fake);
    expect(r.text).toBe('selam');
  });

  it('JSON bloğunu ayrıştırır', () => {
    expect(parseJson<{ a: number }>('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(parseJson('bozuk')).toBeNull();
  });

  it('kural tabanlı not sitesi olmayan işletmeye site önerir', () => {
    const n = ruleBasedNote({ name: 'Pati', sector: 'Petshop', district: 'Kadıköy', hasWebsite: false, analysisClasses: ['NO_WEBSITE', 'LOW_VISIBILITY'], site: null, map: null });
    expect(n.recommendedServices).toContain('Profesyonel internet sitesi');
    expect(n.improvements[0]).toContain('internet sitesi');
  });

  it('doğrulanmamış iddiaları yakalar', () => {
    const claims = findUnverifiedClaims({ heroTitle: 'Kadıköy\'ün en iyi petshopu', heroSubtitle: '20 yıldır hizmetinizde', about: 'x', ctaText: 'Arayın', services: [{ title: 'Mama', description: '%20 indirim' }] });
    expect(claims).toHaveLength(3);
  });
});
