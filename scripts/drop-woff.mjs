// ビルドの あとで、古い 形式の 文字ファイル（.woff）を 消す。
// いまの ブラウザと Android の WebView は .woff2 しか 使わない（CSS では woff2 が 先なので、woff は 読まれない）。
// アプリと Web の 大きさを 6MB くらい 小さく する。
import { readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', process.argv[2] || 'dist', 'assets'); // 2つめの 引数で 出力先を かえられる（CrazyGames 用は dist-crazygames）
let n = 0;
for (const f of readdirSync(dir)) {
  if (f.endsWith('.woff')) {
    unlinkSync(join(dir, f));
    n++;
  }
}
console.log(`古い 文字ファイル（.woff）を ${n}こ 消した`);
