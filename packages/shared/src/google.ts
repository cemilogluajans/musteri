// Google API istemcisi: OAuth (kullanıcının bağladığı Google hesabı), Search Console, Business Profile ve Places.
// Ağ katmanı dışarıdan verilebilir (testlerde sahte fetch). Tokenlar asla günlüğe yazılmaz.

export type FetchLike = typeof fetch;

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/webmasters.readonly',
  'https://www.googleapis.com/auth/business.manage',
];

export interface GoogleOAuthClient {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export class GoogleApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function json<T>(res: Response, label: string): Promise<T> {
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 300); } catch { /* boş */ }
    throw new GoogleApiError(res.status, `${label} ${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

export function buildAuthUrl(client: GoogleOAuthClient, state: string): string {
  const p = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: client.redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export interface GoogleTokens {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  scope: string;
  idToken?: string;
}

export async function exchangeCode(client: GoogleOAuthClient, code: string, f: FetchLike = fetch): Promise<GoogleTokens> {
  const res = await f('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: client.redirectUri, grant_type: 'authorization_code' }),
  });
  const d = await json<{ access_token: string; refresh_token?: string; expires_in: number; scope: string; id_token?: string }>(res, 'Google OAuth');
  return { accessToken: d.access_token, refreshToken: d.refresh_token, expiresIn: d.expires_in, scope: d.scope, idToken: d.id_token };
}

export async function refreshAccessToken(client: Pick<GoogleOAuthClient, 'clientId' | 'clientSecret'>, refreshToken: string, f: FetchLike = fetch): Promise<string> {
  const res = await f('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }),
  });
  return (await json<{ access_token: string }>(res, 'Google OAuth')).access_token;
}

export async function fetchUserEmail(accessToken: string, f: FetchLike = fetch): Promise<string | null> {
  const res = await f('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } });
  return (await json<{ email?: string }>(res, 'Google userinfo')).email ?? null;
}

// ------------------------------------------------------------------ Tarih yardımcıları

export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x;
}

// ------------------------------------------------------------------ Search Console

export interface GscSite { siteUrl: string; permissionLevel: string }

export interface GscRow { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }

export interface GscSummary {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  topQueries: GscRow[];
  topPages: GscRow[];
}

export class SearchConsoleClient {
  constructor(private token: string, private f: FetchLike = fetch) {}

  private headers() {
    return { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' };
  }

  async listSites(): Promise<GscSite[]> {
    const res = await this.f('https://www.googleapis.com/webmasters/v3/sites', { headers: this.headers() });
    return (await json<{ siteEntry?: GscSite[] }>(res, 'Search Console')).siteEntry ?? [];
  }

  async query(siteUrl: string, body: { startDate: string; endDate: string; dimensions?: string[]; rowLimit?: number }): Promise<GscRow[]> {
    const res = await this.f(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
      method: 'POST', headers: this.headers(), body: JSON.stringify({ ...body, dataState: 'final' }),
    });
    return (await json<{ rows?: GscRow[] }>(res, 'Search Console')).rows ?? [];
  }

  async sitemaps(siteUrl: string): Promise<{ path: string; errors?: string; warnings?: string; lastDownloaded?: string; isPending?: boolean }[]> {
    const res = await this.f(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps`, { headers: this.headers() });
    return (await json<{ sitemap?: { path: string; errors?: string; warnings?: string; lastDownloaded?: string; isPending?: boolean }[] }>(res, 'Search Console')).sitemap ?? [];
  }

  /** Bir dönem için toplamlar, en çok gösterim alan sorgular ve sayfalar. */
  async summary(siteUrl: string, start: Date, end: Date): Promise<GscSummary> {
    const range = { startDate: ymd(start), endDate: ymd(end) };
    const [totals, queries, pages] = await Promise.all([
      this.query(siteUrl, range),
      this.query(siteUrl, { ...range, dimensions: ['query'], rowLimit: 100 }),
      this.query(siteUrl, { ...range, dimensions: ['page'], rowLimit: 50 }),
    ]);
    const t = totals[0];
    return {
      clicks: t?.clicks ?? 0,
      impressions: t?.impressions ?? 0,
      ctr: t?.ctr ?? 0,
      position: t ? t.position : null,
      topQueries: queries,
      topPages: pages,
    };
  }
}

// ------------------------------------------------------------------ Business Profile

export interface GbpLocation {
  name: string; // locations/123
  title?: string;
  storefrontAddress?: { addressLines?: string[]; locality?: string; administrativeArea?: string; postalCode?: string };
  websiteUri?: string;
  phoneNumbers?: { primaryPhone?: string; additionalPhones?: string[] };
  categories?: { primaryCategory?: { displayName?: string; name?: string }; additionalCategories?: { displayName?: string }[] };
  regularHours?: { periods?: unknown[] };
  specialHours?: { specialHourPeriods?: unknown[] };
  profile?: { description?: string };
  serviceItems?: unknown[];
  openInfo?: { status?: string };
  metadata?: { hasVoiceOfMerchant?: boolean; mapsUri?: string; newReviewUri?: string; placeId?: string };
}

const LOCATION_READ_MASK = 'name,title,storefrontAddress,websiteUri,phoneNumbers,categories,regularHours,specialHours,profile,serviceItems,openInfo,metadata';

export interface GbpReview { reviewId: string; starRating?: string; comment?: string; createTime: string; reviewReply?: { comment: string; updateTime: string } }

export const GBP_DAILY_METRICS = [
  'BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
  'CALL_CLICKS', 'WEBSITE_CLICKS', 'BUSINESS_DIRECTION_REQUESTS',
] as const;

export class BusinessProfileClient {
  constructor(private token: string, private f: FetchLike = fetch) {}

  private get<T>(url: string, label: string): Promise<T> {
    return this.f(url, { headers: { Authorization: `Bearer ${this.token}` } }).then((r) => json<T>(r, label));
  }

  async listAccounts(): Promise<{ name: string; accountName?: string; type?: string }[]> {
    return (await this.get<{ accounts?: { name: string; accountName?: string; type?: string }[] }>('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', 'Business Profile')).accounts ?? [];
  }

  async listLocations(account: string): Promise<GbpLocation[]> {
    const out: GbpLocation[] = [];
    let pageToken = '';
    for (let i = 0; i < 10; i++) {
      const q = new URLSearchParams({ readMask: 'name,title,storefrontAddress,websiteUri,metadata', pageSize: '100', ...(pageToken ? { pageToken } : {}) });
      const d = await this.get<{ locations?: GbpLocation[]; nextPageToken?: string }>(`https://mybusinessbusinessinformation.googleapis.com/v1/${account}/locations?${q}`, 'Business Profile');
      out.push(...(d.locations ?? []));
      if (!d.nextPageToken) break;
      pageToken = d.nextPageToken;
    }
    return out;
  }

  getLocation(location: string): Promise<GbpLocation> {
    return this.get<GbpLocation>(`https://mybusinessbusinessinformation.googleapis.com/v1/${location}?readMask=${LOCATION_READ_MASK}`, 'Business Profile');
  }

  /** v4 uç noktaları hesap + konum yolu ister: accounts/{a}/locations/{l} */
  private v4Path(account: string, location: string): string {
    return `https://mybusiness.googleapis.com/v4/${account}/${location}`;
  }

  async reviews(account: string, location: string): Promise<{ reviews: GbpReview[]; averageRating?: number; totalReviewCount?: number }> {
    const d = await this.get<{ reviews?: GbpReview[]; averageRating?: number; totalReviewCount?: number }>(`${this.v4Path(account, location)}/reviews?pageSize=50&orderBy=updateTime%20desc`, 'Business Profile yorumlar');
    return { reviews: d.reviews ?? [], averageRating: d.averageRating, totalReviewCount: d.totalReviewCount };
  }

  async mediaCount(account: string, location: string): Promise<number> {
    const d = await this.get<{ mediaItems?: unknown[]; totalMediaItemCount?: number }>(`${this.v4Path(account, location)}/media?pageSize=100`, 'Business Profile fotoğraflar');
    return d.totalMediaItemCount ?? d.mediaItems?.length ?? 0;
  }

  async latestPostAt(account: string, location: string): Promise<string | null> {
    const d = await this.get<{ localPosts?: { createTime: string }[] }>(`${this.v4Path(account, location)}/localPosts?pageSize=10`, 'Business Profile gönderiler');
    const times = (d.localPosts ?? []).map((p) => p.createTime).sort();
    return times.length ? times[times.length - 1] : null;
  }

  /** Günlük performans metriklerini dönem toplamına çevirir. */
  async performance(location: string, start: Date, end: Date): Promise<Record<string, number>> {
    const q = new URLSearchParams();
    for (const m of GBP_DAILY_METRICS) q.append('dailyMetrics', m);
    const set = (k: string, d: Date) => {
      q.set(`dailyRange.${k}.year`, String(d.getUTCFullYear()));
      q.set(`dailyRange.${k}.month`, String(d.getUTCMonth() + 1));
      q.set(`dailyRange.${k}.day`, String(d.getUTCDate()));
    };
    set('start_date', start);
    set('end_date', end);
    const id = location.replace(/^locations\//, '');
    const d = await this.get<{ multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: { dailyMetric: string; timeSeries?: { datedValues?: { value?: string }[] } }[] }[] }>(
      `https://businessprofileperformance.googleapis.com/v1/locations/${id}:fetchMultiDailyMetricsTimeSeries?${q}`, 'Business Profile performans');
    const totals: Record<string, number> = {};
    for (const group of d.multiDailyMetricTimeSeries ?? []) {
      for (const s of group.dailyMetricTimeSeries ?? []) {
        totals[s.dailyMetric] = (s.timeSeries?.datedValues ?? []).reduce((sum, v) => sum + Number(v.value ?? 0), 0);
      }
    }
    return totals;
  }
}

// ------------------------------------------------------------------ Places (Business Profile erişimi yoksa)

export interface PlaceDetails {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  regularOpeningHours?: { periods?: unknown[] };
  editorialSummary?: { text?: string };
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  photos?: unknown[];
  businessStatus?: string;
}

const PLACE_FIELDS = 'id,displayName,formattedAddress,nationalPhoneNumber,internationalPhoneNumber,websiteUri,rating,userRatingCount,googleMapsUri,regularOpeningHours,editorialSummary,primaryTypeDisplayName,types,photos,businessStatus';

export async function placeDetails(apiKey: string, placeId: string, f: FetchLike = fetch): Promise<PlaceDetails> {
  const res = await f(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=tr`, {
    headers: { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': PLACE_FIELDS },
  });
  return json<PlaceDetails>(res, 'Google Places');
}

export async function placeSearch(apiKey: string, text: string, f: FetchLike = fetch): Promise<{ id: string; name: string; address: string | null; mapsUrl: string | null }[]> {
  const res = await f('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.googleMapsUri' },
    body: JSON.stringify({ textQuery: text, languageCode: 'tr', regionCode: 'TR', pageSize: 10 }),
  });
  const d = await json<{ places?: PlaceDetails[] }>(res, 'Google Places');
  return (d.places ?? []).map((p) => ({ id: p.id, name: p.displayName?.text ?? '', address: p.formattedAddress ?? null, mapsUrl: p.googleMapsUri ?? null }));
}
