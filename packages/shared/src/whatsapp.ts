// WhatsApp Cloud API: webhook imzası, olay ayrıştırma ve mesaj gönderimi.
import { createHmac, timingSafeEqual } from 'crypto';

export interface WhatsappCredentials {
  accessToken: string;
  phoneNumberId: string;
  appSecret: string;
  verifyToken: string;
  wabaId?: string;
}

/** X-Hub-Signature-256 başlığını uygulama gizli anahtarıyla doğrular (ham gövde üzerinden). */
export function verifyWebhookSignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith('sha256=') || !appSecret) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  const given = Buffer.from(header.slice(7), 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type WaEvent =
  | { kind: 'inbound'; phoneNumberId: string; displayPhone: string; from: string; id: string; at: Date; type: string; text: string; profileName?: string }
  | { kind: 'echo'; phoneNumberId: string; displayPhone: string; to: string; id: string; at: Date; type: string; text: string }
  | { kind: 'status'; phoneNumberId: string; id: string; status: string; at: Date; recipient: string };

interface RawMessage {
  from?: string;
  to?: string;
  id: string;
  timestamp: string | number;
  type: string;
  text?: { body: string };
  button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
  [k: string]: unknown;
}

function messageText(m: RawMessage): string {
  if (m.type === 'text') return m.text?.body ?? '';
  if (m.type === 'button') return m.button?.text ?? '';
  if (m.type === 'interactive') return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '';
  return `[${m.type}]`;
}

const toDate = (ts: string | number) => new Date(Number(ts) * 1000);

/** Cloud API webhook gövdesini düz olay listesine çevirir. Bilinmeyen alanları yok sayar. */
export function parseWebhook(payload: unknown): WaEvent[] {
  const out: WaEvent[] = [];
  const p = payload as { object?: string; entry?: { changes?: { field?: string; value?: Record<string, unknown> }[] }[] };
  if (p?.object !== 'whatsapp_business_account') return out;
  for (const entry of p.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      const meta = (v.metadata ?? {}) as { phone_number_id?: string; display_phone_number?: string };
      const phoneNumberId = meta.phone_number_id ?? '';
      const displayPhone = meta.display_phone_number ?? '';
      const contacts = (v.contacts ?? []) as { wa_id: string; profile?: { name?: string } }[];
      for (const m of (v.messages ?? []) as RawMessage[]) {
        out.push({
          kind: 'inbound', phoneNumberId, displayPhone, from: m.from ?? '', id: m.id, at: toDate(m.timestamp), type: m.type,
          text: messageText(m), profileName: contacts.find((c) => c.wa_id === m.from)?.profile?.name,
        });
      }
      for (const m of (v.message_echoes ?? []) as RawMessage[]) {
        out.push({ kind: 'echo', phoneNumberId, displayPhone, to: m.to ?? '', id: m.id, at: toDate(m.timestamp), type: m.type, text: messageText(m) });
      }
      for (const s of (v.statuses ?? []) as { id: string; status: string; timestamp: string; recipient_id: string }[]) {
        out.push({ kind: 'status', phoneNumberId, id: s.id, status: s.status, at: toDate(s.timestamp), recipient: s.recipient_id });
      }
    }
  }
  return out;
}

/** wa_id (ülke kodlu rakamlar) → E.164. */
export function waIdToE164(waId: string): string {
  return `+${waId.replace(/\D/g, '')}`;
}

export const GRAPH_API_VERSION = 'v23.0';

/** 24 saatlik müşteri hizmetleri penceresi içinde serbest metin gönderir. */
export async function sendWhatsappText(creds: Pick<WhatsappCredentials, 'accessToken' | 'phoneNumberId'>, toE164: string, body: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(`https://graph.facebook.com/${GRAPH_API_VERSION}/${creds.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: toE164.replace(/\D/g, ''), type: 'text', text: { preview_url: true, body } }),
  });
  const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
  if (!res.ok || !data.messages?.[0]?.id) throw new Error(`WhatsApp gönderimi başarısız: ${data.error?.message ?? res.status}`);
  return data.messages[0].id;
}
