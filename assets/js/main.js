// Resolve deduplicated image references
(function(){
  document.addEventListener('DOMContentLoaded', function(){
    document.querySelectorAll('[data-srcref]').forEach(function(img){
      var ref = document.getElementById(img.getAttribute('data-srcref'));
      if (ref) img.src = ref.src;
      img.removeAttribute('data-srcref');
    });
  });
})();

// ─────────────────────────────────────────

const canvas = document.getElementById('liquid-canvas');
if (canvas) {
const ctx = canvas.getContext('2d');

// Pre-baked grain texture — generated once and tiled, instead of
// regenerating full-resolution random noise every frame (this was
// the source of the desktop flicker: a brand-new random pixel buffer
// the size of the whole screen, redrawn constantly).
const grainTile = document.createElement('canvas');
grainTile.width = 128;
grainTile.height = 128;
(function bakeGrain() {
  const gctx = grainTile.getContext('2d');
  const imgData = gctx.createImageData(grainTile.width, grainTile.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    d[i] = d[i+1] = d[i+2] = 128 + n;
    d[i+3] = 10;
  }
  gctx.putImageData(imgData, 0, 0);
})();
let grainPattern = null;
// Vignette never changes frame-to-frame (only depends on canvas size), so it's
// baked once on resize instead of being rebuilt 60x/sec. Rebuilding gradients
// every frame on a full-viewport desktop canvas was competing with all the
// backdrop-filter glass layers for GPU time each frame — that contention was
// the actual source of the desktop flicker.
let vignettePattern = null;

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  grainPattern = ctx.createPattern(grainTile, 'repeat');

  vignettePattern = ctx.createRadialGradient(
    canvas.width * 0.5, canvas.height * 0.5, canvas.height * 0.1,
    canvas.width * 0.5, canvas.height * 0.5, canvas.width * 0.85
  );
  vignettePattern.addColorStop(0,   'rgba(5,5,5,0)');
  vignettePattern.addColorStop(0.6, 'rgba(5,5,5,0.15)');
  vignettePattern.addColorStop(1,   'rgba(5,5,5,0.55)');
}
resize();
window.addEventListener('resize', resize);
// Re-measure after fonts/images load
window.addEventListener('load', resize);

// ——— GLASS EFFECT BACKGROUND ———
// Iridescent layered glass sheets — inspired by glossy 3D glass form reference

const NUM_LAYERS = 18;
const layers = [];

function randomRange(a, b) { return a + Math.random() * (b - a); }

// Initialize layers — each is a sine-wave "fin" of glass
for (let i = 0; i < NUM_LAYERS; i++) {
  layers.push({
    phase:     randomRange(0, Math.PI * 2),
    speed:     randomRange(0.003, 0.009),
    amplitude: randomRange(60, 200),
    xOffset:   randomRange(-0.1, 1.1),   // fractional screen width
    width:     randomRange(0.3, 0.7),     // fractional screen width
    hueShift:  randomRange(0, 360),
    hueSpeed:  randomRange(0.08, 0.25),
    thickness: randomRange(1.5, 5),
    alpha:     randomRange(0.03, 0.12),
  });
}

function drawGlassEffect(t) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Transparent base — let body background-image (grass photo) show through
  // (previously filled opaque #050508 here, which hid the background)

  const W = canvas.width;
  const H = canvas.height;
  const cx = W * 0.5;
  const cy = H * 0.5;

  // ——— AMBIENT IRIDESCENT GLOW ———
  // Central glow that shifts hue slowly
  const glowHue = (t * 0.08) % 360;
  const glow = ctx.createRadialGradient(cx, cy * 0.6, 0, cx, cy * 0.6, W * 0.7);
  glow.addColorStop(0,   `hsla(${glowHue}, 60%, 65%, 0.12)`);
  glow.addColorStop(0.4, `hsla(${(glowHue + 60) % 360}, 55%, 55%, 0.06)`);
  glow.addColorStop(1,   'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // (Wavy glass fin lines removed — no longer drawn)

  // ——— SPECULAR HIGHLIGHT SWEEPS ———
  // Simulate moving light reflections across the glass surface
  for (let s = 0; s < 4; s++) {
    const sweepX = cx + Math.sin(t * 0.007 + s * 1.8) * W * 0.4;
    const sweepY = cy + Math.cos(t * 0.005 + s * 2.3) * H * 0.25;
    const specHue = (t * 0.1 + s * 90) % 360;
    const spec = ctx.createRadialGradient(sweepX, sweepY, 0, sweepX, sweepY, W * 0.18);
    spec.addColorStop(0,   `hsla(${specHue}, 70%, 85%, 0.07)`);
    spec.addColorStop(0.5, `hsla(${specHue}, 60%, 70%, 0.02)`);
    spec.addColorStop(1,   'rgba(0,0,0,0)');
    ctx.fillStyle = spec;
    ctx.fillRect(0, 0, W, H);
  }

  // ——— GREEN ACCENT BLOOM ———
  // Keep the brand green alive — a faint bloom from a corner
  const bloomX = W * 0.72 + Math.sin(t * 0.006) * W * 0.05;
  const bloomY = H * 0.18 + Math.cos(t * 0.004) * H * 0.04;
  const bloom = ctx.createRadialGradient(bloomX, bloomY, 0, bloomX, bloomY, W * 0.35);
  bloom.addColorStop(0,   'rgba(107, 191, 62,0.08)');
  bloom.addColorStop(0.5, 'rgba(107, 191, 62,0.02)');
  bloom.addColorStop(1,   'rgba(0,0,0,0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, W, H);

  // ——— GRAIN ———
  if (grainPattern) {
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, W, H);
  }

  // (Vignette removed — no longer drawn)
}

let frame = 0;
let lastDraw = 0;
const FRAME_INTERVAL = 1000 / 30; // cap at 30fps — smooth enough for a slow drift,
                                   // and halves the GPU/compositor load that was
                                   // fighting the backdrop-filter glass panels for
                                   // paint time on desktop (the cause of the flicker)
let rafId = null;

function animate(now) {
  rafId = requestAnimationFrame(animate);
  if (now - lastDraw < FRAME_INTERVAL) return;
  lastDraw = now;
  frame++;
  drawGlassEffect(frame);
}
rafId = requestAnimationFrame(animate);

// Pause entirely when the tab isn't visible — avoids a burst of queued
// repaints (which reads as a flicker) when switching back to the tab.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  } else if (!rafId) {
    rafId = requestAnimationFrame(animate);
  }
});
} // end if (canvas)

const glow = document.getElementById('cursorGlow');
document.addEventListener('mousemove', e => {
  if (!glow) return;
  glow.style.left = e.clientX + 'px';
  glow.style.top = e.clientY + 'px';
  glow.style.opacity = '1';
});

const reveals = document.querySelectorAll('.reveal');
const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) entry.target.classList.add('visible');
  });
}, { threshold: 0.1 });
reveals.forEach(el => observer.observe(el));

// ——— HAMBURGER MENU TOGGLE ———
function handleCollabClick(e) {
  e.preventDefault();
  toggleMenu();

  // Rename the subtitle
  const sub = document.getElementById('collabSub');
  if (sub) sub.textContent = 'All the Film Studios that associated with this studio (lol)';

  // Show toast
  const toast = document.getElementById('collabToast');
  if (!toast) return;
  if (typeof applyLazy === 'function') applyLazy('collabToast');
  toast.style.display = 'block';
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      toast.style.opacity = '1';
      toast.style.transform = 'translateX(-50%) translateY(0)';
    });
  });

  // Hide after 3 seconds
  clearTimeout(window._collabToastTimer);
  window._collabToastTimer = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(20px)';
    setTimeout(() => { toast.style.display = 'none'; }, 300);
  }, 3000);
}

// ——— LIQUID GLASS ANIMATION (rAF — reliable in Chromium backdrop-filter) ———
(function () {
  // Each entry: { turbId, rimBlurId, baseFreqX, baseFreqY, freqAmp, freqSpeed, blurBase, blurAmp, blurSpeed, phase }
  const filters = [
    { turbId: 'nav-turb',      rimId: 'nav-rim-blur',      bfx: 0.010, bfy: 0.015, fa: 0.004, fs: 0.00040, bb: 1.2, ba: 0.6, bs: 0.00080, ph: 0.0   },
    { turbId: 'burger-turb',   rimId: 'burger-rim-blur',   bfx: 0.016, bfy: 0.022, fa: 0.005, fs: 0.00055, bb: 1.5, ba: 0.8, bs: 0.00110, ph: 1.2   },
    { turbId: 'dropdown-turb', rimId: 'dropdown-rim-blur', bfx: 0.009, bfy: 0.013, fa: 0.003, fs: 0.00030, bb: 1.0, ba: 0.4, bs: 0.00060, ph: 2.4   },
    { turbId: 'adpill-turb',   rimId: 'adpill-rim-blur',   bfx: 0.013, bfy: 0.020, fa: 0.004, fs: 0.00045, bb: 1.5, ba: 0.7, bs: 0.00090, ph: 0.8   },
  ];

  let t = 0;
  let _frame = 0;

  function tick() {
    _frame++;
    if (_frame % 2 !== 0) { requestAnimationFrame(tick); return; }  // ~30fps
    t += 1;
    filters.forEach(function (f) {
      const turb = document.getElementById(f.turbId);
      const rim  = document.getElementById(f.rimId);
      if (!turb) return;

      // Oscillate baseFrequency
      const wave = Math.sin(t * f.fs + f.ph);
      const fx = (f.bfx + wave * f.fa).toFixed(5);
      const fy = (f.bfy + wave * f.fa * 0.7).toFixed(5);
      turb.setAttribute('baseFrequency', fx + ' ' + fy);

      // Oscillate specular rim blur
      if (rim) {
        const blurVal = (f.bb + Math.sin(t * f.bs * 2 + f.ph) * f.ba).toFixed(2);
        rim.setAttribute('stdDeviation', blurVal);
      }
    });

    requestAnimationFrame(tick);
  }

  // Start after page load so DOM is ready
  let _rafId = null;
  function startAnim() { if (!_rafId) _rafId = requestAnimationFrame(tick); }
  function stopAnim()  { if (_rafId) { cancelAnimationFrame(_rafId); _rafId = null; } }
  function tick2() { _rafId = null; tick(); if (!document.hidden) _rafId = requestAnimationFrame(tick); }
  // replace inner tick call
  function tick() {
    _frame++; if (_frame % 2 !== 0) { if (!document.hidden) _rafId = requestAnimationFrame(tick); return; }
    t += 1;
    filters.forEach(function (f) {
      const turb = document.getElementById(f.turbId);
      const rim  = document.getElementById(f.rimId);
      if (!turb) return;
      const wave = Math.sin(t * f.fs + f.ph);
      const fx = (f.bfx + wave * f.fa).toFixed(5);
      const fy = (f.bfy + wave * f.fa * 0.7).toFixed(5);
      turb.setAttribute('baseFrequency', fx + ' ' + fy);
      if (rim) rim.setAttribute('stdDeviation', (f.bb + Math.sin(t * f.bs * 2 + f.ph) * f.ba).toFixed(2));
    });
    if (!document.hidden) _rafId = requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', function() {
    document.hidden ? stopAnim() : startAnim();
  });
  if (document.readyState === 'complete') { startAnim(); }
  else { window.addEventListener('load', startAnim); }
})();

// ——— CREDITS EASTER EGG ———
let _logoClicks = 0;
let _logoTimer;

function handleLogoClick(e) {
  _logoClicks++;
  clearTimeout(_logoTimer);
  _logoTimer = setTimeout(() => { _logoClicks = 0; }, 2000);

  if (_logoClicks >= 7) {
    _logoClicks = 0;
    openCredits();
  }
}

function openCredits() {
  const overlay = document.getElementById('creditsOverlay');
  overlay.style.display = 'flex';

  // Reset scroll animation
  const inner = document.getElementById('creditsInner');
  const scrollEl = document.getElementById('creditsScroll');
  inner.style.animation = 'none';
  void inner.offsetHeight;
  inner.style.animation = 'creditsScroll 65s linear 5s infinite';

  // ── Touch / drag to scroll manually, then resume after 5s ──
  let touchStartY = 0;
  let scrollTop = 0;
  let resumeTimer = null;
  let isDragging = false;

  function pauseAuto() {
    inner.style.animationPlayState = 'paused';
    clearTimeout(resumeTimer);
  }

  function scheduleResume() {
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => {
      // Snap scrollTop back and restart animation
      scrollEl.scrollTop = 0;
      inner.style.animationPlayState = 'running';
      scrollEl.classList.remove('user-scrolling');
    }, 5000);
  }

  scrollEl.addEventListener('touchstart', function(e) {
    pauseAuto();
    isDragging = true;
    touchStartY = e.touches[0].clientY;
    scrollTop = scrollEl.scrollTop;
    scrollEl.classList.add('user-scrolling');
  }, { passive: true });

  scrollEl.addEventListener('touchmove', function(e) {
    if (!isDragging) return;
    const dy = touchStartY - e.touches[0].clientY;
    scrollEl.scrollTop = scrollTop + dy;
  }, { passive: true });

  scrollEl.addEventListener('touchend', function() {
    isDragging = false;
    scheduleResume();
  }, { passive: true });

  scrollEl.addEventListener('touchcancel', function() {
    isDragging = false;
    scheduleResume();
  }, { passive: true });

  // Desktop mouse drag support too
  scrollEl.addEventListener('mousedown', function(e) {
    pauseAuto();
    isDragging = true;
    touchStartY = e.clientY;
    scrollTop = scrollEl.scrollTop;
    scrollEl.classList.add('user-scrolling');
    scrollEl.style.cursor = 'grabbing';
  });
  window.addEventListener('mousemove', function(e) {
    if (!isDragging) return;
    scrollEl.scrollTop = scrollTop + (touchStartY - e.clientY);
  });
  window.addEventListener('mouseup', function() {
    if (!isDragging) return;
    isDragging = false;
    scrollEl.style.cursor = '';
    scheduleResume();
  });

  // Apply liquid glass to the box
  if (typeof applyLazy === 'function') {
    setTimeout(() => {
      const box = document.getElementById('creditsBox');
      if (box && typeof applyToEl === 'function') {
        applyToEl(box, 'lg-credits', { bezelFrac: 0.12, thickness: 95,  specOpacity: 0.65, refractLevel: 1.6 });
      }
    }, 50);
  }
}

function closeCredits() {
  document.getElementById('creditsOverlay').style.display = 'none';
}

// Close on overlay click DISABLED — use X button only

function toggleMenu() {
  const btn = document.getElementById('navHamburger');
  const dropdown = document.getElementById('navDropdown');
  if (typeof applyLazy === 'function') applyLazy('navDropdown');
  btn.classList.toggle('open');
  dropdown.classList.toggle('open');
}

// Close on outside click
document.addEventListener('click', e => {
  const btn = document.getElementById('navHamburger');
  const dropdown = document.getElementById('navDropdown');
  if (!btn.contains(e.target) && !dropdown.contains(e.target)) {
    btn.classList.remove('open');
    dropdown.classList.remove('open');
  }
});

// ——— REDHILL "ON PRODUCTION" BADGE ———
// Tapping the Redhill card (it's the first .film-card) reveals a
// yellow-glass badge at the top of the poster. Works on mobile (tap)
// and desktop (click) alike, and closes again on a second tap or a
// tap elsewhere.
const redhillCard = document.querySelector('.films-grid .film-card');
if (redhillCard) {
  redhillCard.addEventListener('click', e => {
    e.stopPropagation();
    redhillCard.classList.toggle('is-active');
  });
  document.addEventListener('click', e => {
    if (!redhillCard.contains(e.target)) {
      redhillCard.classList.remove('is-active');
    }
  });
}

// ——— MULTILINGUAL TYPEWRITER ———
const hiWords = [
  { hi: 'Hi',       dir: 'ltr' },
  { hi: 'Hallo',    dir: 'ltr' },
  { hi: 'Bonjour',  dir: 'ltr' },
  { hi: 'Kamusta',  dir: 'ltr' },
  { hi: 'مرحباً',   dir: 'rtl' },
];

const titleEl    = document.getElementById('hero-title-text');
const greetingEl = document.getElementById('hero-greeting');
const pvcEl      = document.getElementById('hero-pvc');

if (titleEl && greetingEl && pvcEl) {

const TYPE_SPEED   = 80;
const DELETE_SPEED = 48;
const PAUSE_HOLD   = 2400;
const PAUSE_START  = 3200;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function typeText(el, text) {
  el.textContent = '';
  for (const ch of text) { el.textContent += ch; await sleep(TYPE_SPEED); }
}

async function deleteText(el) {
  while (el.textContent.length > 0) {
    el.textContent = el.textContent.slice(0, -1);
    await sleep(DELETE_SPEED);
  }
}

async function runTypewriter() {
  greetingEl.textContent = 'Hi';
  pvcEl.textContent = ' PVC';

  await sleep(PAUSE_START);

  let idx = 0;
  while (true) {
    idx = (idx + 1) % hiWords.length;
    const next = hiWords[idx];

    // Delete greeting only, PVC stays
    await deleteText(greetingEl);
    await sleep(180);

    titleEl.style.direction = next.dir;
    titleEl.style.textAlign = next.dir === 'rtl' ? 'right' : 'left';

    await typeText(greetingEl, next.hi);
    await sleep(PAUSE_HOLD);
  }
}

setTimeout(runTypewriter, 2000);
} // end if (titleEl && greetingEl && pvcEl)

// ——— AD BLOCKER DETECTION ———
(function detectAdBlocker() {
  const pill = document.getElementById('adblocker-pill');
  if (!pill) return;

  // Method 1: bait element — ad blockers hide/remove elements with ad-like class names
  const bait = document.createElement('div');
  bait.setAttribute('class', 'ads ad adsbox doubleclick ad-placement carbon-ads');
  bait.setAttribute('id', 'ad-bait');
  bait.style.cssText = 'width:1px;height:1px;position:absolute;left:-9999px;top:-9999px;';
  bait.innerHTML = '&nbsp;';
  document.body.appendChild(bait);

  function showPill() {
    pill.classList.add('show');
  }

  function checkBait() {
    const el = document.getElementById('ad-bait');
    if (!el) { showPill(); return; } // removed by blocker
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0' ||
      el.offsetHeight === 0 ||
      el.offsetWidth === 0
    ) {
      showPill();
    }
    // Method 2: try fetching a known ad-blocked URL as fallback
    else {
      fetch('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', {
        method: 'HEAD',
        mode: 'no-cors',
        cache: 'no-store'
      }).then(() => {
        // fetch succeeded — likely no blocker (or blocker allowed it)
      }).catch(() => {
        showPill();
      });
    }
  }

  // Give blocker time to act on the bait element
  setTimeout(checkBait, 300);
})();

// ——— BACKGROUND AUDIO ———
(function() {
  // b64 audio removed — see assets/audio/background-music.mp3
  var audio = null;
  var playing = false;

  function startAudio() {
    if (playing) return;
    if (!audio) {
      audio = new Audio('assets/audio/background-music.mp3');
      audio.loop = true;
      audio.volume = 0.5;
    }
    audio.play().then(function() {
      playing = true;
    }).catch(function() {
      // Autoplay blocked — leave playing=false so a later
      // user interaction (click/touch/keydown) retries play().
    });
  }

  // Try autoplay immediately on load
  if (document.readyState === 'complete') {
    startAudio();
  } else {
    window.addEventListener('load', startAudio);
  }

  // Fallback: start on first interaction
  ['click', 'touchstart', 'keydown'].forEach(function(e) {
    window.addEventListener(e, startAudio, { once: true });
  });
})();

// ─────────────────────────────────────────

(function () {
  'use strict';

  /* ── Snell-Descartes refraction ──────────────────────────────── */
  const N1 = 1.0;   // air
  const N2 = 1.5;   // glass (soda-lime)

  // Convex Squircle surface — Apple's preferred shape
  // y = (1 - (1-x)^4)^(1/4)  →  smooth flat→curve transition
  function surfaceH(x) {
    return Math.pow(1 - Math.pow(1 - x, 4), 0.25);
  }
  function surfaceDH(x) {
    const d = 0.0005;
    return (surfaceH(x + d) - surfaceH(x - d)) / (2 * d);
  }

  // Returns signed displacement magnitude for one ray at normalised bezel pos t
  function rayDisplacement(t, thickness) {
    if (t <= 0 || t >= 1) return 0;
    const dh  = surfaceDH(t);
    const nLen = Math.sqrt(dh * dh + 1);
    const nx   = -dh / nLen;     // surface normal x
    const ny   =  1  / nLen;     // surface normal y
    const incidentAngle  = Math.acos(Math.min(1, Math.abs(ny)));
    const sinR = (N1 / N2) * Math.sin(incidentAngle);
    if (Math.abs(sinR) > 1) return 0;                   // total internal reflection
    const refractedAngle = Math.asin(sinR);
    const disp = thickness * (Math.tan(refractedAngle) - Math.tan(incidentAngle));
    return disp * Math.sign(nx);
  }

  /* ── Build refraction displacement map (canvas → dataURL) ───── */
  function buildDispMap(W, H, bezelPx, thickness) {
    const SAMPLES = 128;
    // Pre-calc magnitudes along one radius
    const mags = [];
    for (let i = 0; i < SAMPLES; i++) {
      mags.push(rayDisplacement(i / (SAMPLES - 1), thickness));
    }
    const maxDisp = Math.max(...mags.map(Math.abs), 0.001);

    const cv  = document.createElement('canvas');
    cv.width  = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(W, H);
    const d   = img.data;

    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const dL = px, dR = W - 1 - px, dT = py, dB = H - 1 - py;
        const minD = Math.min(dL, dR, dT, dB);
        let dx = 0, dy = 0;

        if (minD < bezelPx) {
          const t   = minD / bezelPx;
          const idx = Math.min(Math.floor(t * (SAMPLES - 1)), SAMPLES - 1);
          const mag = (mags[idx] / maxDisp);  // normalised

          // direction pointing away from nearest edge → inward displacement
          if      (minD === dL) { dx =  mag; dy = 0; }
          else if (minD === dR) { dx = -mag; dy = 0; }
          else if (minD === dT) { dx = 0;   dy =  mag; }
          else                  { dx = 0;   dy = -mag; }
        }

        const i4 = (py * W + px) * 4;
        d[i4]     = Math.round(128 + dx * 127);  // R = X
        d[i4 + 1] = Math.round(128 + dy * 127);  // G = Y
        d[i4 + 2] = 128;
        d[i4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return { url: cv.toDataURL(), scale: maxDisp };
  }

  /* ── Build specular highlight map ───────────────────────────── */
  // Kube.io specular: rim light at -60°, dot-product per surface normal
  // Squircle surface function: y = (1 - (1-x)^4)^(1/4)
  function squircleSurface(x) {
    return Math.pow(1 - Math.pow(1 - x, 4), 0.25);
  }
  function squircleDerivative(x) {
    const d = 0.001;
    return (squircleSurface(Math.min(1,x+d)) - squircleSurface(Math.max(0,x-d))) / (2 * d);
  }

  function buildSpecularMap(W, H, rimPx, opacity, saturation) {
    const cv  = document.createElement('canvas');
    cv.width  = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(W, H);
    const d   = img.data;

    // Light direction at -60° (top-left) per kube.io
    const LIGHT_ANGLE = -Math.PI / 3;
    const lx = Math.cos(LIGHT_ANGLE), ly = Math.sin(LIGHT_ANGLE);

    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const dL = px, dR = W - 1 - px, dT = py, dB = H - 1 - py;
        const minD = Math.min(dL, dR, dT, dB);
        let a = 0;

        if (minD < rimPx) {
          const t = minD / rimPx;   // 0 at border → 1 at inner edge
          const dh = squircleDerivative(t);
          const nLen = Math.sqrt(dh * dh + 1);

          // Edge-facing direction (outward from glass center)
          let ex = 0, ey = 0;
          if      (minD === dL) ex = -1;
          else if (minD === dR) ex =  1;
          else if (minD === dT) ey = -1;
          else                  ey =  1;

          // Surface normal = inward direction blended with height gradient
          const nx = -(ex * dh) / nLen;
          const ny = -(ey * dh) / nLen;

          // Dot product: surface normal vs light direction
          const dot = Math.max(0, nx * lx + ny * ly);

          // Sharp highlight (specular peak) + soft glow (Fresnel-like rim)
          const sharp = Math.pow(dot, 2.5);          // tight specular lobe
          const glow  = Math.pow(dot, 0.6) * (1 - t) * 0.35; // soft halo toward edge
          const spec  = Math.min(1, sharp + glow);

          a = Math.min(255, Math.round(spec * opacity * 255));
        }

        const i4 = (py * W + px) * 4;
        d[i4] = d[i4+1] = d[i4+2] = 255;
        d[i4 + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL();
  }

  /* ── Inject / update one SVG filter ─────────────────────────── */
  function ensureSVG() {
    let svg = document.getElementById('lg-physics-svg');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'lg-physics-svg';
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.style.cssText = 'position:fixed;top:0;left:0;pointer-events:none;z-index:-1;overflow:visible;';
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      svg.appendChild(defs);
      document.body.prepend(svg);
    }
    return svg.querySelector('defs');
  }

  function upsertFilter(id, W, H, opts) {
    const {
      bezelFrac    = 0.22,
      thickness    = 38,
      specOpacity  = 0.50,
      refractLevel = 1.0,
    } = opts;

    const bezelPx = Math.min(W, H) * 0.5 * bezelFrac;
    const rimPx   = bezelPx * 1.2;

    const { url: dispUrl, scale } = buildDispMap(W, H, bezelPx, thickness);
    const specUrl = buildSpecularMap(W, H, rimPx, specOpacity, 6);
    const finalScale = (scale * refractLevel).toFixed(2);

    const defs = ensureSVG();
    const old  = document.getElementById(id);
    if (old) old.remove();

    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    filter.id = id;
    filter.setAttribute('filterUnits',  'userSpaceOnUse');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    filter.setAttribute('x', '0'); filter.setAttribute('y', '0');
    filter.setAttribute('width',  String(W));
    filter.setAttribute('height', String(H));

    filter.innerHTML = `
      <feImage href="${dispUrl}"
        x="0" y="0" width="${W}" height="${H}"
        preserveAspectRatio="none" result="disp_map"/>
      <feDisplacementMap
        in="SourceGraphic" in2="disp_map"
        scale="${finalScale}"
        xChannelSelector="R" yChannelSelector="G"
        result="refracted"/>
      <feImage href="${specUrl}"
        x="0" y="0" width="${W}" height="${H}"
        preserveAspectRatio="none" result="specular"/>
      <feColorMatrix type="saturate" values="9"
        in="specular" result="spec_vivid"/>
      <feBlend in="refracted" in2="spec_vivid"
        mode="screen"/>`;

    defs.appendChild(filter);
    return id;
  }

  /* ── Apply to one element ────────────────────────────────────── */
  function applyToEl(el, id, opts) {
    const r    = el.getBoundingClientRect();
    const W    = Math.max(Math.round(r.width),  10);
    const H    = Math.max(Math.round(r.height), 10);

    upsertFilter(id, W, H, opts);
    el.style.backdropFilter       = `url(#${id})`;
    el.style.webkitBackdropFilter = `url(#${id})`;
  }

  /* ── Element manifest ────────────────────────────────────────── */
  const GLASS_ELEMENTS = [
    { sel: 'nav',                  id: 'lg-nav',        opts: { bezelFrac: 0.24, thickness: 110, specOpacity: 0.72, refractLevel: 1.9 } },
    { sel: '.nav-hamburger',       id: 'lg-burger',     opts: { bezelFrac: 0.34, thickness: 100, specOpacity: 0.78, refractLevel: 1.8 } },
    { sel: '.btn-primary',         id: 'lg-btn',        opts: { bezelFrac: 0.28, thickness: 105, specOpacity: 0.68, refractLevel: 1.8 } },
    { sel: '#btn-enter',           id: 'lg-btn-enter',  opts: { bezelFrac: 0.28, thickness: 105, specOpacity: 0.68, refractLevel: 1.8 } },
    { sel: '.glass-panel-text',    id: 'lg-gpanel',     opts: { bezelFrac: 0.20, thickness: 95,  specOpacity: 0.60, refractLevel: 1.6 } },
    { sel: '.nav-cta',             id: 'lg-navcta',     opts: { bezelFrac: 0.28, thickness: 100, specOpacity: 0.65, refractLevel: 1.7 } },
  ];

  // Elements that are hidden at init time — lazy-applied when shown
  const LAZY_ELEMENTS = [
    { id: 'navDropdown',   filterId: 'lg-dropdown',  opts: { bezelFrac: 0.12, thickness: 90, specOpacity: 0.65, refractLevel: 1.7 } },
    { id: 'collabToast',   filterId: 'lg-toast',     opts: { bezelFrac: 0.18, thickness: 85, specOpacity: 0.70, refractLevel: 1.6 } },
  ];

  const lazyReady = {};

  function applyLazy(domId) {
    if (lazyReady[domId]) return;
    const entry = LAZY_ELEMENTS.find(e => e.id === domId);
    if (!entry) return;
    const el = document.getElementById(domId);
    if (!el) return;

    // Briefly force visible to measure
    const prev = { display: el.style.display, opacity: el.style.opacity, pointerEvents: el.style.pointerEvents };
    el.style.display = 'block';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';

    requestAnimationFrame(() => {
      applyToEl(el, entry.filterId, entry.opts);
      Object.assign(el.style, prev);
      lazyReady[domId] = true;
    });
  }



  function initAll() {
    requestAnimationFrame(() => {
      GLASS_ELEMENTS.forEach(({ sel, id, opts }) => {
        const el = document.querySelector(sel);
        if (el) applyToEl(el, id, opts);
      });

      // Pre-build lazy elements after a short delay
      setTimeout(() => {
        LAZY_ELEMENTS.forEach(e => applyLazy(e.id));
      }, 600);

      // Hook into hamburger for dropdown
      const burger = document.getElementById('navHamburger');
      if (burger) burger.addEventListener('click', () => applyLazy('navDropdown'), { once: true });
    });
  }

  /* ── Boot ────────────────────────────────────────────────────── */
  if (document.readyState === 'complete') {
    initAll();
  } else {
    window.addEventListener('load', initAll);
  }

  // Re-build on resize (debounced)
  let _rt;
  window.addEventListener('resize', () => { clearTimeout(_rt); _rt = setTimeout(initAll, 250); });

})();