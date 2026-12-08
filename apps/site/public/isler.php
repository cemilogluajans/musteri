<?php
declare(strict_types=1);
require __DIR__ . '/../app/bootstrap.php';
require APP_ROOT . '/app/views/layout.php';

$works = rows('works');
$cats = array_values(array_unique(array_filter(array_map(fn ($w) => trim($w['category']), $works))));
page_head('İşler: Mersin Web Tasarım ve Reklam Çalışmaları', 'Cemiloğlu Reklam Ajansı\'nın Mersin\'deki web tasarım, kurumsal kimlik ve reklam çalışmaları.', '/isler', 'inner');
?>
<section class="sec dark page">
  <div class="wrap">
    <div class="title-wrapper"><h1>işler<i>.</i></h1><span class="line"></span></div>
    <?php if ($cats): ?>
    <div class="tags" role="tablist">
      <button class="tag on" data-filter="*">tümü</button>
      <?php foreach ($cats as $c): ?><button class="tag" data-filter="<?= e(mb_strtolower($c)) ?>"><?= e(mb_strtolower($c)) ?></button><?php endforeach; ?>
    </div>
    <?php endif; ?>
    <div class="works works-2">
      <?php foreach ($works as $w): ?>
        <figure class="work" data-cat="<?= e(mb_strtolower(trim($w['category']))) ?>">
          <?php if ($w['image']): ?>
            <a href="/uploads/<?= e($w['image']) ?>" data-lightbox><img src="/uploads/<?= e($w['image']) ?>" alt="<?= e($w['title']) ?>" loading="lazy"></a>
          <?php else: ?><?= placeholder('görsel') ?><?php endif; ?>
          <figcaption><strong><?= e($w['title']) ?></strong><?php if ($w['url']): ?> · <a href="<?= e($w['url']) ?>" target="_blank" rel="noopener nofollow">siteyi gör</a><?php endif; ?></figcaption>
        </figure>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php
page_foot();
