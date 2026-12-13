// Page behaviour: nav state, mobile menu, scroll reveals and project filters.
(function () {
  const root = document.documentElement;
  root.classList.add('js');

  const nav = document.querySelector('.nav');
  const hero = document.getElementById('top');
  const toggle = document.querySelector('.nav__toggle');
  const links = Array.from(document.querySelectorAll('.nav__links a'));

  // Solid nav once the hero is scrolled past
  new IntersectionObserver(([entry]) => {
    nav.classList.toggle('is-solid', !entry.isIntersecting);
  }, { rootMargin: '-64px 0px 0px 0px' }).observe(hero);

  // Mobile menu
  const setOpen = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
  links.forEach((a) => a.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });

  // Highlight the section in view
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      links.forEach((a) => a.classList.toggle('is-active', a.hash === '#' + entry.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  links.forEach((a) => spy.observe(document.querySelector(a.hash)));
  spy.observe(hero); // clears the highlight back at the top

  // Reveal on scroll
  const reveal = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('[data-reveal], .meters').forEach((el) => reveal.observe(el));

  // Project filters
  const projects = Array.from(document.querySelectorAll('.project'));
  const filters = Array.from(document.querySelectorAll('.filter'));
  filters.forEach((button) => {
    const tag = button.dataset.filter;
    const count = tag === '*' ? projects.length : projects.filter((p) => p.dataset.tags.split(' ').includes(tag)).length;
    button.querySelector('.filter__count').textContent = count;
    button.addEventListener('click', () => {
      filters.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      projects.forEach((p, i) => {
        const show = tag === '*' || p.dataset.tags.split(' ').includes(tag);
        p.hidden = !show;
        p.classList.remove('is-entering');
        if (show) {
          void p.offsetWidth; // restart the animation
          p.style.animationDelay = Math.min(i, 12) * 25 + 'ms';
          p.classList.add('is-entering');
        }
      });
    });
  });
})();
