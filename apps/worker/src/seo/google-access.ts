// Panelden bağlanan Google hesabının erişim bilgilerini okur. Bağlantı yoksa null döner (ilgili analiz atlanır).
import { PrismaClient } from '@mk/db';
import { BusinessProfileClient, decrypt, FetchLike, refreshAccessToken, SearchConsoleClient } from '@mk/shared';

export interface GoogleAccess {
  gsc: SearchConsoleClient | null;
  gbp: BusinessProfileClient | null;
  placesKey: string | null;
}

async function readSetting(prisma: PrismaClient, key: string, encryptionKey: string): Promise<Record<string, string> | null> {
  const row = await prisma.integrationSetting.findUnique({ where: { key } });
  if (!row?.valueEnc) return null;
  try { return JSON.parse(decrypt(row.valueEnc, encryptionKey)) as Record<string, string>; } catch { return null; }
}

export type GoogleAccessFactory = () => Promise<GoogleAccess>;

export function createGoogleAccess(prisma: PrismaClient, encryptionKey: string, f: FetchLike = fetch): GoogleAccessFactory {
  return async () => {
    const [client, account, places] = await Promise.all([
      readSetting(prisma, 'google_oauth', encryptionKey),
      readSetting(prisma, 'google_account', encryptionKey),
      readSetting(prisma, 'google_places', encryptionKey),
    ]);
    const placesKey = places?.apiKey || process.env.GOOGLE_PLACES_API_KEY || null;
    if (!client?.clientId || !client.clientSecret || !account?.refreshToken) return { gsc: null, gbp: null, placesKey };
    const token = await refreshAccessToken({ clientId: client.clientId, clientSecret: client.clientSecret }, account.refreshToken, f);
    return { gsc: new SearchConsoleClient(token, f), gbp: new BusinessProfileClient(token, f), placesKey };
  };
}
