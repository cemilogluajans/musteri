<?php
declare(strict_types=1);

function migrate(PDO $pdo): void
{
    $pdo->exec(<<<SQL
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'web', sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, price TEXT NOT NULL DEFAULT '',
  period TEXT NOT NULL DEFAULT '', features TEXT NOT NULL DEFAULT '', highlighted INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS works (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS faqs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL, answer TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '', business TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '', is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS team (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS refs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, image TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, slug TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '',
  published TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS attempts (ip TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS attempts_ip ON attempts (ip, kind, at);
SQL);
}

/** Theme v2: four service bars, placeholder team, works and references (all editable in the panel). */
function seed_v2(PDO $pdo): void
{
    $pdo->beginTransaction();
    $old = $pdo->query('SELECT title FROM services ORDER BY sort, id')->fetchAll(PDO::FETCH_COLUMN);
    $firstSeed = ['Web sitesi tasarımı', 'Google Ads yönetimi', 'Google Haritalar ve SEO', 'Sosyal medya', 'Kurumsal kimlik', 'Yapay zekâ çözümleri'];
    if ($old === [] || $old === $firstSeed) {
        $pdo->exec('DELETE FROM services');
        $st = $pdo->prepare('INSERT INTO services (title, description, icon, sort) VALUES (?, ?, ?, ?)');
        foreach ([
            ['Kreatif tasarım', 'Logo, kurumsal kimlik, katalog, menü ve kampanya görselleri. Markanızın her yerde aynı güçlü dili konuşmasını sağlıyoruz.', 'brand'],
            ['Dijital tasarım', 'Hızlı açılan, mobilde kusursuz görünen web siteleri ve sosyal medya tasarımları. Ziyaretçiyi müşteriye çeviren sade arayüzler.', 'web'],
            ['Dijital pazarlama', 'Google Ads, Google Haritalar ve sosyal medya reklamları. Bütçenizi doğru kitleye harcıyor, sonucu her ay raporluyoruz.', 'ads'],
            ['Yapay zekâ', 'WhatsApp ve site asistanları, içerik üretimi ve veri analizi. Yapay zekâyı işletmenizin günlük işlerine uyarlıyoruz.', 'ai'],
        ] as $i => $r) {
            $st->execute([$r[0], $r[1], $r[2], $i]);
        }
    }
    if ((int) $pdo->query('SELECT COUNT(*) FROM team')->fetchColumn() === 0) {
        $st = $pdo->prepare('INSERT INTO team (name, role, sort) VALUES (?, ?, ?)');
        foreach (['kurucu', 'yönetici', 'kreatif direktör'] as $i => $role) {
            $st->execute(['ad soyad', $role, $i]);
        }
    }
    if ((int) $pdo->query('SELECT COUNT(*) FROM works')->fetchColumn() === 0) {
        $st = $pdo->prepare('INSERT INTO works (title, category, sort) VALUES (?, ?, ?)');
        foreach (['Kreatif tasarım', 'Dijital tasarım', 'Dijital pazarlama'] as $i => $cat) {
            $st->execute(['Proje adı', $cat, $i]);
        }
    }
    if ((int) $pdo->query('SELECT COUNT(*) FROM refs')->fetchColumn() === 0) {
        $st = $pdo->prepare('INSERT INTO refs (name, sort) VALUES (?, ?)');
        for ($i = 0; $i < 4; $i++) {
            $st->execute(['Referans ' . ($i + 1), $i]);
        }
    }
    $v1 = ['hero_line1' => 'DİJİTAL', 'hero_accent' => 'Ajansı', 'ribbon1' => 'cemiloğlu&ajans', 'ribbon2' => 'web&reklam'];
    $del = $pdo->prepare('DELETE FROM settings WHERE key = ? AND value = ?');
    foreach ($v1 as $k => $v) {
        $del->execute([$k, $v]);
    }
    $set = $pdo->prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    foreach ([
        'hero_line1' => 'PREMİUM', 'hero_line2' => 'REKLAM', 'hero_accent' => 'AJANSI',
        'ribbon1' => 'cemiloğlu & ajans', 'ribbon2' => 'tasarım & reklam', 'logo_text' => 'cemiloğlu',
    ] as $k => $v) {
        $set->execute([$k, $v]);
    }
    $pdo->exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('seed_v2', '1')");
    $pdo->commit();
}

function seed(PDO $pdo): void
{
    $settings = [
        'site_title' => 'Cemiloğlu Ajans',
        'meta_description' => 'Cemiloğlu Ajans: İstanbul\'da işletmeler için web sitesi, Google Ads, sosyal medya ve kurumsal kimlik. Hızlı teslim, net fiyat.',
        'hero_text' => 'İşletmenizi internette bulunur, seçilir ve aranır hale getiriyoruz. Web sitesi, Google reklamları ve sosyal medya tek elden.',
        'about_title' => 'Küçük ve orta ölçekli işletmelerin dijital ortağı',
        'about_text' => "Müşterileriniz sizi önce telefonda arıyor: Google'da, haritada, Instagram'da. Orada yoksanız ya da sayfanız eski kalmışsa, o müşteri rakibinize gidiyor.\n\nCemiloğlu Ajans olarak işletmenize uygun, hızlı açılan ve mobilde iyi görünen bir site kuruyor, onu Google reklamları ve sosyal medyayla destekliyoruz. Ne yaptığımızı sade bir dille anlatıyor, sonucu rakamlarla gösteriyoruz.",
        'stat1_value' => '7 gün', 'stat1_label' => 'ortalama site teslimi',
        'stat2_value' => '%100', 'stat2_label' => 'mobil uyumlu tasarım',
        'stat3_value' => '7/24', 'stat3_label' => 'WhatsApp destek',
        'phone_display' => '0531 841 03 47',
        'phone' => '+905318410347',
        'whatsapp' => '905318410347',
        'whatsapp_text' => 'Merhaba, web sitesi ve reklam hizmetleriniz hakkında bilgi almak istiyorum.',
        'instagram' => 'cemilogluajans',
        'email' => '',
        'address' => 'İstanbul',
        'map_embed' => '',
        'working_hours' => 'Pazartesi – Cumartesi, 09:00 – 19:00',
        'cta_title' => 'Sitenizi bu hafta yayına alalım.',
        'cta_text' => 'Bize işletmenizi anlatın, size uygun planı ve fiyatı aynı gün iletelim.',
        'company_name' => 'Cemiloğlu Ajans',
    ];
    $st = $pdo->prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    foreach ($settings as $k => $v) {
        $st->execute([$k, $v]);
    }

    $services = [
        ['Web sitesi tasarımı', 'İşletmenize özel, hızlı açılan ve mobilde kusursuz görünen kurumsal site. Alan adı, SSL ve WhatsApp butonu dahil.', 'web'],
        ['Google Ads yönetimi', 'Sizi arayan müşterinin karşısına çıkan arama reklamları. Kurulum, anahtar kelime seçimi ve aylık bakım.', 'ads'],
        ['Google Haritalar ve SEO', 'İşletme profilinizi düzenliyor, sitenizi Google\'ın anlayacağı şekilde hazırlıyoruz. Yakındaki müşteri sizi bulsun.', 'seo'],
        ['Sosyal medya', 'Instagram ve Facebook için düzenli paylaşım, hikâye tasarımı ve hedefli reklam kampanyaları.', 'social'],
        ['Kurumsal kimlik', 'Logo, renk ve yazı dili, kartvizit ve menü gibi basılı işler. Markanız her yerde aynı görünsün.', 'brand'],
        ['Yapay zekâ çözümleri', 'Sık sorulan sorulara cevap veren WhatsApp ve site asistanları, içerik üretiminde yapay zekâ desteği.', 'ai'],
    ];
    $st = $pdo->prepare('INSERT INTO services (title, description, icon, sort) VALUES (?, ?, ?, ?)');
    foreach ($services as $i => $s) {
        $st->execute([$s[0], $s[1], $s[2], $i]);
    }

    $packages = [
        ['Kurumsal web sitesi', '15.000 TL', 'tek seferlik', "Size özel tasarım, 5 sayfaya kadar\nMobil uyumlu ve hızlı\nAlan adı ve SSL kurulumu\nWhatsApp ve arama butonları\nGoogle Haritalar entegrasyonu\nİçerik düzenleme paneli", 1],
        ['Google Ads kurulumu', 'Hediye', 'site ile birlikte', "Hesap ve dönüşüm takibi kurulumu\nAnahtar kelime araştırması\nİlk kampanyanın hazırlanması\nReklam metinleri", 0],
        ['Reklam bakımı', '1.000 TL', 'aylık', "Kampanyaların haftalık kontrolü\nBütçe ve teklif optimizasyonu\nGereksiz tıklamaların engellenmesi\nAylık sade rapor", 0],
    ];
    $st = $pdo->prepare('INSERT INTO packages (name, price, period, features, highlighted, sort) VALUES (?, ?, ?, ?, ?, ?)');
    foreach ($packages as $i => $p) {
        $st->execute([$p[0], $p[1], $p[2], $p[3], $p[4], $i]);
    }

    $faqs = [
        ['Site ne kadar sürede hazır olur?', 'İçerikleriniz (logo, fotoğraf, hizmet bilgileri) elimize ulaştıktan sonra genellikle 7 iş günü içinde yayına alıyoruz.'],
        ['Alan adı ve hosting ücreti fiyata dahil mi?', 'İlk yılın alan adı ve SSL kurulumunu biz yapıyoruz. Hosting tercihinizi birlikte belirliyor, size en uygun seçeneği öneriyoruz.'],
        ['Siteyi sonradan kendim güncelleyebilir miyim?', 'Evet. Metinleri, fotoğrafları ve fiyatları değiştirebileceğiniz basit bir yönetim paneli teslim ediyoruz. İsterseniz güncellemeleri biz de yapıyoruz.'],
        ['Reklam bütçesi bakım ücretine dahil mi?', 'Hayır. Aylık 1.000 TL bakım ücretimizdir; Google\'a ödenen reklam bütçesini siz belirlersiniz ve doğrudan Google\'a ödenir.'],
        ['Sözleşme süresi var mı?', 'Web sitesi tek seferlik bir hizmettir. Reklam bakımı aylık ilerler, istediğiniz ay bırakabilirsiniz.'],
    ];
    $st = $pdo->prepare('INSERT INTO faqs (question, answer, sort) VALUES (?, ?, ?)');
    foreach ($faqs as $i => $f) {
        $st->execute([$f[0], $f[1], $i]);
    }
}
