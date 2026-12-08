import { PrismaClient } from '@mk/db';
import { decrypt } from '@mk/shared';
import { GooglePlacesProvider } from './google-places';
import { BusinessDataProvider, ProviderNotConfiguredError } from './types';

export type ProviderFactory = (key: string) => Promise<BusinessDataProvider>;

/** Sağlayıcıyı panelden girilen şifreli anahtarla oluşturur. Anahtar yoksa "Yapılandırma bekleniyor" hatası. */
export function createProviderFactory(prisma: PrismaClient, encryptionKey: string): ProviderFactory {
  return async (key: string) => {
    if (key === 'GOOGLE_PLACES') {
      const row = await prisma.integrationSetting.findUnique({ where: { key: 'google_places' } });
      const fromEnv = process.env.GOOGLE_PLACES_API_KEY;
      const apiKey = row?.valueEnc ? (JSON.parse(decrypt(row.valueEnc, encryptionKey)) as { apiKey?: string }).apiKey : fromEnv;
      if (!apiKey) throw new ProviderNotConfiguredError('Google Places');
      return new GooglePlacesProvider(apiKey, Number(process.env.PLACES_MAX_PAGES ?? 3));
    }
    // Yandex ve Apple: ticari lisans teyidi bekleniyor.
    throw new ProviderNotConfiguredError(key);
  };
}
