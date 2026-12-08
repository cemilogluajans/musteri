// Ajan 6: demo sitesinin mobil uyumunu, bilgilendirme alanını ve içeriğini kontrol eder.
import { DemoCopy, findUnverifiedClaims } from '@mk/ai';
import { DISCLAIMER } from '@mk/demo-templates';

export interface QcResult {
  passed: boolean;
  issues: string[];
  checks: Record<string, boolean>;
}

/** Ağ gerektirmeyen içerik kontrolleri. */
export function staticChecks(html: string, copy: DemoCopy): QcResult {
  const claims = findUnverifiedClaims(copy);
  const checks = {
    disclaimer: html.includes(DISCLAIMER.slice(0, 60)),
    noindex: /<meta name="robots" content="noindex, nofollow">/.test(html),
    viewport: /width=device-width/.test(html),
    title: /<title>[^<]{3,}<\/title>/.test(html),
    noUnverifiedClaims: claims.length === 0,
    noRealFormAction: !/<form[^>]*action=/i.test(html),
  };
  const issues = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  if (claims.length) issues.push(...claims.map((c) => `doğrulanmamış iddia: ${c}`));
  return { passed: issues.length === 0, issues, checks };
}

/** Tarayıcıda mobil (375px) ve masaüstü genişlikte render edip taşma ve bağlantıları kontrol eder. Chrome yoksa atlanır. */
export async function browserChecks(html: string): Promise<QcResult | null> {
  const executablePath = process.env.CHROME_PATH;
  if (!executablePath) return null;
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const checks: Record<string, boolean> = {};
    for (const [label, width] of [['mobile', 375], ['tablet', 768], ['desktop', 1280]] as const) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.route('**/*', (r) => (r.request().url().startsWith('data:') || r.request().url() === 'about:blank' ? r.continue() : r.abort()));
      await page.setContent(html, { waitUntil: 'domcontentloaded' });
      checks[`${label}NoOverflow`] = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      checks[`${label}DisclaimerVisible`] = await page.locator('.demo-bar').isVisible();
      if (label === 'mobile') {
        checks.anchorsResolve = await page.evaluate(() =>
          [...document.querySelectorAll('a[href^="#"]')].every((a) => {
            const id = a.getAttribute('href')!.slice(1);
            return !id || !!document.getElementById(id);
          }),
        );
      }
      await page.close();
    }
    const issues = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    return { passed: issues.length === 0, issues, checks };
  } finally {
    await browser.close();
  }
}
