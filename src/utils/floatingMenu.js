/**
 * Append a floating menu to document.body and clamp its coordinates within the viewport.
 */
export function positionFloatingMenu(menu, trigger, { alignRight = true, gap = 6, margin = 8 } = {}) {
  const rect = trigger.getBoundingClientRect();
  document.body.appendChild(menu);

  const menuWidth = menu.offsetWidth || 170;
  const menuHeight = menu.offsetHeight || 120;
  const rawLeft = alignRight ? rect.right - menuWidth : rect.left;
  const maxLeft = Math.max(margin, window.innerWidth - menuWidth - margin);
  const left = Math.min(Math.max(margin, rawLeft), maxLeft);

  const fitsBelow = rect.bottom + gap + menuHeight <= window.innerHeight - margin;
  const top = fitsBelow
    ? rect.bottom + gap
    : Math.max(margin, rect.top - menuHeight - gap);

  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}
