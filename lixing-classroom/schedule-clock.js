const readerHold = 30000;

export function createScheduleFollower(viewport) {
  let selection;
  let lastReaderScroll = -Infinity;
  let observedTop = viewport.scrollTop;

  function observeScroll(top) {
    if (top === observedTop) return;
    observedTop = top;
    lastReaderScroll = performance.now();
  }

  viewport.addEventListener('scroll', () => observeScroll(viewport.scrollTop), { passive: true });

  return function followSchedule(key, row, previousTop) {
    observeScroll(previousTop);
    const preserve = key === selection && performance.now() - lastReaderScroll < readerHold;
    selection = key;

    let top = 0;
    if (preserve) {
      top = previousTop;
    } else if (row) {
      const anchor = row.previousElementSibling ?? row;
      top = viewport.scrollTop + anchor.getBoundingClientRect().top
        - viewport.getBoundingClientRect().top - viewport.clientTop;
    }

    // Follow once per transition without pulling the page or animating the list.
    viewport.scrollTo({ top, behavior: 'instant' });
    observedTop = viewport.scrollTop;
  };
}
