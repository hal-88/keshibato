// Android アプリ（エミュレーター）の 中の 画面で JavaScript を 動かして 結果を 見る（開発用）
// 使い方: adb forward tcp:9222 localabstract:webview_devtools_remote_<pid> したあと
//         node scripts/app-eval.mjs "document.title"
const expr = process.argv[2] || 'document.title';
const pages = await (await fetch('http://localhost:9222/json')).json();
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
let id = 0;
const send = (method, params = {}) =>
  new Promise((res) => {
    const my = ++id;
    const on = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id === my) {
        ws.removeEventListener('message', on);
        res(m.result);
      }
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
ws.addEventListener('open', async () => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  console.log(JSON.stringify(r.exceptionDetails ? r.exceptionDetails.exception?.description || r.exceptionDetails : r.result.value, null, 1));
  ws.close();
});
