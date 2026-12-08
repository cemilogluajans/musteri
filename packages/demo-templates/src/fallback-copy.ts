// Yapay zekâ yapılandırılmamışsa kullanılan sektöre özel metinler. Doğrulanmamış iddia içermez.
import { SectorGroup, hash } from './themes';

const SERVICES: Record<SectorGroup, [string, string][]> = {
  beauty: [['Saç kesimi ve bakım', 'Yüz şeklinize ve tarzınıza uygun kesim ve bakım.'], ['Renklendirme', 'İstediğiniz tona uygun boya ve renk uygulamaları.'], ['Cilt bakımı', 'Cilt tipinize uygun bakım uygulamaları.'], ['Özel gün hazırlığı', 'Düğün, nişan ve özel günler için hazırlık.']],
  pet: [['Mama ve aksesuar', 'Evcil dostlarınız için mama, oyuncak ve aksesuar seçenekleri.'], ['Bakım ürünleri', 'Tüy, diş ve pati bakımı için ürünler.'], ['Danışmanlık', 'Evcil hayvanınıza uygun ürün seçiminde yardım.'], ['Sağlık hizmetleri', 'Muayene ve koruyucu bakım hizmetleri.']],
  auto: [['Bakım ve onarım', 'Aracınızın periyodik bakımı ve arıza onarımı.'], ['Detaylı kontrol', 'Aracınızın genel durumunun kontrolü.'], ['Parça değişimi', 'İhtiyaç duyulan parçaların değişimi.'], ['Randevulu hizmet', 'Size uygun saatte randevu ile hizmet.']],
  food: [['Menü', 'Günlük hazırlanan lezzetler.'], ['Paket servis', 'Siparişlerinizi adresinize ulaştırma.'], ['Özel günler', 'Kutlama ve organizasyonlarınız için seçenekler.'], ['Rezervasyon', 'Masanızı önceden ayırtın.']],
  home: [['Keşif ve bilgi', 'İhtiyacınızı yerinde görüp bilgi veriyoruz.'], ['Uygulama', 'İşin planlanması ve uygulanması.'], ['Bakım ve servis', 'Düzenli bakım ve arıza servisi.'], ['Randevulu çalışma', 'Size uygun gün ve saatte hizmet.']],
  professional: [['Danışmanlık', 'İhtiyacınızı dinleyip doğru çözümü planlıyoruz.'], ['Proje yönetimi', 'Sürecin baştan sona takibi.'], ['Hızlı iletişim', 'Sorularınıza hızlı dönüş.'], ['Kişiye özel çözüm', 'İhtiyacınıza göre şekillenen hizmet.']],
  hospitality: [['Konaklama', 'Konforlu odalar ve misafir odaklı hizmet.'], ['Rezervasyon', 'Kolay ve hızlı rezervasyon.'], ['Organizasyon', 'Özel günleriniz için planlama.'], ['Misafir hizmetleri', 'Konaklamanız boyunca destek.']],
  retail: [['Ürün çeşitleri', 'Farklı zevklere uygun ürün seçenekleri.'], ['Özel siparişler', 'İsteğinize göre hazırlanan siparişler.'], ['Teslimat', 'Siparişlerinizi adresinize ulaştırma.'], ['Hediye seçenekleri', 'Sevdikleriniz için hediye fikirleri.']],
  education: [['Kurslar', 'Seviyenize uygun eğitim programları.'], ['Birebir destek', 'Kişiye özel çalışma.'], ['Deneme ve takip', 'Gelişiminizin düzenli takibi.'], ['Esnek saatler', 'Programınıza uygun ders saatleri.']],
  sport: [['Grup dersleri', 'Farklı seviyelere uygun grup dersleri.'], ['Kişisel antrenman', 'Hedefinize göre birebir çalışma.'], ['Program planlama', 'Size özel antrenman programı.'], ['Esnek saatler', 'Gün içinde farklı ders saatleri.']],
  tech: [['Arıza tespiti', 'Cihazınızdaki sorunun tespiti.'], ['Onarım', 'Donanım ve yazılım onarımı.'], ['Parça değişimi', 'Ekran, batarya ve parça değişimi.'], ['Veri yedekleme', 'Verilerinizin korunmasına yardım.']],
  general: [['Hizmetlerimiz', 'İhtiyacınıza uygun çözümler.'], ['Hızlı iletişim', 'Sorularınıza hızlı dönüş.'], ['Randevu', 'Size uygun saatte hizmet.'], ['Danışmanlık', 'Doğru seçim için bilgi.']],
};

const HERO_SUBTITLES = [
  (sector: string, loc: string) => `${loc} bölgesinde ${sector.toLocaleLowerCase('tr')} hizmeti.`,
  (sector: string, loc: string) => `${loc} ve çevresinde güvenilir ${sector.toLocaleLowerCase('tr')} hizmeti için bize ulaşın.`,
  (_sector: string, loc: string) => `${loc} bölgesinde hizmetinizdeyiz. Bilgi ve randevu için iletişime geçin.`,
];

export function fallbackCopy(name: string, sectorName: string, group: SectorGroup, district: string | null, knownServices: string[] = []) {
  const loc = district ? `${district}, İstanbul` : 'İstanbul';
  const services = knownServices.length
    ? knownServices.slice(0, 6).map((s) => ({ title: s, description: 'Detaylı bilgi için bizimle iletişime geçin.' }))
    : SERVICES[group].map(([title, description]) => ({ title, description }));
  return {
    heroTitle: name,
    heroSubtitle: HERO_SUBTITLES[hash(name) % HERO_SUBTITLES.length](sectorName, loc),
    about: `${name}, ${loc} bölgesinde hizmet veren bir işletmedir. Hizmetlerimiz hakkında bilgi almak ve randevu oluşturmak için bize ulaşabilirsiniz.`,
    services,
    ctaText: 'İletişime geçin',
  };
}
