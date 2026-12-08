// Panelde gösterilen Türkçe etiketler.

export const STATUS_LABELS: Record<string, string> = {
  NEW_BUSINESS: 'Yeni işletme',
  AWAITING_ANALYSIS: 'Analiz bekliyor',
  ANALYSIS_DONE: 'Analiz tamamlandı',
  DEMO_IN_PROGRESS: 'Demo hazırlanıyor',
  DEMO_READY: 'Demo hazır',
  AWAITING_SEND: 'Gönderim bekliyor',
  OFFER_SENT: 'Teklif gönderildi',
  MESSAGE_DELIVERED: 'Mesaj teslim edildi',
  MESSAGE_READ: 'Mesaj okundu',
  REPLIED: 'Cevap verdi',
  WANTS_INFO: 'Bilgi istiyor',
  ASKED_PRICE: 'Fiyat sordu',
  DEMO_VIEWED: 'Demo incelendi',
  UNDECIDED: 'Kararsız',
  INTERESTED: 'İlgileniyor',
  WANTS_CALL: 'Telefon görüşmesi istiyor',
  ACCEPTED_CALL: 'Aranmayı kabul etti',
  HANDED_TO_AGENT: 'Ajans yetkilisine yönlendirildi',
  NOT_INTERESTED: 'İlgilenmiyor',
  OPTED_OUT: 'İletişim istemiyor',
  SALE_WON: 'Satış tamamlandı',
  SALE_LOST: 'Satış başarısız',
};

export const ANALYSIS_LABELS: Record<string, string> = {
  NO_WEBSITE: 'İnternet sitesi bulunmuyor',
  WEBSITE_DOWN: 'İnternet sitesi çalışmıyor',
  WEBSITE_OUTDATED: 'İnternet sitesi güncel değil',
  POOR_MOBILE: 'Mobil uyumluluk yetersiz',
  POOR_SEO: 'SEO altyapısı yetersiz',
  LOW_VISIBILITY: 'Dijital görünürlük düşük',
  INCOMPLETE_MAP_PROFILE: 'Harita profili eksik',
  WEBSITE_ADEQUATE: 'İnternet sitesi yeterli',
  STRONG_DIGITAL: 'Dijital altyapı güçlü',
  INSUFFICIENT_DATA: 'Veri yetersiz',
};

export const AUTOMATION_LABELS: Record<string, string> = {
  sector_selection: 'Otomatik sektör seçimi',
  research: 'Otomatik işletme araştırması',
  website_audit: 'Otomatik web sitesi analizi',
  map_audit: 'Otomatik harita analizi',
  demo_generation: 'Otomatik demo üretimi',
  demo_publish: 'Otomatik demo yayını',
  offer_queue: 'Gönderim kuyruğu hazırlama',
  ai_replies: 'Otomatik yapay zekâ cevapları',
  telegram_instant: 'Anlık Telegram bildirimleri',
  telegram_daily: 'Gün sonu Telegram raporu',
  report_weekly: 'Haftalık rapor',
  report_monthly: 'Aylık rapor',
  seo_audit: 'SEO analizi (siteler ve haritalar)',
  seo_report: 'SEO raporu',
};

export const QUEUES = {
  orchestrator: 'orchestrator',
  research: 'research',
  analysis: 'analysis',
  demo: 'demo',
  conversation: 'conversation',
  notify: 'notify',
  seo: 'seo',
} as const;

export const EMERGENCY_STOP_KEY = 'system:emergency_stop';
