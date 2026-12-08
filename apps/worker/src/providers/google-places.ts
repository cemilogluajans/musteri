// Google Places API (New) Text Search sağlayıcısı.
// https://developers.google.com/maps/documentation/places/web-service/text-search
// Şartlar: place_id kalıcı saklanabilir; diğer içerik yeniden çekilerek güncel tutulur (bkz. business_sources.cachedUntil).
import { BusinessDataProvider, PlaceRecord, RateLimitError, SearchResult } from './types';

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
const FIELD_MASK = [
  'places.id', 'places.displayName', 'places.formattedAddress', 'places.addressComponents',
  'places.nationalPhoneNumber', 'places.internationalPhoneNumber', 'places.websiteUri',
  'places.rating', 'places.userRatingCount', 'places.googleMapsUri', 'nextPageToken',
].join(',');

interface GooglePlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  addressComponents?: { longText: string; types: string[] }[];
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
}

export class GooglePlacesProvider implements BusinessDataProvider {
  readonly key = 'GOOGLE_PLACES' as const;

  constructor(private apiKey: string, private maxPages = 3, private fetchImpl: typeof fetch = fetch) {}

  async search(query: string): Promise<SearchResult> {
    const records: PlaceRecord[] = [];
    let pageToken: string | undefined;
    let requests = 0;
    for (let page = 0; page < this.maxPages; page++) {
      const res = await this.fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.apiKey, 'X-Goog-FieldMask': FIELD_MASK },
        body: JSON.stringify({ textQuery: query, languageCode: 'tr', regionCode: 'TR', pageSize: 20, ...(pageToken ? { pageToken } : {}) }),
      });
      requests++;
      if (res.status === 429) throw new RateLimitError(60_000);
      if (!res.ok) throw new Error(`Google Places ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const data = (await res.json()) as { places?: GooglePlace[]; nextPageToken?: string };
      for (const p of data.places ?? []) records.push(this.map(p, records.length + 1));
      pageToken = data.nextPageToken;
      if (!pageToken) break;
    }
    return { records, requests };
  }

  private map(p: GooglePlace, rank: number): PlaceRecord {
    const comp = (type: string) => p.addressComponents?.find((c) => c.types.includes(type))?.longText ?? null;
    return {
      provider: 'GOOGLE_PLACES',
      externalId: p.id,
      name: p.displayName?.text ?? '',
      address: p.formattedAddress ?? null,
      district: comp('administrative_area_level_2'),
      neighborhood: comp('administrative_area_level_4') ?? comp('sublocality_level_1') ?? comp('neighborhood'),
      phone: p.internationalPhoneNumber ?? p.nationalPhoneNumber ?? null,
      website: p.websiteUri ?? null,
      mapsUrl: p.googleMapsUri ?? null,
      rating: p.rating ?? null,
      reviewCount: p.userRatingCount ?? null,
      rankPosition: rank,
    };
  }
}
