export interface PlaceRecord {
  provider: 'GOOGLE_PLACES' | 'YANDEX' | 'APPLE' | 'DIRECTORY';
  externalId: string;
  name: string;
  address: string | null;
  district: string | null; // sağlayıcının verdiği ilçe adı
  neighborhood: string | null;
  phone: string | null;
  website: string | null;
  mapsUrl: string | null;
  rating: number | null;
  reviewCount: number | null;
  rankPosition: number;
}

export interface SearchResult {
  records: PlaceRecord[];
  requests: number; // maliyet takibi için yapılan istek sayısı
}

export interface BusinessDataProvider {
  readonly key: PlaceRecord['provider'];
  search(query: string): Promise<SearchResult>;
}

export class ProviderNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`${provider}: yapılandırma bekleniyor`);
  }
}

export class RateLimitError extends Error {
  constructor(public retryAfterMs: number) {
    super('Sağlayıcı istek sınırına ulaşıldı');
  }
}
