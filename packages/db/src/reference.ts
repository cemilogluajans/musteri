// Sabit referans verileri: Türkiye'nin 81 ili (plaka kodu ile), İstanbul'un 39 ilçesi, başlangıç sektörleri, otomasyonlar, ajanlar.


// Kurulumda hazır gelen ilçe listeleri. Diğer illerin ilçeleri OpenStreetMap'ten senkronlanır.
export const MERSIN_DISTRICTS: string[] = [
  'Akdeniz', 'Anamur', 'Aydıncık', 'Bozyazı', 'Çamlıyayla', 'Erdemli', 'Gülnar',
  'Mezitli', 'Mut', 'Silifke', 'Tarsus', 'Toroslar', 'Yenişehir',
];

// Plaka sırasına göre 81 il: indeks + 1 = plaka kodu.
export const PROVINCES: string[] = [
  'Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Amasya', 'Ankara',
  'Antalya', 'Artvin', 'Aydın', 'Balıkesir', 'Bilecik', 'Bingöl',
  'Bitlis', 'Bolu', 'Burdur', 'Bursa', 'Çanakkale', 'Çankırı',
  'Çorum', 'Denizli', 'Diyarbakır', 'Edirne', 'Elazığ', 'Erzincan',
  'Erzurum', 'Eskişehir', 'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkari',
  'Hatay', 'Isparta', 'Mersin', 'İstanbul', 'İzmir', 'Kars',
  'Kastamonu', 'Kayseri', 'Kırklareli', 'Kırşehir', 'Kocaeli', 'Konya',
  'Kütahya', 'Malatya', 'Manisa', 'Kahramanmaraş', 'Mardin', 'Muğla',
  'Muş', 'Nevşehir', 'Niğde', 'Ordu', 'Rize', 'Sakarya',
  'Samsun', 'Siirt', 'Sinop', 'Sivas', 'Tekirdağ', 'Tokat',
  'Trabzon', 'Tunceli', 'Şanlıurfa', 'Uşak', 'Van', 'Yozgat',
  'Zonguldak', 'Aksaray', 'Bayburt', 'Karaman', 'Kırıkkale', 'Batman',
  'Şırnak', 'Bartın', 'Ardahan', 'Iğdır', 'Yalova', 'Karabük',
  'Kilis', 'Osmaniye', 'Düzce',
];

// Kurulumda varsayılan olarak açık iller ve öncelikleri (diğerleri panelden açılır).
export const DEFAULT_ACTIVE_PROVINCES: [string, number][] = [['İstanbul', 1], ['Mersin', 2]];

// İstanbul ilçeleri.
export const DISTRICTS: string[] = [
  'Adalar', 'Arnavutköy', 'Ataşehir', 'Avcılar', 'Bağcılar', 'Bahçelievler', 'Bakırköy',
  'Başakşehir', 'Bayrampaşa', 'Beşiktaş', 'Beykoz', 'Beylikdüzü', 'Beyoğlu', 'Büyükçekmece',
  'Çatalca', 'Çekmeköy', 'Esenler', 'Esenyurt', 'Eyüpsultan', 'Fatih', 'Gaziosmanpaşa',
  'Güngören', 'Kadıköy', 'Kağıthane', 'Kartal', 'Küçükçekmece', 'Maltepe', 'Pendik',
  'Sancaktepe', 'Sarıyer', 'Silivri', 'Sultanbeyli', 'Sultangazi', 'Şile', 'Şişli',
  'Tuzla', 'Ümraniye', 'Üsküdar', 'Zeytinburnu',
];

// [ad, arama takma adları]
export const SECTORS: [string, string[]][] = [
  ['Erkek kuaförleri', ['erkek kuaförü', 'berber']],
  ['Kadın kuaförleri', ['kadın kuaförü', 'bayan kuaför']],
  ['Güzellik salonları', ['güzellik merkezi', 'güzellik salonu']],
  ['Petshoplar', ['petshop', 'pet shop']],
  ['Veteriner klinikleri', ['veteriner', 'veteriner kliniği']],
  ['Oto yıkamacılar', ['oto yıkama', 'araç yıkama']],
  ['Oto ekspertiz firmaları', ['oto ekspertiz', 'araç ekspertiz']],
  ['Oto tamircileri', ['oto tamir', 'oto servis']],
  ['Lastikçiler', ['lastikçi', 'lastik servisi']],
  ['Araç kiralama firmaları', ['araç kiralama', 'rent a car']],
  ['Halı yıkamacılar', ['halı yıkama']],
  ['Evden eve nakliyat firmaları', ['evden eve nakliyat', 'nakliyat']],
  ['Temizlik şirketleri', ['temizlik şirketi', 'ev temizliği']],
  ['Çiçekçiler', ['çiçekçi']],
  ['Mobilyacılar', ['mobilya mağazası', 'mobilyacı']],
  ['Restoranlar', ['restoran', 'lokanta']],
  ['Kafeler', ['kafe', 'cafe']],
  ['Pastaneler', ['pastane']],
  ['Organizasyon firmaları', ['organizasyon', 'etkinlik organizasyonu']],
  ['Düğün salonları', ['düğün salonu']],
  ['Emlak ofisleri', ['emlak ofisi', 'emlakçı']],
  ['Sürücü kursları', ['sürücü kursu']],
  ['Özel eğitim kurumları', ['özel eğitim', 'etüt merkezi']],
  ['Spor salonları', ['spor salonu', 'fitness']],
  ['Pilates salonları', ['pilates']],
  ['Klima servisleri', ['klima servisi']],
  ['Kombi servisleri', ['kombi servisi']],
  ['Elektrikçiler', ['elektrikçi']],
  ['Su tesisatçıları', ['su tesisatçısı', 'tesisatçı']],
  ['Çilingirler', ['çilingir']],
  ['Cam balkon firmaları', ['cam balkon']],
  ['İnşaat firmaları', ['inşaat firması']],
  ['Mimarlık ofisleri', ['mimarlık ofisi', 'mimar']],
  ['Fotoğraf stüdyoları', ['fotoğraf stüdyosu', 'fotoğrafçı']],
  ['Matbaalar', ['matbaa']],
  ['Perde mağazaları', ['perde mağazası', 'perdeci']],
  ['Butikler', ['butik', 'giyim butiği']],
  ['Turizm acenteleri', ['turizm acentesi', 'seyahat acentesi']],
  ['Oteller', ['otel']],
  ['Pansiyonlar', ['pansiyon']],
  ['Bilgisayar servisleri', ['bilgisayar servisi', 'bilgisayar tamiri']],
  ['Telefon tamircileri', ['telefon tamiri', 'cep telefonu servisi']],
  ['İş makinesi kiralama firmaları', ['iş makinesi kiralama']],
];

// Varsayılan olarak hepsi kapalı. Canlı mesajlaşma yönetici açana kadar çalışmaz.
export const AUTOMATIONS: [string, string, string | null][] = [
  ['sector_selection', 'Otomatik sektör seçimi', '0 0 * * *'],
  ['research', 'Otomatik işletme araştırması', '15 0 * * *'],
  ['website_audit', 'Otomatik web sitesi analizi', '0 1 * * *'],
  ['map_audit', 'Otomatik harita analizi', '0 1 * * *'],
  ['demo_generation', 'Otomatik demo üretimi', '0 3 * * *'],
  ['demo_publish', 'Otomatik demo yayını', null],
  ['offer_queue', 'Gönderim kuyruğu hazırlama', '0 9 * * *'],
  ['ai_replies', 'Otomatik yapay zekâ cevapları', null],
  ['telegram_instant', 'Anlık Telegram bildirimleri', null],
  ['telegram_daily', 'Gün sonu Telegram raporu', '59 23 * * *'],
  ['report_weekly', 'Haftalık rapor', '0 8 * * 1'],
  ['report_monthly', 'Aylık rapor', '0 8 1 * *'],
  ['seo_audit', 'SEO analizi (siteler ve haritalar)', '0 4 * * *'],
  ['seo_report', 'SEO raporu', '0 8 * * 1'],
];

export const AGENTS: [string, string, string[]][] = [
  ['sector_researcher', 'Sektör araştırmacısı', ['sectors:read', 'sectors:write']],
  ['business_researcher', 'İşletme araştırmacısı', ['research:write', 'businesses:write']],
  ['data_validator', 'Veri doğrulayıcı', ['businesses:read', 'businesses:merge']],
  ['digital_analyst', 'Dijital analiz uzmanı', ['businesses:read', 'audits:write']],
  ['web_designer', 'Web tasarımcısı', ['businesses:read', 'demos:write']],
  ['quality_control', 'Kalite kontrol uzmanı', ['demos:read', 'demos:status']],
  ['offer_writer', 'Teklif hazırlayıcısı', ['businesses:read', 'offers:write']],
  ['sales_agent', 'WhatsApp satış temsilcisi', ['conversations:read', 'messages:write']],
  ['intent_analyst', 'Müşteri niyet analiz uzmanı', ['conversations:read', 'intents:write']],
  ['reporter', 'Raporlama uzmanı', ['reports:write', 'stats:read']],
  ['seo_specialist', 'SEO uzmanı', ['seo:read', 'seo:write']],
  ['system_auditor', 'Sistem denetçisi', ['logs:read', 'costs:read']],
];

export const SEED_DISTRICTS: Record<string, string[]> = {
  'İstanbul': DISTRICTS,
  Mersin: MERSIN_DISTRICTS,
};
