// 中国語（簡体字）の 表（日本語 → 简体中文）。足りない ものは `node scripts/test-i18n.mjs` で わかる
import ui from './zh-ui.js';
import items from './zh-items.js';
import erasers from './zh-erasers.js';

export default { ...erasers, ...items, ...ui };
