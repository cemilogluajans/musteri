<?php
declare(strict_types=1);

function logo_text(): string
{
    $name = setting('logo_text', 'cemiloğlu');
    return '<span class="logo-word">' . e($name) . '<i>.</i></span>';
}

function page_head(string $title, string $description = '', string $canonical = '/', string $bodyClass = ''): void
{
    $site = setting('site_title', 'Cemiloğlu Ajans');
    $full = $title === $site ? $site : $title . ' · ' . $site;
    $desc = $description !== '' ? $description : setting('meta_description');
    $host = (!empty($_SERVER['HTTPS']) ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? 'cemilogluajans.com');
    ?>
<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= e($full) ?></title>
<meta name="description" content="<?= e($desc) ?>">
<link rel="canonical" href="<?= e($host . $canonical) ?>">
<meta property="og:type" content="website">
<meta property="og:title" content="<?= e($full) ?>">
<meta property="og:description" content="<?= e($desc) ?>">
<meta property="og:url" content="<?= e($host . $canonical) ?>">
<meta property="og:locale" content="tr_TR">
<meta name="theme-color" content="#000000">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;600;800;900&family=DM+Serif+Display:ital@1&display=swap">
<link rel="stylesheet" href="/assets/css/theme.css?v=2">
<script type="application/ld+json"><?= json_encode([
    '@context' => 'https://schema.org',
    '@type' => 'ProfessionalService',
    'name' => setting('company_name', $site),
    'url' => $host . '/',
    'telephone' => setting('phone'),
    'address' => ['@type' => 'PostalAddress', 'addressLocality' => setting('address', 'İstanbul'), 'addressCountry' => 'TR'],
    'sameAs' => setting('instagram') !== '' ? ['https://instagram.com/' . setting('instagram')] : [],
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
</head>
<body class="<?= e($bodyClass) ?>">
<a class="skip" href="#icerik">İçeriğe geç</a>
<header class="nav">
  <div class="wrap nav-in">
    <a class="logo" href="/" aria-label="<?= e($site) ?> ana sayfa"><?= logo_text() ?></a>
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
      <p class="contact-logo"><?= logo_text() ?></p>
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
