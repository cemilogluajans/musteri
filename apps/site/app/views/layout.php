<?php
declare(strict_types=1);

function page_head(string $title, string $description = '', string $canonical = '/'): void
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
<meta name="theme-color" content="#0f1115">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/site.css?v=1">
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
<body>
<a class="skip" href="#icerik">İçeriğe geç</a>
<header class="nav" id="ust">
  <div class="wrap nav-in">
    <a class="logo" href="/" aria-label="<?= e($site) ?> ana sayfa"><span class="logo-mark">C</span><span><?= e($site) ?></span></a>
    <button class="nav-toggle" aria-expanded="false" aria-controls="menu" aria-label="Menüyü aç">
      <span></span><span></span>
    </button>
    <nav id="menu" class="menu">
      <a href="/#hizmetler">Hizmetler</a>
      <a href="/#fiyatlar">Fiyatlar</a>
      <?php if (rows('works')): ?><a href="/#isler">İşler</a><?php endif; ?>
      <a href="/#sss">SSS</a>
      <a href="/#iletisim">İletişim</a>
      <a class="btn btn-sm" href="<?= e(wa_link()) ?>" target="_blank" rel="noopener">WhatsApp</a>
    </nav>
  </div>
</header>
<main id="icerik">
<?php
}

function page_foot(): void
{
    $site = setting('site_title', 'Cemiloğlu Ajans');
    $ig = setting('instagram');
    ?>
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <div>
      <a class="logo" href="/"><span class="logo-mark">C</span><span><?= e($site) ?></span></a>
      <p class="muted"><?= e(setting('address')) ?> · <?= e(setting('working_hours')) ?></p>
    </div>
    <div class="foot-links">
      <a href="tel:<?= e(setting('phone')) ?>"><?= e(setting('phone_display')) ?></a>
      <?php if ($ig !== ''): ?><a href="https://instagram.com/<?= e($ig) ?>" target="_blank" rel="noopener">@<?= e($ig) ?></a><?php endif; ?>
      <?php if (setting('email') !== ''): ?><a href="mailto:<?= e(setting('email')) ?>"><?= e(setting('email')) ?></a><?php endif; ?>
      <a href="/kvkk">KVKK Aydınlatma Metni</a>
    </div>
  </div>
  <div class="wrap foot-copy muted">© <?= date('Y') ?> <?= e(setting('company_name', $site)) ?>. Tüm hakları saklıdır.</div>
</footer>
<a class="wa-float" href="<?= e(wa_link()) ?>" target="_blank" rel="noopener" aria-label="WhatsApp ile yazın">
  <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>
</a>
<script src="/assets/js/site.js?v=1" defer></script>
</body>
</html>
<?php
}
