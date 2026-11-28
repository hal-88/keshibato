// スペイン語の 表（日本語 → Español）。足りない ものは `node scripts/test-i18n.mjs` で わかる
import ui from './es-ui.js';
import items from './es-items.js';
import erasers from './es-erasers.js';

export default { ...erasers, ...items, ...ui };
