// Demo internet sitesini tek dosyalık, bağımsız HTML olarak üretir (ZIP indirmeye ve hızlı yüklemeye uygun).
import { ICONS, Layout, Palette, SectorGroup } from './themes';

export interface DemoInput {
  businessName: string;
  sectorName: string;
  group: SectorGroup;
  district: string | null;
  address: string | null;
  phone: string | null; // E.164
  openingHours: string[] | null;
  palette: Palette;
  layout: Layout;
  copy: {
    heroTitle: string;
    heroSubtitle: string;
    about: string;
    services: { title: string; description: string }[];
    ctaText: string;
  };
  agency: { name: string; phone: string | null; email: string | null; website: string | null };
  trackingUrl: string | null;
}

export const DISCLAIMER =
  'Bu internet sitesi işletmenize özel hazırlanmış bir önizleme ve örnek tasarım çalışmasıdır. İşletmenizin resmî internet sitesi değildir. Nihai tasarım, içerikler ve fonksiyonlar işletme yetkilisinin talepleri doğrultusunda geliştirilecektir.';

export function esc(s: string | null | undefined): string {
  return (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function icon(group: SectorGroup, size = 28): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[group]}</svg>`;
}

function displayPhone(e164: string | null): string {
  if (!e164) return '';
  const d = e164.replace('+90', '0');
  return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9)}`;
}

export function renderDemo(d: DemoInput): string {
  const p = d.palette;
  const loc = [d.district, 'İstanbul'].filter(Boolean).join(', ');
  const mapQuery = encodeURIComponent([d.businessName, d.address ?? loc].join(' '));
  const heroClass = d.layout === 'split' ? 'hero split' : d.layout === 'bold' ? 'hero bold' : 'hero';
  const services = d.copy.services.map((s) => `
        <article class="service">${icon(d.group)}<h3>${esc(s.title)}</h3><p>${esc(s.description)}</p></article>`).join('');
  const hours = d.openingHours?.length
    ? `<ul class="hours">${d.openingHours.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>`
    : '<p class="muted">Çalışma saatleri işletme ile birlikte eklenecektir.</p>';
  const gallery = [1, 2, 3, 4, 5, 6].map((i) => `<div class="tile t${i % 3}">${icon(d.group, 40)}<span>Temsili görsel</span></div>`).join('');
  const agencyContact = [d.agency.phone, d.agency.email, d.agency.website].filter(Boolean).map((x) => esc(x)).join(' · ');

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(d.businessName)} | ${esc(d.sectorName)} ${esc(d.district ?? '')}</title>
<meta name="description" content="${esc(d.copy.heroSubtitle)}">
<style>
:root{--p:${p.primary};--a:${p.accent};--d:${p.dark};--l:${p.light}}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--d);background:var(--l);line-height:1.6}
a{color:inherit}
.wrap{max-width:1100px;margin:0 auto;padding:0 20px}
.demo-bar{background:#111;color:#fff;font-size:13px;padding:10px 0}
.demo-bar p{margin-bottom:4px}
.demo-bar small{opacity:.8}
header.top{background:#fff;border-bottom:1px solid #0001;position:sticky;top:0;z-index:5}
header.top .wrap{display:flex;align-items:center;justify-content:space-between;height:64px}
.brand{display:flex;gap:10px;align-items:center;font-weight:700;font-size:18px;color:var(--p)}
nav a{margin-left:18px;text-decoration:none;font-size:15px}
.hero{padding:80px 0;background:linear-gradient(135deg,var(--p),var(--d));color:#fff}
.hero h1{font-size:clamp(28px,5vw,48px);line-height:1.15;margin-bottom:16px}
.hero p{font-size:18px;opacity:.9;max-width:620px;margin-bottom:28px}
.hero.split .wrap{display:grid;grid-template-columns:1.2fr .8fr;gap:40px;align-items:center}
.hero.split .art{display:flex;justify-content:center;color:var(--a)}
.hero.bold{background:var(--d)}
.hero.bold h1{color:var(--a)}
.btns{display:flex;flex-wrap:wrap;gap:12px}
.btn{display:inline-flex;align-items:center;gap:8px;padding:12px 20px;border-radius:999px;font-weight:600;text-decoration:none;border:0;cursor:pointer;font-size:15px}
.btn.primary{background:var(--a);color:var(--d)}
.btn.ghost{background:#fff2;color:#fff;border:1px solid #fff6}
section{padding:64px 0}
h2{font-size:30px;margin-bottom:24px;color:var(--p)}
.services{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}
.service{background:#fff;border-radius:16px;padding:24px;box-shadow:0 1px 3px #0001;color:var(--p);transition:transform .2s}
.service:hover{transform:translateY(-4px)}
.service h3{color:var(--d);margin:12px 0 6px;font-size:18px}
.service p{color:#555;font-size:15px}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
.tile{aspect-ratio:4/3;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#fff;font-size:12px}
.tile.t0{background:var(--p)}.tile.t1{background:var(--d)}.tile.t2{background:var(--a);color:var(--d)}
.info{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.card{background:#fff;border-radius:16px;padding:24px;box-shadow:0 1px 3px #0001}
.hours{list-style:none}.hours li{padding:4px 0;border-bottom:1px dashed #0002}
.muted{color:#777}
iframe{width:100%;height:320px;border:0;border-radius:16px}
form{display:grid;gap:10px}
input,textarea{padding:12px;border:1px solid #0002;border-radius:10px;font:inherit}
.notice{display:none;margin-top:8px;font-size:14px;color:var(--p)}
footer{background:var(--d);color:#fff;padding:28px 0;font-size:14px}
.float{position:fixed;right:18px;bottom:18px;display:flex;flex-direction:column;gap:10px;z-index:9}
.float a{width:54px;height:54px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 4px 12px #0003}
.wa{background:#25d366}.tel{background:var(--p)}
.fade{animation:fade .8s ease both}@keyframes fade{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media (max-width:760px){.hero.split .wrap,.info{grid-template-columns:1fr}.hero.split .art{display:none}nav{display:none}section{padding:44px 0}}
@media (prefers-reduced-motion:reduce){.fade,.service{animation:none;transition:none}}
</style>
</head>
<body>
<div class="demo-bar" role="note"><div class="wrap"><p>${esc(DISCLAIMER)}</p><small>Hazırlayan: ${esc(d.agency.name)}${agencyContact ? ` · ${agencyContact}` : ''}</small></div></div>
<header class="top"><div class="wrap"><div class="brand">${icon(d.group, 26)}<span>${esc(d.businessName)}</span></div>
<nav><a href="#hakkimizda">Hakkımızda</a><a href="#hizmetler">Hizmetler</a><a href="#galeri">Galeri</a><a href="#iletisim">İletişim</a></nav></div></header>
<section class="${heroClass}"><div class="wrap"><div class="fade"><h1>${esc(d.copy.heroTitle)}</h1><p>${esc(d.copy.heroSubtitle)}</p>
<div class="btns"><a class="btn primary demo-action" href="#iletisim">${esc(d.copy.ctaText)}</a>${d.phone ? `<a class="btn ghost demo-action" href="#iletisim">Bizi arayın</a>` : ''}</div></div>
${d.layout === 'split' ? `<div class="art">${icon(d.group, 180)}</div>` : ''}</div></section>
<section id="hakkimizda"><div class="wrap"><h2>Hakkımızda</h2><p style="max-width:760px;font-size:17px">${esc(d.copy.about)}</p></div></section>
<section id="hizmetler" style="background:#fff8"><div class="wrap"><h2>Hizmetlerimiz</h2><div class="services">${services}
</div></div></section>
<section id="galeri"><div class="wrap"><h2>Galeri</h2><div class="gallery">${gallery}</div><p class="muted" style="margin-top:10px;font-size:13px">Görseller temsilidir; işletmenin kendi fotoğrafları ile değiştirilecektir.</p></div></section>
<section id="iletisim" style="background:#fff8"><div class="wrap"><h2>İletişim</h2><div class="info">
<div class="card"><h3>Adres</h3><p>${esc(d.address ?? loc)}</p>${d.phone ? `<h3 style="margin-top:12px">Telefon</h3><p>${esc(displayPhone(d.phone))}</p>` : ''}<h3 style="margin-top:12px">Çalışma saatleri</h3>${hours}</div>
<div class="card"><h3>Bize yazın</h3><form id="demo-form"><input placeholder="Adınız" aria-label="Adınız"><input placeholder="Telefonunuz" aria-label="Telefonunuz"><textarea rows="3" placeholder="Mesajınız" aria-label="Mesajınız"></textarea><button class="btn primary" type="submit">Gönder</button><p class="notice" id="notice">Bu bir önizlemedir; form demo modunda çalışır ve bilgi gönderilmez.</p></form></div>
</div><div style="margin-top:24px"><iframe loading="lazy" title="Harita" src="https://maps.google.com/maps?q=${mapQuery}&amp;output=embed"></iframe></div></div></section>
<footer><div class="wrap">© ${esc(d.businessName)} · Örnek tasarım: ${esc(d.agency.name)}</div></footer>
<div class="float">${d.phone ? `<a class="wa demo-action" href="#iletisim" aria-label="WhatsApp"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg></a><a class="tel demo-action" href="#iletisim" aria-label="Ara"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z"/></svg></a>` : ''}</div>
<script>
document.getElementById('demo-form').addEventListener('submit',function(e){e.preventDefault();document.getElementById('notice').style.display='block'});
document.querySelectorAll('.demo-action').forEach(function(a){a.addEventListener('click',function(){var n=document.getElementById('notice');if(n)n.style.display='block'})});
${d.trackingUrl ? `try{navigator.sendBeacon(${JSON.stringify(d.trackingUrl)})}catch(e){}` : ''}
</script>
</body>
</html>`;
}
