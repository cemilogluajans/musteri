# Müşteri Kazanım Sistemi

Türkiye'nin 81 ilindeki işletmeleri sektör sektör araştıran, dijital durumlarını analiz eden, demo site hazırlayan ve ilgilenen müşterileri ajansa yönlendiren otomasyon platformu.

Plan ve mimari: proje dokümanı "Müşteri kazanım sistemi: mimari ve geliştirme planı".

## Durum

| Aşama | İçerik | Durum |
| --- | --- | --- |
| 1 | Veri tabanı, giriş/2FA/roller, sektör motoru, işletme araştırması, mükerrer birleştirme, panel | Tamamlandı |
| 2 | Site ve harita analizi, yapay zekâ notu, demo site üretimi, kalite kontrol, demo sunucusu | Tamamlandı |
| 3 | Yarı otomatik WhatsApp gönderimi, yapay zekâ temsilcisi, Telegram | — |
| 4 | Raporlar, maliyet limitleri, canlıya alma | — |

## Yapı

```
apps/api        NestJS REST API (/api)
apps/worker     BullMQ işçileri: günlük akış, araştırma
apps/control    Next.js yönetim paneli (/control)
apps/demos      Demo site sunucusu (ayrı alt alan adı, noindex)
packages/db     Prisma şeması (40 tablo), migration'lar, seed
packages/shared Normalizasyon, mükerrer eşleştirme, sektör seçimi, şifreleme
packages/ai     Yapılandırılabilir model sağlayıcı (OpenAI, Anthropic, uyumlu API'ler), istemler
packages/demo-templates  Sektör grupları, paletler, düzenler, demo HTML üretici
infra/          Docker, Nginx, yedekleme
```

## Sunucuya kurulum (Docker Compose)

```sh
cp .env.example .env          # değerleri doldurun; JWT_SECRET ve ENCRYPTION_KEY için: openssl rand -hex 32
docker compose up -d --build
docker compose exec api sh -c "pnpm --filter @mk/db seed"   # 81 il, İstanbul ve Mersin ilçeleri, 43 sektör, fiyatlar, ilk yönetici
```

Demo siteler için `infra/nginx/demos.conf` ile ayrı bir alt alan adı (ör. `demo.ajans-domain.com`) açın ve `.env` içinde `DEMO_BASE_URL` olarak girin.

Nginx'te mevcut ajans sitesinin server bloğuna `infra/nginx/control.conf` içeriğini ekleyin. Panel `https://ajans-domain.com/control` adresinde açılır.

**Plesk:** Docker eklentisiyle aynı compose dosyası kullanılabilir. Alan adının "Apache & nginx Ayarları" bölümündeki "Ek nginx yönergeleri" alanına `infra/nginx/control.conf` içeriğini yapıştırın. SSL için Plesk'in Let's Encrypt eklentisini kullanın.

## İlk kullanım

1. Panele `ADMIN_EMAIL` / `ADMIN_PASSWORD` ile girin, Genel Ayarlar'dan iki faktörlü doğrulamayı açın.
2. Araştırma kaynağı: anahtar girilmezse OpenStreetMap kullanılır (ücretsiz, anahtarsız; kapsamı Google'dan düşüktür). Google Places API anahtarı girildiğinde sistem otomatik olarak Google'a geçer. Yapay zekâ anahtarı girilmezse analiz notları ve demo metinleri kural tabanlı/şablon metinlerle üretilir.
3. İşletme Araştırmaları'ndan ilk araştırmayı elle başlatın veya Otomasyon Ayarları'ndan "Otomatik sektör seçimi" ve "Otomatik işletme araştırması"nı açın (varsayılan: her gece 00.00).

Anahtar girilmemiş entegrasyonlar panelde "Yapılandırma bekleniyor" olarak görünür; araştırma görevleri bu durumda hata nedeniyle "Başarısız" olarak işaretlenir.

## Analiz ve demo akışı

Otomasyon Ayarları'nda "Otomatik web sitesi analizi" açıksa yeni işletmeler, "Otomatik demo üretimi" açıksa analizi biten işletmeler her 10 dakikada bir sıraya alınır. "Otomatik demo yayını" kapalıysa demolar taslak kalır ve panelden yayınlanır. Her demo kalite kontrolden geçer: bilgilendirme alanı, noindex, mobil/tablet/masaüstü taşma, sayfa içi bağlantılar ve doğrulanmamış iddia (yorum, ödül, yıl, fiyat, indirim) kontrolü. Geçemeyen demo yayınlanmaz.

Demo metinleri işletme hakkında doğrulanmamış bilgi içermez; görseller temsili simgelerdir ve sayfada "temsili" olarak belirtilir. Formlar ve iletişim butonları demo modunda çalışır, bilgi göndermez.

## Maliyet notu

Google ile her aktif ilçe × 2 arama terimi kadar sorgu yapılır (örneğin sadece İstanbul açıkken 39 × 2 = 78 sorgu), her sorgu en fazla 3 sayfa yapar (en fazla 234 istek). Güncel Places API fiyatlarını Google Maps Platform fiyat sayfasından kontrol edin; `SECTOR_MAX_ALIASES` ve `PLACES_MAX_PAGES` ile azaltılabilir.

## Veri kuralları

- OpenStreetMap verisi ODbL lisanslıdır: © OpenStreetMap katkıda bulunanlar. Veriler ajans içinde kullanılır; veri tabanı dışarıya dağıtılırsa ODbL koşulları geçerlidir.
- Google Places verisinden yalnızca `place_id` kalıcı kimliktir; puan, yorum ve harita bağlantısı `business_sources` içinde `cachedUntil` ile tutulur ve dışa aktarıma girmez. Saklama süresini Google Maps Platform şartlarına göre hukuk danışmanınızla teyit edin.
- Bulunamayan bilgi tahmin edilmez, boş kalır.
- Aynı işletme farklı sorgu veya platformdan gelirse telefon, alan adı, platform kimliği ve ad+adres ile tek profilde birleşir; aynı alan adlı farklı ilçedeki şubeler ayrı tutulur.

## Geliştirme ve testler

```sh
pnpm install
pnpm --filter @mk/db exec prisma migrate deploy    # DATABASE_URL gerekli
pnpm --filter @mk/shared test                      # birim testleri
pnpm --filter @mk/worker test                      # kabul testleri 1, 2, 3, 4, 9 (PostgreSQL + Redis)
pnpm --filter @mk/api test                         # kabul testi 22 ve panel uç noktaları
```

Testler varsayılan olarak `postgresql://mk:mk@localhost:5432/mk_test` ve yerel Redis kullanır (`TEST_DATABASE_URL`, `TEST_REDIS_URL` ile değiştirilebilir).

## Yedekleme

```sh
./infra/backup/backup.sh ./backups          # 14 günden eski yedekler silinir
./infra/backup/restore.sh backups/mk-...dump
```

## İller ve ilçeler

- 81 il plaka koduyla kurulur. Varsayılan olarak İstanbul (öncelik 1) ve Mersin (öncelik 2) açıktır; diğer iller panelde **İller** sayfasından açılır, öncelik numarasıyla sıralanır.
- İstanbul ve Mersin ilçeleri hazır gelir. Başka bir il açıldığında ilçeleri OpenStreetMap idari sınırlarından (ISO 3166-2 kodu, ör. TR-01) otomatik çekilir; **İlçeleri güncelle** düğmesiyle tekrar çekilebilir.
- Her ilçe ayrıca kapatılabilir. `RESEARCH_MAX_JOBS_PER_DAY` ile günlük görev sayısı sınırlanırsa öncelikli iller önce taranır.

## WhatsApp, satış asistanı ve Telegram (3. aşama)

- **Gönderilecekler**: Demosu yayında, cep telefonu olan ve sitesi yetersiz işletmeler için mesaj hazırlanır ("Gönderim kuyruğu hazırlama" otomasyonu). Çalışan "WhatsApp'ta aç" der, mesaj WhatsApp Business uygulamasında hazır açılır, gönderimi kendisi yapar. Günlük sınır ve gönderim saatleri Genel Ayarlar'dan değişir. Her mesajda "RET" satırı vardır ve silinemez.
- **WhatsApp Cloud API (coexistence)**: Webhook adresi `https://<alan-adı>/api/webhooks/whatsapp`. Meta uygulamasında `messages` ve `smb_message_echoes` alanlarına abone olun. API Entegrasyonları'na erişim anahtarı, phone number ID, app secret ve doğrulama anahtarını girin. İmzasız istekler reddedilir. Uygulamadan gönderilen ilk teklif otomatik "gönderildi" olur.
- **Satış asistanı**: İşletme cevap yazınca 24 saatlik pencere içinde yanıt verir ("Otomatik yapay zekâ cevapları" açıkken). Fiyatları yalnızca Genel Ayarlar'daki listeden verir; IBAN, ödeme, indirim, garanti veya listede olmayan tutar içeren cevaplar gönderilmez ve konuşma ekibe devredilir. Yapay zekâ anahtarı yoksa kural tabanlı asistan çalışır. Ekip "Konuşmayı devral" dediğinde ya da uygulamadan yazdığında yapay zekâ susar.
- **Telegram**: Bot anahtarı ve izinli sohbet kimliklerini girin, `PUBLIC_API_URL` ve `CONTROL_PUBLIC_URL` değişkenlerini tanımlayın, ardından `POST /api/telegram/register-webhook` ile butonları etkinleştirin. İlgilenen müşteri bildirimlerinde "Aradım / Sonra ara / Satış oldu / İlgilenmiyor" butonları vardır. Gün sonu raporu `telegram_daily` zamanlamasıyla gider.

