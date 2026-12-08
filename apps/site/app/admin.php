<?php
declare(strict_types=1);

const ADMIN_IDLE_SECONDS = 7200;

function admin_count(): int
{
    return (int) db()->query('SELECT COUNT(*) FROM admins')->fetchColumn();
}

function current_admin(): ?array
{
    if (empty($_SESSION['admin_id'])) {
        return null;
    }
    if (time() - (int) ($_SESSION['admin_seen'] ?? 0) > ADMIN_IDLE_SECONDS) {
        unset($_SESSION['admin_id']);
        return null;
    }
    $_SESSION['admin_seen'] = time();
    $st = db()->prepare('SELECT id, username FROM admins WHERE id = ?');
    $st->execute([$_SESSION['admin_id']]);
    return $st->fetch() ?: null;
}

function admin_login(int $id): void
{
    session_regenerate_id(true);
    $_SESSION['admin_id'] = $id;
    $_SESSION['admin_seen'] = time();
    unset($_SESSION['csrf']);
}

function setup_key_path(): string
{
    return DATA_DIR . '/kurulum-anahtari.txt';
}

/** The one-time key needed to create the first admin. Created on demand; deleted after setup. */
function setup_key(): string
{
    $p = setup_key_path();
    if (!is_file($p)) {
        file_put_contents($p, bin2hex(random_bytes(12)) . "\n");
        @chmod($p, 0640);
    }
    return trim((string) file_get_contents($p));
}

function create_admin(string $username, string $password): void
{
    db()->prepare('INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?)')
        ->execute([$username, password_hash($password, PASSWORD_DEFAULT), date('Y-m-d H:i:s')]);
}

function password_problem(string $pw): ?string
{
    if (mb_strlen($pw) < 10) {
        return 'Şifre en az 10 karakter olmalı.';
    }
    return null;
}

/**
 * Editable list tables and their form fields.
 * type: text | textarea | icon | check | number | image | url
 */
function admin_tables(): array
{
    return [
        'hizmetler' => ['table' => 'services', 'title' => 'Hizmetler', 'one' => 'hizmet', 'list' => 'title', 'fields' => [
            'title' => ['Başlık', 'text', true],
            'description' => ['Açıklama (şerite tıklanınca açılır)', 'textarea', false],
            'sort' => ['Sıra', 'number', false],
            'active' => ['Sitede göster', 'check', false],
        ]],
        'isler' => ['table' => 'works', 'title' => 'İşler', 'one' => 'iş', 'list' => 'title', 'fields' => [
            'title' => ['Proje adı', 'text', true],
            'category' => ['Kategori (İşler sayfasındaki filtre; hizmet adıyla aynı yazın)', 'text', false],
            'description' => ['Kısa açıklama', 'textarea', false],
            'image' => ['Görsel (JPG, PNG, WebP; en fazla 4 MB)', 'image', false],
            'url' => ['Bağlantı (isteğe bağlı)', 'url', false],
            'sort' => ['Sıra', 'number', false],
            'active' => ['Sitede göster', 'check', false],
        ]],
        'ekip' => ['table' => 'team', 'title' => 'Ekip', 'one' => 'kişi', 'list' => 'name', 'fields' => [
            'name' => ['Ad soyad', 'text', true],
            'role' => ['Unvan', 'text', false],
            'image' => ['Fotoğraf (dikey, ör. 520x706; JPG, PNG, WebP)', 'image', false],
            'sort' => ['Sıra', 'number', false],
            'active' => ['Sitede göster', 'check', false],
        ]],
        'referanslar' => ['table' => 'refs', 'title' => 'Referanslar', 'one' => 'referans', 'list' => 'name', 'fields' => [
            'name' => ['Firma adı', 'text', true],
            'image' => ['Logo (beyaz/şeffaf PNG önerilir)', 'image', false],
            'url' => ['Bağlantı (isteğe bağlı)', 'url', false],
            'sort' => ['Sıra', 'number', false],
            'active' => ['Sitede göster', 'check', false],
        ]],
        'blog' => ['table' => 'posts', 'title' => 'Blog', 'one' => 'yazı', 'list' => 'title', 'fields' => [
            'title' => ['Başlık', 'text', true],
            'author' => ['Yazar', 'text', false],
            'published' => ['Tarih (ör. 08.12.2026)', 'text', false],
            'image' => ['Görsel (isteğe bağlı)', 'image', false],
            'content' => ['Yazı (paragrafları boş satırla ayırın)', 'textarea', true],
            'sort' => ['Sıra (küçük olan üstte)', 'number', false],
            'active' => ['Yayında', 'check', false],
        ]],
    ];
}

function setting_groups(): array
{
    return [
        'Logo ve simge' => [
            'logo_header' => ['Üst logo (açık renk, şeffaf PNG/WebP; boşsa mevcut logo)', 'image'],
            'logo_footer' => ['Alt logo (mavi, şeffaf PNG/WebP; boşsa mevcut logo)', 'image'],
            'favicon' => ['Sekme simgesi (kare PNG, ör. 64x64; boşsa mevcut simge)', 'image'],
        ],
        'Genel' => [
            'site_title' => ['Site adı', 'text'],
            'company_name' => ['Şirket unvanı (alt bilgi ve KVKK)', 'text'],
            'seo_title' => ['Google başlığı (ana sayfa, 60 karakter civarı)', 'text'],
            'meta_description' => ['Google açıklaması (150 karakter civarı)', 'textarea'],
            'seo_tagline' => ['Büyük başlığın üstündeki küçük yazı (ör. mersin reklam ajansı · web tasarım)', 'text'],
        ],
        'Giriş bölümü' => [
            'hero_line1' => ['Büyük başlık 1. satır', 'text'],
            'hero_line2' => ['Büyük başlık 2. satır', 'text'],
            'hero_accent' => ['Yeşil italik satır', 'text'],
            'hero_text' => ['Alt metin', 'textarea'],
            'ribbon1' => ['Mavi kayan şerit yazısı', 'text'],
            'ribbon2' => ['Yeşil kayan şerit yazısı', 'text'],
        ],
        'Biz bölümü' => [
            'about_text' => ['Metin (paragrafları boş satırla ayırın)', 'textarea'],
        ],
        'İletişim' => [
            'phone_display' => ['Telefon (görünen)', 'text'],
            'phone' => ['Telefon (arama bağlantısı, ör. +905318410347)', 'text'],
            'whatsapp' => ['WhatsApp numarası (ör. 905318410347)', 'text'],
            'whatsapp_text' => ['WhatsApp hazır mesajı', 'textarea'],
            'instagram' => ['Instagram kullanıcı adı (@ olmadan)', 'text'],
            'email' => ['E-posta', 'text'],
            'address' => ['Adres / bölge', 'text'],
            'working_hours' => ['Çalışma saatleri', 'text'],
            'map_embed' => ['Harita (Google Haritalar > Paylaş > Harita yerleştir kodunu yapıştırın; boş bırakılırsa harita gösterilmez)', 'textarea'],
        ],
    ];
}

/** Validate and store an uploaded image; returns the stored file name or null. */
function store_upload(array $file, ?string &$error): ?string
{
    $error = null;
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ($file['error'] !== UPLOAD_ERR_OK || $file['size'] > 4 * 1024 * 1024) {
        $error = 'Görsel yüklenemedi (en fazla 4 MB).';
        return null;
    }
    $info = @getimagesize($file['tmp_name']);
    $ext = match ($info['mime'] ?? '') {
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        default => null,
    };
    if (!$ext) {
        $error = 'Yalnızca JPG, PNG veya WebP yükleyebilirsiniz.';
        return null;
    }
    if (!is_dir(UPLOAD_DIR)) {
        mkdir(UPLOAD_DIR, 0755, true);
    }
    $name = date('Ymd') . '-' . bin2hex(random_bytes(8)) . '.' . $ext;
    if (!move_uploaded_file($file['tmp_name'], UPLOAD_DIR . '/' . $name)) {
        $error = 'Görsel kaydedilemedi. Klasör izinlerini kontrol edin.';
        return null;
    }
    return $name;
}

function delete_upload(string $name): void
{
    if ($name !== '' && preg_match('/^[\w.-]+$/', $name) && is_file(UPLOAD_DIR . '/' . $name)) {
        @unlink(UPLOAD_DIR . '/' . $name);
    }
}
