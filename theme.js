// Apply the saved scheme before styles paint; storage may be blocked in private browsers.
const THEME_KEY = 'bayline-theme';
const systemTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
let preferredTheme = null;
try {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') preferredTheme = saved;
} catch {}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const button = document.getElementById('themeToggle');
  if (!button) return;
  const dark = theme === 'dark';
  button.setAttribute('aria-pressed', String(dark));
  button.title = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode';
  button.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">' +
    (dark ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>' : '<path d="M20.5 13.4A8.5 8.5 0 0 1 10.6 3.5a8.5 8.5 0 1 0 9.9 9.9Z"/>') +
    '</svg><span>' + (dark ? 'Light mode' : 'Dark mode') + '</span>';
}
function resolvedTheme() { return preferredTheme || (systemTheme?.matches ? 'dark' : 'light'); }
function toggleTheme() {
  preferredTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, preferredTheme); } catch {}
  applyTheme(preferredTheme);
}
applyTheme(resolvedTheme());
document.addEventListener('DOMContentLoaded', () => applyTheme(resolvedTheme()));
systemTheme?.addEventListener?.('change', () => { if (!preferredTheme) applyTheme(resolvedTheme()); });
window.addEventListener('storage', event => {
  if (event.key !== THEME_KEY && event.key !== null) return;
  preferredTheme = event.newValue === 'dark' || event.newValue === 'light' ? event.newValue : null;
  applyTheme(resolvedTheme());
});
