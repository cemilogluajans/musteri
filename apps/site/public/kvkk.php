<?php
declare(strict_types=1);
require __DIR__ . '/../app/bootstrap.php';
require APP_ROOT . '/app/views/layout.php';

page_head('KVKK Aydınlatma Metni', '', '/kvkk', 'inner');
$company = setting('company_name', 'Cemiloğlu Ajans');
?>
<section class="sec cream legal">
  <div class="wrap narrow prose">
    <h1>KVKK Aydınlatma Metni</h1>
    <p>Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında veri sorumlusu sıfatıyla <?= e($company) ?> tarafından hazırlanmıştır.</p>
    <h2>İşlenen veriler</h2>
    <p>Telefon, WhatsApp, e-posta veya sosyal medya üzerinden bizimle paylaştığınız ad, iletişim bilgisi ve mesaj içeriği işlenir.</p>
    <h2>İşleme amacı ve hukuki sebep</h2>
    <p>Verileriniz, talebinize dönüş yapmak ve size teklif sunmak amacıyla, açık rızanıza ve bir sözleşmenin kurulmasıyla doğrudan ilgili olmasına dayanılarak işlenir.</p>
    <h2>Aktarım</h2>
    <p>Verileriniz üçüncü kişilerle paylaşılmaz; yalnızca yasal zorunluluk hâlinde yetkili kurumlara aktarılabilir.</p>
    <h2>Saklama süresi</h2>
    <p>Verileriniz talebiniz sonuçlandıktan sonra en fazla 2 yıl saklanır ve ardından silinir.</p>
    <h2>Haklarınız</h2>
    <p>Kanunun 11. maddesi uyarınca verilerinize erişme, düzeltilmesini veya silinmesini isteme haklarına sahipsiniz. Başvurularınızı <?= e(setting('phone_display')) ?> numarası<?= setting('email') !== '' ? ' veya ' . e(setting('email')) . ' adresi' : '' ?> üzerinden iletebilirsiniz.</p>
  </div>
</section>
<?php
page_foot();
