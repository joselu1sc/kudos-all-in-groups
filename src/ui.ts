import { ICON_SVG } from './icon';

/**
 * "Kudos all" buttons carry the extension icon before their label.
 * The label lives in its own span so state changes never remove the icon.
 */
export function addIcon(btn: HTMLButtonElement, label: string): void {
  const icon = btn.ownerDocument.createElement('span');
  icon.className = 'gk-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = ICON_SVG; // constant markup generated at build time, never user data
  const text = btn.ownerDocument.createElement('span');
  text.className = 'gk-label';
  text.textContent = label;
  btn.replaceChildren(icon, text);
}

export function setLabel(btn: HTMLElement, label: string): void {
  const el = btn.querySelector<HTMLElement>('.gk-label') ?? btn;
  if (el.textContent !== label) el.textContent = label;
}
