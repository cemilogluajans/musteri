# Cemiloğlu Ajans web sitesi (cemilogluajans.com)

PHP 8.1+ ve SQLite ile çalışan tanıtım sitesi ve basit yönetim paneli. Veri tabanı sunucusu, Node.js veya derleme adımı gerekmez; Plesk dahil her standart PHP hostingte çalışır.

- Site: `/` (tek sayfa: hizmetler, fiyatlar, işler, SSS, iletişim formu), `/kvkk`
- Yönetim paneli: `/yonetim/` (metinler, iletişim bilgileri, hizmetler, fiyatlar, işler ve görselleri, SSS, gelen mesajlar, şifre)
- `/control` adresi müşteri kazanım sisteminin paneline ayrılmıştır (bkz. `infra/nginx/control.conf`). Site bu yolu kullanmaz.

## Klasörler

```
public/   belge kökü (document root) burası olmalı
app/      PHP kodu (web'den erişilemez)
data/     SQLite veri tabanı ve kurulum anahtarı (web'den erişilemez, yazılabilir olmalı)
bin/      komut satırı araçları
```

## Plesk'e kurulum

1. Plesk > Alan adları > cemilogluajans.com > **PHP ayarları**: PHP 8.1 veya üstü, `pdo_sqlite` açık.
2. Belge kökü `httpdocs` olarak kalabilir: kökteki `.htaccess` istekleri `public/` klasörüne yönlendirir. (İsterseniz Barındırma ayarları > Belge kökü: `httpdocs/public` yapabilirsiniz.)
3. Bu klasörün içeriğini (`apps/site/`) `httpdocs/` altına yükleyin (Git eklentisi, FTP veya Dosya Yöneticisi).
4. `data/` ve `public/uploads/` klasörlerine yazma izni verin (Plesk Dosya Yöneticisi > İzinler).
5. **SSL/TLS** > Let's Encrypt ile ücretsiz sertifika alın.
6. `https://cemilogluajans.com/yonetim/` adresini açın. İlk açılışta `data/kurulum-anahtari.txt` dosyası oluşur; Dosya Yöneticisi'nden içindeki anahtarı kopyalayıp yönetici hesabınızı oluşturun. Dosya kurulumdan sonra silinir.

SSH varsa yönetici şifresi şöyle de oluşturulur/sıfırlanır: `php bin/yonetici-sifre.php feraz`

## Nginx (Plesk dışı)

```nginx
root /var/www/cemilogluajans/public;
index index.php;
location = /kvkk { rewrite ^ /kvkk.php last; }
location ~ ^/(app|data|bin)/ { deny all; }
location ^~ /uploads/ { location ~ \.php$ { deny all; } }
location ~ \.php$ { include fastcgi_params; fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name; fastcgi_pass unix:/run/php/php8.3-fpm.sock; }
# müşteri kazanım paneli: infra/nginx/control.conf
```

## Yerel geliştirme

```sh
php -S localhost:8080 -t public bin/dev-router.php
```

## Yedekleme

Tüm içerik `data/site.sqlite` ve `public/uploads/` içindedir; bu ikisini yedeklemek yeterli.
