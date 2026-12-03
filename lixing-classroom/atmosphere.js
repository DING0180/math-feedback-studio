const rippleDuration = 1320;
const rippleInterval = 155;
const maximumRipples = 9;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const lakeCanvas = document.querySelector('#lake-ripples');
const lakeContext = lakeCanvas?.getContext('2d');

if (lakeContext) {
  connectLakeMotion(lakeCanvas, lakeContext);
}

function connectLakeMotion(canvas, context) {
  const scrollAreas = ['#schedule-scroll', '#homework-scroll']
    .map(selector => document.querySelector(selector))
    .filter(Boolean)
    .map(area => ({
      area,
      panel: area.closest('.glass-panel'),
      scrollTop: area.scrollTop,
      lastRipple: -Infinity,
      gleamTimer: null,
    }));
  let ripples = [];
  let frame = null;
  let lake;

  canvas.setAttribute('aria-hidden', 'true');

  function measureLake() {
    lake = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(lake.width * pixelRatio));
    const height = Math.max(1, Math.round(lake.height * pixelRatio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  function stopMotion() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    ripples = [];
    context.clearRect(0, 0, lake.width, lake.height);

    for (const surface of scrollAreas) {
      window.clearTimeout(surface.gleamTimer);
      surface.panel?.classList.remove('has-lake-gleam');
    }
  }

  function drawLake(time) {
    frame = null;
    context.clearRect(0, 0, lake.width, lake.height);
    ripples = ripples.filter(ripple => time - ripple.started < rippleDuration);

    const spread = Math.min(184, Math.max(78, lake.width * 0.13));
    for (const ripple of ripples) {
      const age = Math.max(0, (time - ripple.started) / rippleDuration);
      const x = ripple.x * lake.width;
      const y = ripple.y * lake.height;
      for (let wave = 0; wave < 3; wave += 1) {
        const progress = (age - wave * 0.085) / (1 - wave * 0.085);
        if (progress <= 0) continue;
        const alpha = Math.min(progress * 9, 1) * (1 - progress) ** 2.15;
        const radius = 10 + spread * (1 - (1 - progress) ** 1.48);
        const perspective = 0.105 + ripple.y * 0.098;
        drawWave(context, x, y, radius, perspective, ripple.phase + wave, alpha * ripple.strength / (1 + wave * 0.42));
      }
    }

    if (ripples.length) frame = window.requestAnimationFrame(drawLake);
  }

  function createRipple(x, y, strength, started) {
    if (!lake.width || !lake.height) return;
    ripples.push({
      x: Math.max(0.02, Math.min(0.98, x)),
      y: Math.max(0.10, Math.min(0.90, y)),
      strength,
      started,
      phase: x * 11 + y * 4,
    });
    if (ripples.length > maximumRipples) ripples.shift();
    if (frame === null) frame = window.requestAnimationFrame(drawLake);
  }

  function respondToScroll(surface) {
    const top = surface.area.scrollTop;
    const movement = top - surface.scrollTop;
    surface.scrollTop = top;
    if (!movement || reducedMotion.matches || document.hidden) return;

    const now = window.performance.now();
    if (now - surface.lastRipple < rippleInterval) return;
    surface.lastRipple = now;

    const bounds = surface.area.getBoundingClientRect();
    const origin = bounds.left + bounds.width * (movement > 0 ? 0.59 : 0.43);
    const strength = Math.min(1, 0.46 + Math.abs(movement) * 0.011);
    createRipple((origin - lake.left) / lake.width, 0.37 + strength * 0.15, strength, now);

    if (!surface.panel) return;
    surface.panel.style.setProperty('--lake-glass-position', movement > 0 ? '65%' : '39%');
    surface.panel.classList.add('has-lake-gleam');
    window.clearTimeout(surface.gleamTimer);
    surface.gleamTimer = window.setTimeout(() => surface.panel.classList.remove('has-lake-gleam'), 205);
  }

  function respondToLakePress(event) {
    if (reducedMotion.matches || document.hidden || !event.isPrimary || event.button !== 0) return;
    if (event.clientY < lake.top || !(event.target instanceof Element)) return;
    if (event.target.closest('.glass-panel, button, a, input, textarea, select, label, [role="button"], [contenteditable]')) return;

    createRipple(
      (event.clientX - lake.left) / lake.width,
      (event.clientY - lake.top) / lake.height,
      event.pointerType === 'touch' ? 0.92 : 0.72,
      window.performance.now(),
    );
  }

  measureLake();
  new ResizeObserver(measureLake).observe(canvas);
  window.addEventListener('resize', measureLake, { passive: true });
  for (const surface of scrollAreas) {
    surface.area.addEventListener('scroll', () => respondToScroll(surface), { passive: true });
  }
  document.addEventListener('pointerdown', respondToLakePress, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopMotion();
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) stopMotion();
    measureLake();
  });
}

function drawWave(context, x, y, radius, perspective, phase, alpha) {
  context.beginPath();
  for (let segment = 0; segment <= 56; segment += 1) {
    const angle = segment / 56 * Math.PI * 2;
    const distortion = 1 + 0.027 * Math.sin(angle * 5 + phase);
    const waveX = x + Math.cos(angle) * radius * distortion;
    const waveY = y + Math.sin(angle) * radius * perspective * distortion;
    if (segment === 0) context.moveTo(waveX, waveY);
    else context.lineTo(waveX, waveY);
  }
  context.closePath();

  const glint = context.createLinearGradient(x - radius, 0, x + radius, 0);
  glint.addColorStop(0, 'rgb(218 249 232 / 0%)');
  glint.addColorStop(0.22, 'rgb(199 239 220 / 66%)');
  glint.addColorStop(0.58, 'rgb(230 252 237 / 83%)');
  glint.addColorStop(0.88, 'rgb(170 218 193 / 43%)');
  glint.addColorStop(1, 'rgb(191 231 216 / 0%)');

  context.globalAlpha = alpha;
  context.lineWidth = 2.35;
  context.strokeStyle = 'rgb(8 45 40 / 20%)';
  context.stroke();
  context.lineWidth = 0.82;
  context.strokeStyle = glint;
  context.stroke();
}
