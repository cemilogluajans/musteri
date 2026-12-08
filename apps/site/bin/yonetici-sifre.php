<?php
// Kullanım: php bin/yonetici-sifre.php <kullanici_adi>
// Kullanıcı yoksa oluşturur, varsa şifresini sıfırlar. Şifre ekrandan sorulur.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    exit(1);
}
require __DIR__ . '/../app/bootstrap.php';
require APP_ROOT . '/app/admin.php';

$user = $argv[1] ?? '';
if (!preg_match('/^[\w.@-]{3,50}$/u', $user)) {
    fwrite(STDERR, "Kullanım: php bin/yonetici-sifre.php <kullanici_adi>\n");
    exit(1);
}
fwrite(STDOUT, 'Yeni şifre: ');
@system('stty -echo');
$pw = trim((string) fgets(STDIN));
@system('stty echo');
fwrite(STDOUT, "\n");
if ($msg = password_problem($pw)) {
    fwrite(STDERR, $msg . "\n");
    exit(1);
}
$st = db()->prepare('SELECT id FROM admins WHERE username = ?');
$st->execute([$user]);
if ($id = $st->fetchColumn()) {
    db()->prepare('UPDATE admins SET password_hash = ? WHERE id = ?')->execute([password_hash($pw, PASSWORD_DEFAULT), $id]);
    echo "Şifre güncellendi.\n";
} else {
    create_admin($user, $pw);
    @unlink(setup_key_path());
    echo "Yönetici oluşturuldu.\n";
}
