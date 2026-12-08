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

page_head(setting('site_title', 'Cemiloğlu Ajans'));
?>
<section class="hero">
  <div class="wrap hero-in">
    <p class="eyebrow"><?= e(setting('hero_eyebrow')) ?></p>
    <h1><?= e(setting('hero_title')) ?></h1>
    <p class="lead"><?= e(setting('hero_text')) ?></p>
    <div class="hero-cta">
      <a class="btn" href="<?= e(wa_link()) ?>" target="_blank" rel="noopener">WhatsApp'tan yazın</a>
      <a class="btn btn-ghost" href="tel:<?= e(setting('phone')) ?>">Ara: <?= e(setting('phone_display')) ?></a>
    </div>
    <dl class="stats">
      <?php for ($i = 1; $i <= 3; $i++): if (setting("stat{$i}_value") === '') continue; ?>
        <div><dt><?= e(setting("stat{$i}_value")) ?></dt><dd><?= e(setting("stat{$i}_label")) ?></dd></div>
      <?php endfor; ?>
    </dl>
  </div>
  <div class="hero-glow" aria-hidden="true"></div>
</section>

<section class="section about" id="hakkimizda">
  <div class="wrap two-col">
    <h2><?= e(setting('about_title')) ?></h2>
    <div class="prose"><?= paragraphs(setting('about_text')) ?></div>
  </div>
</section>

<?php if ($services): ?>
<section class="section" id="hizmetler">
  <div class="wrap">
    <p class="eyebrow">Hizmetler</p>
    <h2>Bir işletmenin internette ihtiyaç duyduğu her şey</h2>
    <div class="grid cards">
      <?php foreach ($services as $s): ?>
        <article class="card">
          <div class="card-icon"><?= icon($s['icon']) ?></div>
          <h3><?= e($s['title']) ?></h3>
          <p><?= e($s['description']) ?></p>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>

<section class="section steps-sec">
  <div class="wrap">
    <p class="eyebrow">Nasıl çalışıyoruz</p>
    <h2>Dört adımda yayındasınız</h2>
    <ol class="steps">
      <li><strong>Tanışma</strong><span>WhatsApp'tan ya da telefonda işletmenizi ve hedefinizi konuşuyoruz.</span></li>
      <li><strong>Tasarım</strong><span>Size özel taslağı hazırlayıp onayınıza sunuyoruz.</span></li>
      <li><strong>Yayın</strong><span>Alan adı, SSL ve Google kayıtlarıyla siteyi yayına alıyoruz.</span></li>
      <li><strong>Büyüme</strong><span>Google reklamlarıyla sitenize müşteri getiriyor, her ay raporluyoruz.</span></li>
    </ol>
  </div>
</section>

<?php if ($packages): ?>
<section class="section pricing" id="fiyatlar">
  <div class="wrap">
    <p class="eyebrow">Fiyatlar</p>
    <h2>Net fiyat, sürpriz yok</h2>
    <div class="grid prices">
      <?php foreach ($packages as $p): ?>
        <article class="price<?= $p['highlighted'] ? ' price-hl' : '' ?>">
          <?php if ($p['highlighted']): ?><span class="badge">En çok tercih edilen</span><?php endif; ?>
          <h3><?= e($p['name']) ?></h3>
          <p class="amount"><?= e($p['price']) ?> <small><?= e($p['period']) ?></small></p>
          <ul>
            <?php foreach (array_filter(array_map('trim', explode("\n", $p['features']))) as $f): ?>
              <li><?= e($f) ?></li>
            <?php endforeach; ?>
          </ul>
          <a class="btn<?= $p['highlighted'] ? '' : ' btn-ghost' ?>" href="<?= e(wa_link('Merhaba, "' . $p['name'] . '" hakkında bilgi almak istiyorum.')) ?>" target="_blank" rel="noopener">Bilgi al</a>
        </article>
      <?php endforeach; ?>
    </div>
    <p class="muted small">Fiyatlara KDV dahil değildir. Reklam bütçesi Google'a doğrudan ödenir.</p>
  </div>
</section>
<?php endif; ?>

<?php if ($works): ?>
<section class="section" id="isler">
  <div class="wrap">
    <p class="eyebrow">İşler</p>
    <h2>Son çalışmalarımız</h2>
    <div class="grid works">
      <?php foreach ($works as $w): ?>
        <article class="work">
          <?php if ($w['image']): ?><img src="/uploads/<?= e($w['image']) ?>" alt="<?= e($w['title']) ?>" loading="lazy"><?php endif; ?>
          <div class="work-body">
            <span class="muted small"><?= e($w['category']) ?></span>
            <h3><?= e($w['title']) ?></h3>
            <?php if ($w['description']): ?><p><?= e($w['description']) ?></p><?php endif; ?>
            <?php if ($w['url']): ?><a href="<?= e($w['url']) ?>" target="_blank" rel="noopener nofollow">Siteyi gör →</a><?php endif; ?>
          </div>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>

<?php if ($faqs): ?>
<section class="section" id="sss">
  <div class="wrap narrow">
    <p class="eyebrow">Sık sorulan sorular</p>
    <h2>Merak edilenler</h2>
    <div class="faq">
      <?php foreach ($faqs as $f): ?>
        <details><summary><?= e($f['question']) ?></summary><div><?= paragraphs($f['answer']) ?></div></details>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>

<section class="section contact" id="iletisim">
  <div class="wrap two-col">
    <div>
      <p class="eyebrow">İletişim</p>
      <h2><?= e(setting('cta_title')) ?></h2>
      <p class="lead"><?= e(setting('cta_text')) ?></p>
      <ul class="contact-list">
        <li><a href="tel:<?= e(setting('phone')) ?>"><?= e(setting('phone_display')) ?></a></li>
        <li><a href="<?= e(wa_link()) ?>" target="_blank" rel="noopener">WhatsApp ile yazın</a></li>
        <?php if (setting('instagram') !== ''): ?><li><a href="https://instagram.com/<?= e(setting('instagram')) ?>" target="_blank" rel="noopener">Instagram: @<?= e(setting('instagram')) ?></a></li><?php endif; ?>
        <?php if (setting('email') !== ''): ?><li><a href="mailto:<?= e(setting('email')) ?>"><?= e(setting('email')) ?></a></li><?php endif; ?>
        <?php if (setting('address') !== ''): ?><li><?= e(setting('address')) ?></li><?php endif; ?>
        <li class="muted"><?= e(setting('working_hours')) ?></li>
      </ul>
      <?php if ($map = map_embed_src(setting('map_embed'))): ?>
        <div class="map"><iframe src="<?= e($map) ?>" title="Konum haritası" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
      <?php endif; ?>
    </div>
    <form class="form" method="post" action="/iletisim.php">
      <?php if ($flash): ?><p class="alert alert-<?= e($flash['type']) ?>" role="status"><?= e($flash['msg']) ?></p><?php endif; ?>
      <?= csrf_field() ?>
      <label>Adınız<input name="name" required maxlength="100" value="<?= e($old['name'] ?? '') ?>" autocomplete="name"></label>
      <label>Telefon<input name="phone" type="tel" required maxlength="30" value="<?= e($old['phone'] ?? '') ?>" autocomplete="tel"></label>
      <label>İşletmeniz <span class="muted">(isteğe bağlı)</span><input name="business" maxlength="150" value="<?= e($old['business'] ?? '') ?>"></label>
      <label>Mesajınız<textarea name="message" rows="4" maxlength="2000"><?= e($old['message'] ?? '') ?></textarea></label>
      <div class="hp" aria-hidden="true"><label>Web sitesi<input name="website" tabindex="-1" autocomplete="off"></label></div>
      <label class="check"><input type="checkbox" name="kvkk" value="1" required> <span><a href="/kvkk" target="_blank">KVKK aydınlatma metnini</a> okudum, bana dönüş yapılması için bilgilerimin işlenmesini kabul ediyorum.</span></label>
      <button class="btn" type="submit">Gönder</button>
    </form>
  </div>
</section>
<?php
page_foot();
