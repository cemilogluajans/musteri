// Demo site sunucusu. Panelden ayrı bir alan adında (ör. demo.ajans-domain.com) çalışır.
// Yalnızca yayındaki ve süresi dolmamış demoları gösterir; arama motorlarına kapalıdır.
import { createHash } from 'crypto';
import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { PrismaClient } from '@mk/db';

const SECURITY_HEADERS: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; frame-src https://maps.google.com https://www.google.com; connect-src 'self'; form-action 'none'; base-uri 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function send(res: ServerResponse, status: number, body: string, type = 'text/html; charset=utf-8') {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const NOT_FOUND = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Önizleme bulunamadı</title></head><body style="font-family:system-ui;padding:40px"><h1>Önizleme bulunamadı</h1><p>Bu önizleme bağlantısı kaldırılmış veya süresi dolmuş olabilir.</p></body></html>';

export function createDemoServer(prisma: PrismaClient): Server {
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /\n', 'text/plain; charset=utf-8');
      if (url.pathname === '/health') return send(res, 200, 'ok', 'text/plain');

      const view = url.pathname.match(/^\/demo-view\/([a-z0-9]+)$/);
      if (view && req.method === 'POST') {
        const demo = await prisma.demoWebsite.findUnique({ where: { id: view[1] }, select: { id: true, status: true } });
        if (demo?.status === 'PUBLISHED') {
          const ip = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ?? req.socket.remoteAddress ?? '';
          await prisma.demoAnalytics.create({
            data: { demoId: demo.id, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300), ipHash: createHash('sha256').update(ip).digest('hex').slice(0, 32) },
          });
        }
        res.writeHead(204, SECURITY_HEADERS);
        return res.end();
      }

      const m = url.pathname.match(/^\/demo\/([a-z0-9-]+\/[a-z0-9-]+)\/?$/);
      if (!m || req.method !== 'GET') return send(res, 404, NOT_FOUND);
      const demo = await prisma.demoWebsite.findUnique({ where: { slug: m[1] } });
      const expired = demo?.expiresAt && demo.expiresAt < new Date();
      if (!demo || demo.status !== 'PUBLISHED' || !demo.isActive || expired) return send(res, 404, NOT_FOUND);
      const html = (demo.content as { html?: string } | null)?.html;
      if (!html) return send(res, 404, NOT_FOUND);
      return send(res, 200, html);
    } catch (err) {
      console.error(err);
      return send(res, 500, 'Sunucu hatası', 'text/plain');
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.DEMOS_PORT ?? 4100);
  createDemoServer(new PrismaClient()).listen(port, () => console.log(`Demo sunucusu ${port} portunda`));
}
