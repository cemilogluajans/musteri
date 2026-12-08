// Kontrol sonuçlarını görev listesine yansıtır ve ilerlemeyi doğrular.
// - Başarısız kontrol: görev yoksa açılır; "tamamlandı" işaretlenmiş ama hâlâ başarısızsa yeniden açılır.
// - Başarılı kontrol: açık otomatik görevi "tamamlandı + doğrulandı" olur.
// - Kullanıcının "yoksay" dediği görevlere dokunulmaz.
import { PrismaClient, SeoAuditKind, SeoTaskPriority } from '@mk/db';
import { SeoCheck, Severity } from './checks';

const PRIORITY: Record<Severity, SeoTaskPriority> = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' };

export interface TaskSyncResult { created: number; reopened: number; verified: number }

export async function syncTasks(prisma: PrismaClient, projectId: string, kind: SeoAuditKind, checks: SeoCheck[], now = new Date()): Promise<TaskSyncResult> {
  const existing = await prisma.seoTask.findMany({ where: { projectId, key: { in: checks.map((c) => c.key) } } });
  const byKey = new Map(existing.map((t) => [t.key, t]));
  const out: TaskSyncResult = { created: 0, reopened: 0, verified: 0 };

  for (const c of checks) {
    const t = byKey.get(c.key);
    const description = [c.detail, c.fix].filter(Boolean).join('\n\n') || null;
    if (!c.ok) {
      if (!t) {
        await prisma.seoTask.create({ data: { projectId, key: c.key, kind, title: c.title, description, priority: PRIORITY[c.severity], isAuto: true } });
        out.created++;
      } else if (t.status === 'DONE') {
        await prisma.seoTask.update({ where: { id: t.id }, data: { status: 'OPEN', completedAt: null, verifiedAt: null, title: c.title, description, priority: PRIORITY[c.severity] } });
        out.reopened++;
      } else if (t.status !== 'DISMISSED') {
        await prisma.seoTask.update({ where: { id: t.id }, data: { title: c.title, description, priority: PRIORITY[c.severity] } });
      }
    } else if (t && t.status !== 'DISMISSED' && !t.verifiedAt) {
      await prisma.seoTask.update({ where: { id: t.id }, data: { status: 'DONE', completedAt: t.completedAt ?? now, verifiedAt: now } });
      out.verified++;
    }
  }
  return out;
}
