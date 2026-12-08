<?php
// Yerel geliştirme: php -S localhost:8080 -t public bin/dev-router.php
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (preg_match('#^/kvkk/?$#', $path)) {
    require __DIR__ . '/../public/kvkk.php';
    return true;
}
if (preg_match('#^/uploads/.*\.php#i', $path)) {
    http_response_code(403);
    return true;
}
return false;
