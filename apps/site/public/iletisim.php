<?php
declare(strict_types=1);
require __DIR__ . '/../app/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    redirect('/#iletisim');
}

$in = static fn (string $k, int $max): string => mb_substr(trim((string) ($_POST[$k] ?? '')), 0, $max);
$data = [
    'name' => $in('name', 100),
    'phone' => $in('phone', 30),
    'business' => $in('business', 150),
    'message' => $in('message', 2000),
];

// Bots fill the hidden field; pretend success.
if (($_POST['website'] ?? '') !== '') {
    flash('Teşekkürler, mesajınız alındı. En kısa sürede dönüş yapacağız.');
    redirect('/#iletisim');
}

$error = null;
if (!csrf_ok()) {
    $error = 'Oturum süreniz dolmuş olabilir. Lütfen formu tekrar gönderin.';
} elseif ($data['name'] === '' || !preg_match('/^[0-9+()\s-]{7,30}$/', $data['phone'])) {
    $error = 'Lütfen adınızı ve geçerli bir telefon numarası yazın.';
} elseif (empty($_POST['kvkk'])) {
    $error = 'Devam etmek için KVKK onay kutusunu işaretleyin.';
} elseif (too_many('contact', 5, 3600)) {
    $error = 'Çok fazla deneme yapıldı. Lütfen bize WhatsApp\'tan yazın.';
}

if ($error) {
    $_SESSION['old'] = $data;
    flash($error, 'err');
    redirect('/#iletisim');
}

record_attempt('contact');
db()->prepare('INSERT INTO messages (name, phone, business, message, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    ->execute([$data['name'], $data['phone'], $data['business'], $data['message'], client_ip(), date('Y-m-d H:i:s')]);

flash('Teşekkürler, mesajınız alındı. En kısa sürede dönüş yapacağız.');
redirect('/#iletisim');
