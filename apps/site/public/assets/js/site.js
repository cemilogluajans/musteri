(() => {
  const nav = document.querySelector('.nav');
  const toggle = document.querySelector('.nav-toggle');
  const menu = document.getElementById('menu');
  const onScroll = () => nav && nav.classList.toggle('scrolled', window.scrollY > 10);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    menu.addEventListener('click', (e) => {
      if (e.target.closest('a')) { menu.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
    });
  }
  // service bars: one open at a time
  document.querySelectorAll('.bar').forEach((bar) => {
    bar.addEventListener('click', () => {
      const open = bar.getAttribute('aria-expanded') === 'true';
      document.querySelectorAll('.bar').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      bar.setAttribute('aria-expanded', String(!open));
    });
  });
  // works filter
  document.querySelectorAll('.tag').forEach((tag) => {
    tag.addEventListener('click', () => {
      document.querySelectorAll('.tag').forEach((t) => t.classList.toggle('on', t === tag));
      const f = tag.dataset.filter;
      document.querySelectorAll('.works-2 .work').forEach((w) => w.classList.toggle('hide', f !== '*' && w.dataset.cat !== f));
    });
  });
  // lightbox
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-lightbox]');
    if (!a) return;
    e.preventDefault();
    const lb = document.createElement('div');
    lb.className = 'lb';
    const img = document.createElement('img');
    img.src = a.getAttribute('href');
    img.alt = '';
    lb.appendChild(img);
    lb.addEventListener('click', () => lb.remove());
    document.addEventListener('keydown', function esc(ev) { if (ev.key === 'Escape') { lb.remove(); document.removeEventListener('keydown', esc); } });
    document.body.appendChild(lb);
  });
  // references slider
  document.querySelectorAll('[data-slider]').forEach((s) => {
    const track = s.querySelector('.ref-track');
    const step = () => track.clientWidth / 3 + 10;
    s.querySelector('.prev').addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    s.querySelector('.next').addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
  });
  if ('IntersectionObserver' in window) {
    const els = document.querySelectorAll('.about-text, .member, .bars, .work, .big-title, .contact-grid > *');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -40px 0px' });
    els.forEach((el) => { el.classList.add('reveal'); io.observe(el); });
  }
})();
