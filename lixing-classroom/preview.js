'use strict';
const stage = document.querySelector('main');
const frame = stage.querySelector('iframe');
const modes = document.querySelectorAll('button[data-mode]');

function fitPreview() {
  const wide = stage.dataset.mode === 'projector';
  const scale = wide ? stage.clientWidth / 1440 : 1;
  frame.style.transform = wide ? 'scale(' + scale + ')' : '';
  stage.style.height = wide ? (900 * scale) + 'px' : '';
}
for (const button of modes) {
  button.addEventListener('click', () => {
    stage.dataset.mode = button.dataset.mode;
    for (const mode of modes) {
      mode.setAttribute('aria-pressed', String(mode === button));
    }
    fitPreview();
  });
}
new ResizeObserver(fitPreview).observe(document.documentElement);
fitPreview();
