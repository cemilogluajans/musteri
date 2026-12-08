<?php
declare(strict_types=1);
require __DIR__ . '/../app/bootstrap.php';
require APP_ROOT . '/app/views/layout.php';

$services = rows('services');
$team = rows('team');
$works = array_slice(rows('works'), 0, 3);
$colors = ['blue', 'red', 'cyan', 'green'];

page_head(setting('site_title', 'Cemiloğlu Reklam Ajansı'), '', '/', 'home');
?>
<section class="hero">
  <div class="wrap hero-in">
    <h1 class="hero-title">
      <?php if (setting('seo_tagline') !== ''): ?><small class="tagline"><?= e(setting('seo_tagline')) ?></small><?php endif; ?>
      <span class="l1"><?= e(setting('hero_line1', 'PREMİUM')) ?></span>
      <span class="l2"><?= star('hero-star') ?><?= e(setting('hero_line2', 'REKLAM')) ?></span>
      <span class="l3"><?= e(setting('hero_accent', 'AJANSI')) ?><?= burst('hero-burst', 22, 200, 340) ?></span>
    </h1>
  </div>
</section>

<div class="ribbons" aria-hidden="true">
  <div class="ribbon ribbon-blue"><div class="track"><?php for ($i = 0; $i < 12; $i++): ?><span><?= e(setting('ribbon1', 'cemiloğlu & ajans')) ?></span><b>✳</b><?php endfor; ?></div></div>
  <div class="ribbon ribbon-green"><div class="track rev"><?php for ($i = 0; $i < 12; $i++): ?><span><?= e(setting('ribbon2', 'tasarım & reklam')) ?></span><b>✳</b><?php endfor; ?></div></div>
</div>

<section class="sec cream about" id="biz">
  <div class="wrap about-in">
    <h2 class="side-label">biz</h2>
    <div class="about-text">
      <h2 class="sub-title">Mersin'in dijital reklam ajansı</h2><?= paragraphs(setting('about_text')) ?></div>
    <?= burst('about-burst', 26, 110, 250) ?>
  </div>
</section>

<?php if ($team): ?>
<section class="sec dark team">
  <div class="wrap">
    <h2 class="big-title right">ekibimiz<i>.</i></h2>
    <div class="team-grid">
      <?php foreach ($team as $i => $m): ?>
        <article class="member member-<?= $colors[$i % 4] ?>">
          <?= $m['image'] ? '<img src="/uploads/' . e($m['image']) . '" alt="' . e($m['name']) . '" loading="lazy">' : placeholder('fotoğraf') ?>
          <h3><?= nl2br(e(str_replace(' ', "\n", $m['name']))) ?><i>.</i></h3>
          <span><?= e($m['role']) ?></span>
        </article>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<div class="gap" aria-hidden="true"></div>
<?php endif; ?>

<?php if ($services): ?>
<section class="sec dark" id="hizmetler">
  <div class="wrap">
    <h2 class="big-title right">hizmetlerimiz<i>.</i></h2>
    <div class="bars">
      <?php foreach ($services as $i => $s): ?>
        <button type="button" class="bar bar-<?= $colors[$i % 4] ?>" aria-expanded="false">
          <span class="arrow" aria-hidden="true">↘</span>
          <span class="bar-title"><?= e(mb_strtolower($s['title'])) ?>.</span>
          <span class="bar-text"><?= e($s['description']) ?></span>
        </button>
      <?php endforeach; ?>
    </div>
    <?= burst('bars-burst', 34, 0, 180) ?>
  </div>
</section>
<?php endif; ?>

<?php if ($works): ?>
<section class="sec cream" id="isler">
  <div class="wrap works-in">
    <h2 class="side-label">işler</h2>
    <div>
      <div class="works works-3">
        <?php foreach ($works as $w): ?>
          <a class="work" href="/isler">
            <?= $w['image'] ? '<img src="/uploads/' . e($w['image']) . '" alt="' . e($w['title']) . '" loading="lazy">' : placeholder('görsel') ?>
          </a>
        <?php endforeach; ?>
      </div>
      <p class="more"><a class="pill pill-outline-dark" href="/isler">daha fazla</a></p>
    </div>
  </div>
</section>
<?php endif; ?>
<?php
page_foot();
