<?php
declare(strict_types=1);
require __DIR__ . '/../app/bootstrap.php';
require APP_ROOT . '/app/views/layout.php';

$services = rows('services');
$packages = rows('packages');
$works = rows('works');
$faqs = rows('faqs');
$flash = flash();
$old = $_SESSION['old'] ?? [];
unset($_SESSION['old']);
$colors = ['blue', 'red', 'cyan', 'green'];
$ribbon1 = setting('ribbon1', 'cemiloğlu&ajans');
$ribbon2 = setting('ribbon2', 'web&reklam');

page_head(setting('site_title', 'Cemiloğlu Ajans'));
?>
<section class="hero">
  <div class="wrap hero-in">
    <h1 class="hero-title">
      <span class="l1"><?= e(setting('hero_line1', 'DİJİTAL')) ?></span>
      <span class="l2"><?= star('hero-star') ?><?= e(setting('hero_line2', 'REKLAM')) ?></span>
      <span class="l3"><?= e(setting('hero_accent', 'Ajansı')) ?><?= burst('hero-burst', 22, 200, 340) ?></span>
    </h1>
    <p class="hero-text"><?= e(setting('hero_text')) ?></p>
    <div class="hero-cta">
      <a class="pill pill-light" href="<?= e(wa_link()) ?>" target="_blank" rel="noopener">WhatsApp'tan yazın</a>
      <a class="pill pill-outline" href="tel:<?= e(setting('phone')) ?>"><?= e(setting('phone_display')) ?></a>
    </div>
  </div>
</section>

<div class="ribbons" aria-hidden="true">
  <div class="ribbon ribbon-green"><div class="track"><?php for ($i = 0; $i < 12; $i++): ?><span><?= e($ribbon2) ?></span><b>✳</b><?php endfor; ?></div></div>
  <div class="ribbon ribbon-blue"><div class="track rev"><?php for ($i = 0; $i < 12; $i++): ?><span><?= e($ribbon1) ?></span><b>✳</b><?php endfor; ?></div></div>
</div>

<section class="sec cream about" id="biz">
  <div class="wrap about-in">
    <h2 class="side-label">biz</h2>
    <div class="about-text">
      <h3><?= e(setting('about_title')) ?></h3>
      <?= paragraphs(setting('about_text')) ?>
      <dl class="stats">
        <?php for ($i = 1; $i <= 3; $i++): if (setting("stat{$i}_value") === '') continue; ?>
          <div><dt><?= e(setting("stat{$i}_value")) ?></dt><dd><?= e(setting("stat{$i}_label")) ?></dd></div>
        <?php endfor; ?>
      </dl>
    </div>
    <?= burst('about-burst', 26, 110, 250) ?>
  </div>
</section>

<?php if ($services): ?>
<section class="sec dark" id="hizmetler">
  <div class="wrap">
    <h2 class="big-title right">hizmetlerimiz<i>.</i></h2>
    <div class="bars">
      <?php foreach ($services as $i => $s): ?>
        <article class="bar bar-<?= $colors[$i % 4] ?>" tabindex="0">
          <span class="arrow" aria-hidden="true">↘</span>
          <h3><?= e(mb_strtolower($s['title'])) ?><i>.</i></h3>
          <p><?= e($s['description']) ?></p>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>

<section class="sec cream steps-sec">
  <div class="wrap">
    <h2 class="big-title">nasıl çalışıyoruz<i>.</i></h2>
    <ol class="steps">
      <li><strong>tanışma.</strong><span>WhatsApp'tan ya da telefonda işletmenizi ve hedefinizi konuşuyoruz.</span></li>
      <li><strong>tasarım.</strong><span>Size özel taslağı hazırlayıp onayınıza sunuyoruz.</span></li>
      <li><strong>yayın.</strong><span>Alan adı, SSL ve Google kayıtlarıyla siteyi yayına alıyoruz.</span></li>
      <li><strong>büyüme.</strong><span>Google reklamlarıyla sitenize müşteri getiriyor, her ay raporluyoruz.</span></li>
    </ol>
  </div>
</section>

<?php if ($packages): ?>
<section class="sec blue" id="fiyatlar">
  <div class="wrap">
    <h2 class="big-title">fiyatlar<i>.</i></h2>
    <div class="prices">
      <?php foreach ($packages as $p): ?>
        <article class="price<?= $p['highlighted'] ? ' hl' : '' ?>">
          <?php if ($p['highlighted']): ?><span class="badge">en çok tercih edilen</span><?php endif; ?>
          <h3><?= e(mb_strtolower($p['name'])) ?><i>.</i></h3>
          <p class="amount"><?= e($p['price']) ?> <small><?= e($p['period']) ?></small></p>
          <ul>
            <?php foreach (array_filter(array_map('trim', explode("\n", $p['features']))) as $f): ?><li><?= e($f) ?></li><?php endforeach; ?>
          </ul>
          <a class="pill pill-dark" href="<?= e(wa_link('Merhaba, "' . $p['name'] . '" hakkında bilgi almak istiyorum.')) ?>" target="_blank" rel="noopener">bilgi al</a>
        </article>
      <?php endforeach; ?>
    </div>
    <p class="note">Fiyatlara KDV dahil değildir. Reklam bütçesi Google'a doğrudan ödenir.</p>
  </div>
</section>
<?php endif; ?>

<?php if ($works): ?>
<section class="sec cream" id="isler">
  <div class="wrap works-in">
    <h2 class="side-label">işler</h2>
    <div class="works">
      <?php foreach ($works as $w): ?>
        <article class="work">
          <?php if ($w['image']): ?><img src="/uploads/<?= e($w['image']) ?>" alt="<?= e($w['title']) ?>" loading="lazy"><?php endif; ?>
          <div class="work-body">
            <span><?= e($w['category']) ?></span>
            <h3><?= e($w['title']) ?></h3>
            <?php if ($w['description']): ?><p><?= e($w['description']) ?></p><?php endif; ?>
            <?php if ($w['url']): ?><a class="pill pill-outline-dark" href="<?= e($w['url']) ?>" target="_blank" rel="noopener nofollow">siteyi gör</a><?php endif; ?>
          </div>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>

<?php if ($faqs): ?>
<section class="sec dark" id="sss">
  <div class="wrap narrow">
    <h2 class="big-title">merak edilenler<i>.</i></h2>
    <div class="faq">
      <?php foreach ($faqs as $f): ?>
        <details><summary><?= e($f['question']) ?></summary><div><?= paragraphs($f['answer']) ?></div></details>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>

<section class="sec cream contact" id="iletisim">
  <div class="wrap">
    <div class="contact-head">
      <svg class="contact-arrow" viewBox="0 0 60 60" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4"><path d="M56 4 6 54M6 18v36h36"/></svg>
      <span class="contact-line"></span>
      <h2>bize ulaşın<i>.</i></h2>
    </div>
    <div class="contact-grid">
      <div>
        <p class="contact-logo"><?= logo_text() ?></p>
        <p class="lead"><?= e(setting('cta_title')) ?> <?= e(setting('cta_text')) ?></p>
        <dl class="contact-list">
          <div><dt>telefon.</dt><dd><a href="tel:<?= e(setting('phone')) ?>"><?= e(setting('phone_display')) ?></a></dd></div>
          <div><dt>whatsapp.</dt><dd><a href="<?= e(wa_link()) ?>" target="_blank" rel="noopener">hemen yazın</a></dd></div>
          <?php if (setting('instagram') !== ''): ?><div><dt>instagram.</dt><dd><a href="https://instagram.com/<?= e(setting('instagram')) ?>" target="_blank" rel="noopener">@<?= e(setting('instagram')) ?></a></dd></div><?php endif; ?>
          <?php if (setting('email') !== ''): ?><div><dt>e-posta.</dt><dd><a href="mailto:<?= e(setting('email')) ?>"><?= e(setting('email')) ?></a></dd></div><?php endif; ?>
          <?php if (setting('address') !== ''): ?><div><dt>adres.</dt><dd><?= e(setting('address')) ?></dd></div><?php endif; ?>
          <?php if (setting('working_hours') !== ''): ?><div><dt>çalışma saatleri.</dt><dd><?= e(setting('working_hours')) ?></dd></div><?php endif; ?>
        </dl>
        <?php if ($map = map_embed_src(setting('map_embed'))): ?>
          <div class="map"><iframe src="<?= e($map) ?>" title="Konum haritası" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
        <?php endif; ?>
      </div>
      <form class="form" method="post" action="/iletisim.php">
        <?php if ($flash): ?><p class="alert alert-<?= e($flash['type']) ?>" role="status"><?= e($flash['msg']) ?></p><?php endif; ?>
        <?= csrf_field() ?>
        <label>adınız<input name="name" required maxlength="100" value="<?= e($old['name'] ?? '') ?>" autocomplete="name"></label>
        <label>telefon<input name="phone" type="tel" required maxlength="30" value="<?= e($old['phone'] ?? '') ?>" autocomplete="tel"></label>
        <label>işletmeniz <small>(isteğe bağlı)</small><input name="business" maxlength="150" value="<?= e($old['business'] ?? '') ?>"></label>
        <label>mesajınız<textarea name="message" rows="4" maxlength="2000"><?= e($old['message'] ?? '') ?></textarea></label>
        <div class="hp" aria-hidden="true"><label>Web sitesi<input name="website" tabindex="-1" autocomplete="off"></label></div>
        <label class="check"><input type="checkbox" name="kvkk" value="1" required> <span><a href="/kvkk" target="_blank">KVKK aydınlatma metnini</a> okudum, bana dönüş yapılması için bilgilerimin işlenmesini kabul ediyorum.</span></label>
        <button class="pill pill-blue" type="submit">gönder</button>
      </form>
    </div>
  </div>
</section>
<?php
page_foot();
