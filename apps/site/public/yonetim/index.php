<?php
declare(strict_types=1);
require __DIR__ . '/../../app/bootstrap.php';
require APP_ROOT . '/app/admin.php';

header('X-Robots-Tag: noindex, nofollow');
header('X-Frame-Options: DENY');
header('Referrer-Policy: same-origin');

$p = (string) ($_GET['p'] ?? 'panel');
$post = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($post && !csrf_ok()) {
    flash('Oturum süresi doldu, lütfen tekrar deneyin.', 'err');
    redirect('/yonetim/?p=' . rawurlencode($p));
}

/* ---------- first setup ---------- */
if (admin_count() === 0) {
    $key = setup_key();
    $error = null;
    if ($post) {
        $u = trim((string) ($_POST['username'] ?? ''));
        $pw = (string) ($_POST['password'] ?? '');
        if (too_many('setup', 10, 3600)) {
            $error = 'Çok fazla deneme. Bir saat sonra tekrar deneyin.';
        } elseif (!hash_equals($key, trim((string) ($_POST['key'] ?? '')))) {
            record_attempt('setup');
            $error = 'Kurulum anahtarı hatalı.';
        } elseif (!preg_match('/^[\w.@-]{3,50}$/u', $u)) {
            $error = 'Kullanıcı adı 3-50 karakter olmalı (harf, rakam, . _ - @).';
        } elseif ($msg = password_problem($pw)) {
            $error = $msg;
        } elseif ($pw !== ($_POST['password2'] ?? '')) {
            $error = 'Şifreler eşleşmiyor.';
        } else {
            create_admin($u, $pw);
            @unlink(setup_key_path());
            $id = (int) db()->lastInsertId();
            admin_login($id);
            flash('Yönetici hesabı oluşturuldu. Hoş geldiniz!');
            redirect('/yonetim/');
        }
    }
    admin_auth_page('İlk kurulum', function () use ($error) { ?>
        <p class="muted">Sunucudaki <code>data/kurulum-anahtari.txt</code> dosyasındaki anahtarı girip yönetici hesabınızı oluşturun. Dosya kurulumdan sonra silinir.</p>
        <?php if ($error): ?><p class="alert alert-err"><?= e($error) ?></p><?php endif; ?>
        <form method="post" class="form">
          <?= csrf_field() ?>
          <label>Kurulum anahtarı<input name="key" required autocomplete="off"></label>
          <label>Kullanıcı adı<input name="username" required value="<?= e($_POST['username'] ?? '') ?>" autocomplete="username"></label>
          <label>Şifre (en az 10 karakter)<input name="password" type="password" required autocomplete="new-password"></label>
          <label>Şifre tekrar<input name="password2" type="password" required autocomplete="new-password"></label>
          <button class="btn">Hesabı oluştur</button>
        </form>
    <?php });
    exit;
}

/* ---------- login ---------- */
$admin = current_admin();
if (!$admin) {
    $error = null;
    if ($post && $p === 'giris') {
        if (too_many('login', 8, 900)) {
            $error = 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.';
        } else {
            $st = db()->prepare('SELECT id, password_hash FROM admins WHERE username = ?');
            $st->execute([trim((string) ($_POST['username'] ?? ''))]);
            $row = $st->fetch();
            if ($row && password_verify((string) ($_POST['password'] ?? ''), $row['password_hash'])) {
                if (password_needs_rehash($row['password_hash'], PASSWORD_DEFAULT)) {
                    db()->prepare('UPDATE admins SET password_hash = ? WHERE id = ?')
                        ->execute([password_hash((string) $_POST['password'], PASSWORD_DEFAULT), $row['id']]);
                }
                admin_login((int) $row['id']);
                redirect('/yonetim/');
            }
            record_attempt('login');
            $error = 'Kullanıcı adı veya şifre hatalı.';
        }
    }
    admin_auth_page('Yönetim paneli', function () use ($error) { ?>
        <?php if ($error): ?><p class="alert alert-err"><?= e($error) ?></p><?php endif; ?>
        <form method="post" action="/yonetim/?p=giris" class="form">
          <?= csrf_field() ?>
          <label>Kullanıcı adı<input name="username" required autofocus autocomplete="username"></label>
          <label>Şifre<input name="password" type="password" required autocomplete="current-password"></label>
          <button class="btn">Giriş yap</button>
        </form>
    <?php });
    exit;
}

/* ---------- logged in ---------- */
$tables = admin_tables();

if ($p === 'cikis' && $post) {
    $_SESSION = [];
    session_regenerate_id(true);
    redirect('/yonetim/');
}

if ($p === 'ayarlar' && $post) {
    foreach (setting_groups() as $fields) {
        foreach ($fields as $key => [$label, $type]) {
            if ($type === 'image') {
                $err = null;
                $new = store_upload($_FILES['img_' . $key] ?? [], $err);
                if ($err) {
                    flash($label . ': ' . $err, 'err');
                    redirect('/yonetim/?p=ayarlar');
                }
                if ($new || !empty($_POST['sil'][$key])) {
                    delete_upload(setting($key));
                    save_setting($key, $new ?? '');
                }
                continue;
            }
            if (isset($_POST['s'][$key]) && is_string($_POST['s'][$key])) {
                save_setting($key, trim(str_replace("\r\n", "\n", $_POST['s'][$key])));
            }
        }
    }
    flash('Ayarlar kaydedildi.');
    redirect('/yonetim/?p=ayarlar');
}

if ($p === 'sifre' && $post) {
    $st = db()->prepare('SELECT password_hash FROM admins WHERE id = ?');
    $st->execute([$admin['id']]);
    $new = (string) ($_POST['new'] ?? '');
    if (!password_verify((string) ($_POST['current'] ?? ''), (string) $st->fetchColumn())) {
        flash('Mevcut şifre hatalı.', 'err');
    } elseif ($msg = password_problem($new)) {
        flash($msg, 'err');
    } elseif ($new !== ($_POST['new2'] ?? '')) {
        flash('Yeni şifreler eşleşmiyor.', 'err');
    } else {
        db()->prepare('UPDATE admins SET password_hash = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $admin['id']]);
        session_regenerate_id(true);
        flash('Şifreniz değiştirildi.');
    }
    redirect('/yonetim/?p=sifre');
}

if ($p === 'mesajlar' && $post) {
    $id = (int) ($_POST['id'] ?? 0);
    if (($_POST['do'] ?? '') === 'sil') {
        db()->prepare('DELETE FROM messages WHERE id = ?')->execute([$id]);
        flash('Mesaj silindi.');
    } else {
        db()->prepare('UPDATE messages SET is_read = 1 - is_read WHERE id = ?')->execute([$id]);
    }
    redirect('/yonetim/?p=mesajlar');
}

if (isset($tables[$p]) && $post) {
    $def = $tables[$p];
    $t = $def['table'];
    $id = (int) ($_POST['id'] ?? 0);
    $existing = null;
    if ($id) {
        $st = db()->prepare("SELECT * FROM {$t} WHERE id = ?");
        $st->execute([$id]);
        $existing = $st->fetch() ?: null;
    }
    if (($_POST['do'] ?? '') === 'sil' && $existing) {
        db()->prepare("DELETE FROM {$t} WHERE id = ?")->execute([$id]);
        if (isset($existing['image'])) {
            delete_upload($existing['image']);
        }
        flash(ucfirst($def['one']) . ' silindi.');
        redirect('/yonetim/?p=' . $p);
    }
    $vals = [];
    foreach ($def['fields'] as $col => [$label, $type, $req]) {
        if ($type === 'check') {
            $vals[$col] = empty($_POST[$col]) ? 0 : 1;
        } elseif ($type === 'number') {
            $vals[$col] = (int) ($_POST[$col] ?? 0);
        } elseif ($type === 'image') {
            $err = null;
            $new = store_upload($_FILES[$col] ?? [], $err);
            if ($err) {
                flash($err, 'err');
                redirect('/yonetim/?p=' . $p . '&id=' . ($id ?: 'yeni'));
            }
            $vals[$col] = $new ?? ($existing[$col] ?? '');
            if ($new && $existing && $existing[$col] !== '') {
                delete_upload($existing[$col]);
            }
            if (!$new && !empty($_POST[$col . '_sil']) && $existing) {
                delete_upload($existing[$col]);
                $vals[$col] = '';
            }
        } else {
            $v = trim(str_replace("\r\n", "\n", (string) ($_POST[$col] ?? '')));
            if ($type === 'url' && $v !== '' && !preg_match('#^https?://#i', $v)) {
                $v = 'https://' . $v;
            }
            if ($type === 'icon' && !isset(icon_names()[$v])) {
                $v = 'web';
            }
            if ($req && $v === '') {
                flash($label . ' boş bırakılamaz.', 'err');
                redirect('/yonetim/?p=' . $p . '&id=' . ($id ?: 'yeni'));
            }
            $vals[$col] = $v;
        }
    }
    $cols = array_keys($vals);
    if ($existing) {
        $set = implode(', ', array_map(fn ($c) => "{$c} = ?", $cols));
        db()->prepare("UPDATE {$t} SET {$set} WHERE id = ?")->execute([...array_values($vals), $id]);
    } else {
        $ph = implode(', ', array_fill(0, count($cols), '?'));
        db()->prepare("INSERT INTO {$t} (" . implode(', ', $cols) . ") VALUES ({$ph})")->execute(array_values($vals));
    }
    flash('Kaydedildi.');
    redirect('/yonetim/?p=' . $p);
}

/* ---------- views ---------- */
$unread = (int) db()->query('SELECT COUNT(*) FROM messages WHERE is_read = 0')->fetchColumn();
admin_shell($p, $unread, function () use ($p, $tables, $unread) {
    if ($p === 'ayarlar') {
        $s = settings(); ?>
        <h1>Site ayarları</h1>
        <form method="post" class="form wide" enctype="multipart/form-data">
          <?= csrf_field() ?>
          <?php foreach (setting_groups() as $group => $fields): ?>
            <fieldset><legend><?= e($group) ?></legend>
            <?php foreach ($fields as $key => [$label, $type]): ?>
              <label><?= e($label) ?>
                <?php if ($type === 'image'): ?><input type="file" name="img_<?= e($key) ?>" accept="image/png,image/webp,image/jpeg">
                  <?php if (!empty($s[$key])): ?><span class="thumb"><img src="/uploads/<?= e($s[$key]) ?>" alt="" style="background:#555;max-height:60px;width:auto"><label class="check"><input type="checkbox" name="sil[<?= e($key) ?>]" value="1"> Kaldır, varsayılana dön</label></span><?php endif; ?>
                <?php elseif ($type === 'textarea'): ?><textarea name="s[<?= e($key) ?>]" rows="3"><?= e($s[$key] ?? '') ?></textarea>
                <?php else: ?><input name="s[<?= e($key) ?>]" value="<?= e($s[$key] ?? '') ?>"><?php endif; ?>
              </label>
            <?php endforeach; ?>
            </fieldset>
          <?php endforeach; ?>
          <button class="btn">Kaydet</button>
        </form>
    <?php } elseif ($p === 'sifre') { ?>
        <h1>Şifre değiştir</h1>
        <form method="post" class="form">
          <?= csrf_field() ?>
          <label>Mevcut şifre<input name="current" type="password" required autocomplete="current-password"></label>
          <label>Yeni şifre (en az 10 karakter)<input name="new" type="password" required autocomplete="new-password"></label>
          <label>Yeni şifre tekrar<input name="new2" type="password" required autocomplete="new-password"></label>
          <button class="btn">Değiştir</button>
        </form>
    <?php } elseif ($p === 'mesajlar') {
        $msgs = db()->query('SELECT * FROM messages ORDER BY id DESC LIMIT 500')->fetchAll(); ?>
        <h1>Gelen mesajlar</h1>
        <?php if (!$msgs): ?><p class="muted">Henüz mesaj yok. Sitedeki iletişim formundan gelenler burada görünür.</p><?php endif; ?>
        <div class="msgs">
        <?php foreach ($msgs as $m): $wa = preg_replace('/\D/', '', $m['phone']); if (str_starts_with($wa, '0')) { $wa = '9' . $wa; } elseif (strlen($wa) === 10) { $wa = '90' . $wa; } ?>
          <article class="msg<?= $m['is_read'] ? '' : ' unread' ?>">
            <header><strong><?= e($m['name']) ?></strong><?php if ($m['business']): ?> · <?= e($m['business']) ?><?php endif; ?><span class="muted"><?= e($m['created_at']) ?></span></header>
            <?php if ($m['message']): ?><p><?= nl2br(e($m['message'])) ?></p><?php endif; ?>
            <div class="row">
              <a href="tel:<?= e($m['phone']) ?>"><?= e($m['phone']) ?></a>
              <a href="https://wa.me/<?= e($wa) ?>" target="_blank" rel="noopener">WhatsApp'tan yaz</a>
              <form method="post"><?= csrf_field() ?><input type="hidden" name="id" value="<?= (int) $m['id'] ?>"><button class="link"><?= $m['is_read'] ? 'Okunmadı yap' : 'Okundu yap' ?></button></form>
              <form method="post" onsubmit="return confirm('Mesaj silinsin mi?')"><?= csrf_field() ?><input type="hidden" name="id" value="<?= (int) $m['id'] ?>"><input type="hidden" name="do" value="sil"><button class="link danger">Sil</button></form>
            </div>
          </article>
        <?php endforeach; ?>
        </div>
    <?php } elseif (isset($tables[$p])) {
        $def = $tables[$p];
        $editId = $_GET['id'] ?? null;
        if ($editId !== null) {
            $row = null;
            if ($editId !== 'yeni') {
                $st = db()->prepare("SELECT * FROM {$def['table']} WHERE id = ?");
                $st->execute([(int) $editId]);
                $row = $st->fetch() ?: null;
            }
            $row ??= ['id' => 0, 'active' => 1, 'sort' => count(rows($def['table'], false))]; ?>
            <p><a href="/yonetim/?p=<?= e($p) ?>">← <?= e($def['title']) ?></a></p>
            <h1><?= $row['id'] ? 'Düzenle' : 'Yeni ' . e($def['one']) ?></h1>
            <form method="post" class="form" enctype="multipart/form-data">
              <?= csrf_field() ?><input type="hidden" name="id" value="<?= (int) $row['id'] ?>">
              <?php foreach ($def['fields'] as $col => [$label, $type, $req]): $v = (string) ($row[$col] ?? ''); ?>
                <?php if ($type === 'check'): ?>
                  <label class="check"><input type="checkbox" name="<?= e($col) ?>" value="1" <?= $v ? 'checked' : '' ?>> <?= e($label) ?></label>
                <?php elseif ($type === 'textarea'): ?>
                  <label><?= e($label) ?><textarea name="<?= e($col) ?>" rows="5" <?= $req ? 'required' : '' ?>><?= e($v) ?></textarea></label>
                <?php elseif ($type === 'icon'): ?>
                  <label><?= e($label) ?><select name="<?= e($col) ?>"><?php foreach (icon_names() as $k => $n): ?><option value="<?= e($k) ?>" <?= $v === $k ? 'selected' : '' ?>><?= e($n) ?></option><?php endforeach; ?></select></label>
                <?php elseif ($type === 'image'): ?>
                  <label><?= e($label) ?><input type="file" name="<?= e($col) ?>" accept="image/jpeg,image/png,image/webp"></label>
                  <?php if ($v): ?><div class="thumb"><img src="/uploads/<?= e($v) ?>" alt=""><label class="check"><input type="checkbox" name="<?= e($col) ?>_sil" value="1"> Görseli kaldır</label></div><?php endif; ?>
                <?php else: ?>
                  <label><?= e($label) ?><input name="<?= e($col) ?>" type="<?= $type === 'number' ? 'number' : ($type === 'url' ? 'url' : 'text') ?>" value="<?= e($v) ?>" <?= $req ? 'required' : '' ?>></label>
                <?php endif; ?>
              <?php endforeach; ?>
              <div class="row"><button class="btn">Kaydet</button></div>
            </form>
            <?php if ($row['id']): ?>
              <form method="post" onsubmit="return confirm('Silinsin mi?')" class="del"><?= csrf_field() ?><input type="hidden" name="id" value="<?= (int) $row['id'] ?>"><input type="hidden" name="do" value="sil"><button class="link danger">Bu <?= e($def['one']) ?> kaydını sil</button></form>
            <?php endif;
        } else {
            $items = rows($def['table'], false); ?>
            <div class="head"><h1><?= e($def['title']) ?></h1><a class="btn btn-sm" href="/yonetim/?p=<?= e($p) ?>&id=yeni">+ Yeni <?= e($def['one']) ?></a></div>
            <?php if (!$items): ?><p class="muted">Henüz kayıt yok.</p><?php endif; ?>
            <table class="tbl"><tbody>
            <?php foreach ($items as $it): ?>
              <tr><td class="num"><?= (int) $it['sort'] ?></td><td><a href="/yonetim/?p=<?= e($p) ?>&id=<?= (int) $it['id'] ?>"><?= e($it[$def['list']]) ?></a></td><td class="muted"><?= $it['active'] ? 'Yayında' : 'Gizli' ?></td></tr>
            <?php endforeach; ?>
            </tbody></table>
        <?php }
    } else {
        $counts = [];
        foreach ($tables as $k => $d) {
            $counts[$k] = count(rows($d['table'], false));
        } ?>
        <h1>Hoş geldiniz</h1>
        <div class="tiles">
          <?php foreach ($tables as $k => $d): ?><a class="tile" href="/yonetim/?p=<?= e($k) ?>"><strong><?= $counts[$k] ?></strong><span><?= e(mb_strtolower($d['title'])) ?></span></a><?php endforeach; ?>
        </div>
        <p class="muted">Gri kutular ve “ad soyad”, “Proje adı” gibi yazılar yer tutucudur; ilgili bölümden kendi içeriğinizle değiştirin. Metinleri ve iletişim bilgilerini <a href="/yonetim/?p=ayarlar">Site ayarları</a>'ndan değiştirebilirsiniz. Değişiklikler kaydettiğiniz anda sitede görünür.</p>
    <?php }
});

/* ---------- layout helpers ---------- */
function admin_auth_page(string $title, callable $body): void
{ ?>
<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title><?= e($title) ?> · <?= e(setting('site_title')) ?></title><link rel="icon" href="/assets/img/favicon.ico"><link rel="stylesheet" href="/assets/css/admin-base.css?v=2"><link rel="stylesheet" href="/assets/css/admin.css?v=1"></head>
<body class="admin auth"><main class="auth-box"><a class="logo" href="/"><span class="logo-mark">C</span><span><?= e(setting('site_title')) ?></span></a><h1><?= e($title) ?></h1><?php $body(); ?></main></body></html>
<?php }

function admin_shell(string $p, int $unread, callable $body): void
{
    $flash = flash();
    $nav = ['panel' => 'Panel', 'ayarlar' => 'Site ayarları', 'hizmetler' => 'Hizmetler', 'ekip' => 'Ekip', 'isler' => 'İşler', 'referanslar' => 'Referanslar', 'blog' => 'Blog', 'sifre' => 'Şifre'];
    if ($unread > 0 || (int) db()->query('SELECT COUNT(*) FROM messages')->fetchColumn() > 0) {
        $nav = ['panel' => 'Panel', 'mesajlar' => 'Mesajlar'] + $nav;
    } ?>
<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Yönetim · <?= e(setting('site_title')) ?></title><link rel="icon" href="/assets/img/favicon.ico"><link rel="stylesheet" href="/assets/css/admin-base.css?v=2"><link rel="stylesheet" href="/assets/css/admin.css?v=1"></head>
<body class="admin">
<aside class="side">
  <a class="logo" href="/yonetim/"><span class="logo-mark">C</span><span>Yönetim</span></a>
  <nav>
    <?php foreach ($nav as $k => $label): ?>
      <a href="/yonetim/<?= $k === 'panel' ? '' : '?p=' . $k ?>" class="<?= $p === $k ? 'on' : '' ?>"><?= e($label) ?><?php if ($k === 'mesajlar' && $unread): ?> <span class="pill"><?= $unread ?></span><?php endif; ?></a>
    <?php endforeach; ?>
  </nav>
  <div class="side-foot">
    <a href="/" target="_blank">Siteyi gör ↗</a>
    <form method="post" action="/yonetim/?p=cikis"><?= csrf_field() ?><button class="link">Çıkış</button></form>
  </div>
</aside>
<main class="main">
  <?php if ($flash): ?><p class="alert alert-<?= e($flash['type']) ?>"><?= e($flash['msg']) ?></p><?php endif; ?>
  <?php $body(); ?>
</main>
</body></html>
<?php }
