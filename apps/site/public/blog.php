<?php
declare(strict_types=1);
require __DIR__ . '/../app/bootstrap.php';
require APP_ROOT . '/app/views/layout.php';

$posts = rows('posts');
$id = (int) ($_GET['id'] ?? 0);
$post = null;
foreach ($posts as $p) {
    if ((int) $p['id'] === $id) {
        $post = $p;
    }
}
if ($id && !$post) {
    http_response_code(404);
}
page_head($post ? $post['title'] : 'Blog', $post ? mb_substr(strip_tags($post['content']), 0, 155) : '', $post ? '/blog/' . $post['id'] : '/blog', 'inner');
$meta = fn ($p) => trim(implode(' | ', array_filter([$p['author'], $p['published']])));
?>
<section class="sec dark page">
  <div class="wrap narrow-wide">
    <div class="title-wrapper"><h1>blog<i>.</i></h1><span class="line"></span></div>
    <div class="blog-list">
      <?php if ($post): ?>
        <article class="blog-item open">
          <h2><?= e($post['title']) ?></h2>
          <?php if ($meta($post)): ?><span class="meta"><?= e($meta($post)) ?></span><?php endif; ?>
          <?php if ($post['image']): ?><img src="/uploads/<?= e($post['image']) ?>" alt="" loading="lazy"><?php endif; ?>
          <div class="blog-text"><?= paragraphs($post['content']) ?></div>
        </article>
      <?php endif; ?>
      <?php foreach ($posts as $p): if ($post && $p['id'] === $post['id']) continue; ?>
        <div class="blog-item">
          <a href="/blog/<?= (int) $p['id'] ?>"><?= e($p['title']) ?></a>
          <?php if ($meta($p)): ?><span class="meta"><?= e($meta($p)) ?></span><?php endif; ?>
        </div>
      <?php endforeach; ?>
      <?php if (!$posts): ?><p class="empty">Henüz yazı yok.</p><?php endif; ?>
    </div>
  </div>
</section>
<?php
page_foot();
