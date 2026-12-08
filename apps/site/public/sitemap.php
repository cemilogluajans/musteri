<?php
declare(strict_types=1);
require __DIR__ . '/../app/bootstrap.php';
require APP_ROOT . '/app/views/layout.php';

header('Content-Type: application/xml; charset=utf-8');
$base = site_url();
$urls = [['/', '1.0', 'weekly'], ['/isler', '0.8', 'weekly'], ['/blog', '0.7', 'weekly'], ['/kvkk', '0.2', 'yearly']];
foreach (rows('posts') as $p) {
    $urls[] = ['/blog/' . $p['id'], '0.6', 'monthly'];
}
echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
foreach ($urls as [$path, $prio, $freq]) {
    echo '  <url><loc>' . e($base . $path) . '</loc><changefreq>' . $freq . '</changefreq><priority>' . $prio . '</priority></url>' . "\n";
}
echo '</urlset>' . "\n";
