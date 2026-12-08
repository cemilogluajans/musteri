// Telegram Bot API yardımcıları: mesaj gönderme, butonlar ve webhook gizli anahtarı.
import { createHmac } from 'crypto';

export interface TelegramCredentials {
  botToken: string;
  allowedChatIds: string[];
}

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export function parseTelegramCredentials(raw: Record<string, string> | null | undefined): TelegramCredentials | null {
  if (!raw?.botToken) return null;
  const allowedChatIds = (raw.allowedChatIds ?? '').split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  if (!allowedChatIds.length) return null;
  return { botToken: raw.botToken, allowedChatIds };
}

/** Telegram'ın X-Telegram-Bot-Api-Secret-Token başlığı için tahmin edilemez, sabit anahtar. */
export function telegramWebhookSecret(botToken: string, encryptionKey: string): string {
  return createHmac('sha256', encryptionKey).update(`telegram:${botToken}`).digest('hex').slice(0, 48);
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function telegramCall<T = unknown>(botToken: string, method: string, body: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<T> {
  const res = await fetchImpl(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method} başarısız: ${data.description ?? res.status}`);
  return data.result as T;
}

export async function sendTelegramMessage(botToken: string, chatId: string, html: string, buttons: InlineButton[][] = [], fetchImpl: typeof fetch = fetch): Promise<number> {
  const result = await telegramCall<{ message_id: number }>(botToken, 'sendMessage', {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
  }, fetchImpl);
  return result.message_id;
}
