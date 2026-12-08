<?php
declare(strict_types=1);

const APP_ROOT = __DIR__ . '/..';
const DATA_DIR = APP_ROOT . '/data';
const UPLOAD_DIR = APP_ROOT . '/public/uploads';

$config = [
    'db_path' => DATA_DIR . '/site.sqlite',
    'base_url' => '',
    'site_url' => 'https://cemilogluajans.com',
];
if (is_file(APP_ROOT . '/config.local.php')) {
    $config = array_merge($config, require APP_ROOT . '/config.local.php');
}

error_reporting(E_ALL);
ini_set('display_errors', '0');
date_default_timezone_set('Europe/Istanbul');

if (session_status() === PHP_SESSION_NONE && PHP_SAPI !== 'cli') {
    session_name('ca_sess');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

require __DIR__ . '/db.php';
require __DIR__ . '/helpers.php';
