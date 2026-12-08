<?php
declare(strict_types=1);

function asset_or_upload(string $key, string $default): string
{
    $f = setting($key);
    return ($f !== '' && preg_match('/^[\w.-]+$/', $f) && is_file(UPLOAD_DIR . '/' . $f)) ? '/uploads/' . $f : $default;
}

function logo_img(string $which = 'header'): string
{
    $src = $which === 'footer'
        ? asset_or_upload('logo_footer', '/assets/img/logo-footer.webp')
        : asset_or_upload('logo_header', '/assets/img/logo-header.webp');
    $name = setting('site_title', 'Cemiloğlu Reklam Ajansı');
    return '<img class="logo-img logo-' . $which . '" src="' . e($src) . '" alt="' . e($name) . '" width="265" height="52">';
}

function site_url(): string
{
    global $config;
    $u = $config['site_url'] ?? '';
    if ($u === '') {
        $u = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? 'cemilogluajans.com');
    }
    return rtrim($u, '/');
}

/** @param array<string,mixed>|null $extraLd additional JSON-LD node */
function page_head(string $title, string $description = '', string $canonical = '/', string $bodyClass = '', ?array $extraLd = null): void
{
    $site = setting('site_title', 'Cemiloğlu Reklam Ajansı');
    $full = $canonical === '/' ? setting('seo_title', $site) : $title . ' | ' . $site;
    $desc = $description !== '' ? $description : setting('meta_description');
    $base = site_url();
    $url = $base . $canonical;
    $ig = setting('instagram');
    $addr = setting('address');
    $street = trim(explode(',', $addr)[0] ?? '');
    $business = [
        '@type' => ['LocalBusiness', 'ProfessionalService'],
        '@id' => $base . '/#isletme',
        'name' => setting('company_name', $site),
        'alternateName' => $site,
        'description' => setting('meta_description'),
        'url' => $base . '/',
        'image' => $base . '/assets/img/og.png',
        'logo' => $base . '/assets/img/logo-footer.webp',
        'telephone' => setting('phone'),
        'priceRange' => '₺₺',
        'address' => [
            '@type' => 'PostalAddress',
            'streetAddress' => $street,
            'addressLocality' => 'Akdeniz',
            'addressRegion' => 'Mersin',
            'addressCountry' => 'TR',
        ],
        'areaServed' => [
            ['@type' => 'City', 'name' => 'Mersin'],
            ['@type' => 'AdministrativeArea', 'name' => 'Akdeniz'],
            ['@type' => 'AdministrativeArea', 'name' => 'Yenişehir'],
            ['@type' => 'AdministrativeArea', 'name' => 'Mezitli'],
            ['@type' => 'AdministrativeArea', 'name' => 'Toroslar'],
            ['@type' => 'AdministrativeArea', 'name' => 'Tarsus'],
        ],
        'knowsAbout' => ['Web tasarım', 'Reklam ajansı', 'Google Ads', 'Sosyal medya yönetimi', 'Kurumsal kimlik', 'SEO', 'Yapay zekâ çözümleri'],
        'hasOfferCatalog' => [
            '@type' => 'OfferCatalog',
            'name' => 'Hizmetler',
            'itemListElement' => array_map(fn ($s) => ['@type' => 'Offer', 'itemOffered' => ['@type' => 'Service', 'name' => $s['title'], 'description' => $s['description'], 'areaServed' => 'Mersin']], rows('services')),
        ],
        'sameAs' => $ig !== '' ? ['https://www.instagram.com/' . $ig] : [],
    ];
    if (setting('working_hours') !== '') {
        $business['openingHoursSpecification'] = [['@type' => 'OpeningHoursSpecification', 'dayOfWeek' => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], 'opens' => '09:00', 'closes' => '19:00']];
    }
    $graph = [
        $business,
        ['@type' => 'WebSite', '@id' => $base . '/#site', 'url' => $base . '/', 'name' => $site, 'inLanguage' => 'tr-TR', 'publisher' => ['@id' => $base . '/#isletme']],
        ['@type' => 'WebPage', '@id' => $url . '#sayfa', 'url' => $url, 'name' => $full, 'description' => $desc, 'isPartOf' => ['@id' => $base . '/#site'], 'about' => ['@id' => $base . '/#isletme'], 'inLanguage' => 'tr-TR'],
    ];
    if ($extraLd) {
        $graph[] = $extraLd;
    }
    ?>
<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= e($full) ?></title>
<meta name="description" content="<?= e($desc) ?>">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="<?= e($url) ?>">
<meta name="geo.region" content="TR-33">
<meta name="geo.placename" content="Mersin">
<meta property="og:type" content="<?= $extraLd ? 'article' : 'website' ?>">
<meta property="og:site_name" content="<?= e($site) ?>">
<meta property="og:title" content="<?= e($full) ?>">
<meta property="og:description" content="<?= e($desc) ?>">
<meta property="og:url" content="<?= e($url) ?>">
<meta property="og:image" content="<?= e($base) ?>/assets/img/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="tr_TR">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#000000">
<link rel="icon" href="<?= e(asset_or_upload('favicon', '/assets/img/favicon.ico')) ?>">
<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;600;800;900&family=DM+Serif+Display:ital@1&display=swap">
<link rel="stylesheet" href="/assets/css/theme.css?v=5">
<script type="application/ld+json"><?= json_encode(['@context' => 'https://schema.org', '@graph' => $graph], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
</head>
<body class="<?= e($bodyClass) ?>">
<a class="skip" href="#icerik">İçeriğe geç</a>
<header class="nav">
  <div class="wrap nav-in">
    <a class="logo" href="/" aria-label="<?= e($site) ?> ana sayfa"><?= logo_img() ?></a>
    <button class="nav-toggle" aria-expanded="false" aria-controls="menu" aria-label="Menüyü aç"><span></span><span></span></button>
    <nav id="menu" class="menu">
      <a href="/#biz">biz</a>
      <a href="/#hizmetler">hizmetler</a>
      <a href="/isler">işler</a>
      <a href="/#referanslar">referanslar</a>
      <a href="/blog">blog</a>
      <a href="#iletisim">bize ulaşın</a>
    </nav>
  </div>
</header>
<main id="icerik">
<?php
}

function placeholder(string $label = 'görsel'): string
{
    return '<div class="ph" role="img" aria-label="' . e($label) . '"><span>' . e($label) . '</span></div>';
}

function references_band(): void
{
    $refs = rows('refs');
    if (!$refs) {
        return;
    } ?>
<section class="sec blue refs" id="referanslar">
  <div class="wrap">
    <h2 class="big-title">referanslarımız<i>.</i></h2>
    <div class="ref-slider" data-slider>
      <button class="ref-nav prev" aria-label="Önceki">‹</button>
      <div class="ref-track">
        <?php foreach ($refs as $r): $tag = $r['url'] ? 'a' : 'div'; ?>
          <<?= $tag ?> class="ref"<?= $r['url'] ? ' href="' . e($r['url']) . '" target="_blank" rel="noopener nofollow"' : '' ?>>
            <?= $r['image'] ? '<img src="/uploads/' . e($r['image']) . '" alt="' . e($r['name']) . '" loading="lazy">' : placeholder('logo') ?>
          </<?= $tag ?>>
        <?php endforeach; ?>
      </div>
      <button class="ref-nav next" aria-label="Sonraki">›</button>
    </div>
  </div>
</section>
<?php
}

function page_foot(bool $refs = true): void
{
    $site = setting('site_title', 'Cemiloğlu Ajans');
    if ($refs) {
        references_band();
    } ?>
<section class="sec cream contact" id="iletisim">
  <div class="wrap">
    <div class="contact-head">
      <svg class="contact-arrow" viewBox="0 0 60 60" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4"><path d="M56 4 6 54M6 18v36h36"/></svg>
      <span class="contact-line"></span>
      <h2>bize ulaşın<i>.</i></h2>
    </div>
    <div class="contact-grid">
      <p class="contact-logo"><?= logo_img('footer') ?></p>
      <div>
        <dl class="contact-list">
          <div><dt>iletişim.</dt><dd><a href="tel:<?= e(setting('phone')) ?>"><?= e(setting('phone_display')) ?></a></dd></div>
          <div><dt>whatsapp.</dt><dd><a href="<?= e(wa_link()) ?>" target="_blank" rel="noopener">hemen yazın</a></dd></div>
          <?php if (setting('email') !== ''): ?><div><dt>e-posta.</dt><dd><a href="mailto:<?= e(setting('email')) ?>"><?= e(setting('email')) ?></a></dd></div><?php endif; ?>
          <?php if (setting('address') !== ''): ?><div><dt>adres.</dt><dd><?= e(setting('address')) ?></dd></div><?php endif; ?>
          <?php if (setting('instagram') !== ''): ?><div><dt>sosyal medya.</dt><dd><a href="https://instagram.com/<?= e(setting('instagram')) ?>" target="_blank" rel="noopener">instagram</a></dd></div><?php endif; ?>
        </dl>
        <?php if ($map = map_embed_src(setting('map_embed'))): ?>
          <div class="map"><iframe src="<?= e($map) ?>" title="Konum haritası" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
        <?php endif; ?>
      </div>
    </div>
  </div>
</section>
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <span>Copyright © <?= date('Y') ?> <?= e(setting('company_name', $site)) ?></span>
    <a href="/kvkk">KVKK</a>
  </div>
</footer>
<a class="wa-float" href="<?= e(wa_link()) ?>" target="_blank" rel="noopener" aria-label="WhatsApp ile yazın">
  <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>
</a>
<script src="/assets/js/site.js?v=3" defer></script>
</body>
</html>
<?php
}

/** Decorative burst of lines (original artwork). */
function burst(string $class = '', int $rays = 28, float $from = 0, float $to = 360): string
{
    $lines = '';
    for ($i = 0; $i < $rays; $i++) {
        $a = deg2rad($from + ($to - $from) * $i / max(1, $rays - ($to - $from >= 360 ? 0 : 1)));
        $r1 = 34 + ($i % 2) * 10;
        $lines .= sprintf('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f"/>', 100 + cos($a) * $r1, 100 + sin($a) * $r1, 100 + cos($a) * 98, 100 + sin($a) * 98);
    }
    return '<svg class="burst ' . e($class) . '" viewBox="0 0 200 200" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">' . $lines . '</svg>';
}

function star(string $class = ''): string
{
    return '<svg class="star ' . e($class) . '" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="M50 0l7 33 28-19-19 28 34 8-34 8 19 28-28-19-7 33-7-33-28 19 19-28L0 50l34-8-19-28 28 19z"/></svg>';
}
