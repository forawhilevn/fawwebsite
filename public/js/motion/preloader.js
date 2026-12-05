window.FAWMotion = window.FAWMotion || {};

// The logo splash must never keep the site from being used: it ignores taps/clicks from the first
// frame, is skipped when the video intro covers the page anyway, and is short.
window.FAWMotion.initPreloader = function initPreloader(reduced) {
  const el = document.getElementById('preloader');
  if (!el) return;
  el.style.pointerEvents = 'none';

  let alreadyShown = false;
  try { alreadyShown = !!sessionStorage.getItem('faw_preloader_shown'); } catch (e) {}
  const introEl = document.getElementById('videoIntro');
  const introWillPlay = introEl && introEl.style.display !== 'none';

  if (alreadyShown || introWillPlay) {
    el.style.display = 'none';
    return;
  }
  try { sessionStorage.setItem('faw_preloader_shown', '1'); } catch (e) {}

  if (reduced || !window.gsap) {
    el.style.transition = 'opacity 150ms ease';
    el.style.opacity = '0';
    setTimeout(() => { el.style.display = 'none'; }, 170);
    return;
  }

  const mark = el.querySelector('.preloader__mark');
  const tl = gsap.timeline({
    defaults: { ease: 'power3.out' },
    onComplete: () => { el.style.display = 'none'; }
  });
  gsap.set(mark, { scale: 0.85, opacity: 0 });
  tl.to(mark, { scale: 1, opacity: 1, duration: 0.25 })
    .to(el, { yPercent: -100, duration: 0.45, ease: 'expo.inOut' }, '+=0.05');
};
