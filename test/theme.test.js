import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../frontend/js/theme.js', import.meta.url), 'utf8');
function themeHarness({ saved = null, systemDark = false, storageBlocked = false } = {}) {
  const root = { dataset: {}, style: {} }, events = {}, attrs = {};
  const button = { setAttribute(key, value) { attrs[key] = value; }, innerHTML: '' };
  const media = { matches: systemDark, addEventListener(name, fn) { events.media = fn; } };
  let ready = false, stored = saved;
  const context = vm.createContext({
    window: { matchMedia: () => media, addEventListener: (name, fn) => { events[name] = fn; } },
    document: { documentElement: root, getElementById: () => ready ? button : null, addEventListener: (name, fn) => { events[name] = fn; } },
    localStorage: { getItem() { if (storageBlocked) throw Error('Blocked'); return stored; }, setItem(key, value) { if (storageBlocked) throw Error('Blocked'); stored = value; } },
  });
  vm.runInContext(source, context);
  return { root, attrs, media, events, button, stored: () => stored, toggle: () => vm.runInContext('toggleTheme()', context), ready() { ready = true; events.DOMContentLoaded(); } };
}
test('theme follows the system before paint, remembers an explicit choice, and updates accessible controls', () => {
  const h = themeHarness({ systemDark: true });
  assert.equal(h.root.dataset.theme, 'dark'); assert.equal(h.root.style.colorScheme, 'dark');
  h.ready(); assert.equal(h.attrs['aria-pressed'], 'true'); assert.match(h.button.innerHTML, /Light mode/);
  h.toggle(); assert.equal(h.root.dataset.theme, 'light'); assert.equal(h.stored(), 'light');
  assert.equal(h.attrs['aria-pressed'], 'false');
  h.media.matches = true; h.events.media(); assert.equal(h.root.dataset.theme, 'light');
  const reload = themeHarness({ saved: h.stored(), systemDark: true }); assert.equal(reload.root.dataset.theme, 'light');
  h.events.storage({ key: 'bayline-theme', newValue: 'dark' }); assert.equal(h.root.dataset.theme, 'dark');
});
test('theme remains usable when browser storage is blocked or contains an invalid preference', () => {
  const h = themeHarness({ storageBlocked: true }); h.ready(); h.toggle(); assert.equal(h.root.dataset.theme, 'dark');
  const invalid = themeHarness({ saved: 'unknown', systemDark: true }); assert.equal(invalid.root.dataset.theme, 'dark');
});
