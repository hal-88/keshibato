// 英語の 表（日本語 → English）。足りない ものは `node scripts/test-i18n.mjs` で わかる
import ui from './en-ui.js';
import items from './en-items.js';
import erasers from './en-erasers.js';

export default { ...erasers, ...items, ...ui };
