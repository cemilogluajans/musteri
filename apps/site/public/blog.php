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
$ld = $post ? [
    '@type' => 'BlogPosting',
    'headline' => $post['title'],
    'author' => ['@type' => 'Person', 'name' => $post['author'] ?: setting('site_title')],
    'publisher' => ['@id' => site_url() . '/#isletme'],
    'mainEntityOfPage' => site_url() . '/blog/' . $post['id'],
    'inLanguage' => 'tr-TR',
] + ($post['image'] ? ['image' => site_url() . '/uploads/' . $post['image']] : []) : null;
page_head($post ? $post['title'] : 'Blog: Mersin Reklam ve Web Tasarım Yazıları', $post ? mb_substr(preg_replace('/\s+/', ' ', strip_tags($post['content'])), 0, 155) : 'Mersin\'de dijital reklam, web tasarım ve sosyal medya üzerine Cemiloğlu Reklam Ajansı yazıları.', $post ? '/blog/' . $post['id'] : '/blog', 'inner', $ld);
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
