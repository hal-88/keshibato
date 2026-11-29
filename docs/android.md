# Android アプリ（Capacitor）

（CLAUDE.md から移した資料。必要なときだけ読む）

## Android アプリ（Capacitor。2026-11-28〜 作りはじめ）

- 案A：今の Web の コードを Capacitor 8.6.2 で Android アプリに 包む（オンラインは 今の Firebase の まま）。appId `io.github.hal88.keshibato`・名前「消しゴムバトル」（capacitor.config.json）。android/ フォルダが アプリの 本体。
- ビルド（Windows）：`npm run build` → `npx cap sync android` → `cd android` → JAVA_HOME を Android Studio の jbr（Java 25）に して `./gradlew assembleDebug` → `android/app/build/outputs/apk/debug/app-debug.apk`。
  - Java 25 は Capacitor の Gradle 8.14 では 動かないので、gradle-wrapper.properties を **Gradle 9.5.1** に した（9.6 以上は AGP 8.x が 動かない）。
  - SDK の 場所は android/local.properties（コミットしない）に `sdk.dir=C:/Users/<ユーザー>/AppData/Local/Android/Sdk`（\ で 書くと こわれる）。
- リリース（Play に 出す 版。2026-11-29〜）：`./gradlew bundleRelease assembleRelease` → `android/app/build/outputs/bundle/release/app-release.aab`（Play に 上げる）・`apk/release/app-release.apk`（実機で ためす）。
  - 署名の 鍵（アップロード鍵）は リポジトリの 外 ホームフォルダの `keys\keshibato\`（upload-keystore.jks・keystore.properties。別名 upload）。build.gradle が そこを 読む（環境変数 KESHIBATO_KEYS で 場所を かえられる）。ない ときは 署名なしで ビルドされる。GitHub に 上げない・フォルダごと べつに とっておく。
  - Play に 出す たびに build.gradle の versionCode を 1つ 上げる（versionName は 見える 版の 名前）。
  - デバッグ版と リリース版は 鍵が ちがうので、同じ 端末に 入れかえる ときは 先に アンインストール。
- アイコン・起動画面は `python scripts/make-android-icons.py`（public/icons/icon-512.png から 作る）。
- アプリの 中だけ ちがう ところ（src/platform.js の isApp）：サービスワーカーなし・「アプリに」ボタンなし・メンテナンス中なし（GAME.maintenance.inApp: false）・Android の 戻る（src/ui/appBack.js：上の まど → 戻るボタン → 対戦中は やめる（2回）→ タイトルなら とじる）。
- エミュレーター：Medium_Phone_API_37.0。`bash scripts/emu.sh install clear start wait 3 shot 名前 back devtools`（入れる・データを 消す・開く・画面を 保存・戻る・しらべる 準備）。アプリの 中の 画面を しらべる：`node scripts/app-eval.mjs "式"`。
- 文字（M PLUS Rounded 1c）は Google Fonts を やめて、ゲームの 中に 入れた（@fontsource。main.js で 500・700・800 を 読みこむ。使う 文字の 分だけ 読む）。Google Fonts は 読みおわるまで 画面が 出ない ので、アプリで 10秒 以上 まっ白だった。ネットが なくても 同じ 文字で 出る。ビルドの あとで 古い .woff は 消す（scripts/drop-woff.mjs。woff2 だけで 十分）。
- 上の 時計・電池と 下の ジェスチャーの 線：対戦の 上の 帯・カードの ボタン・スタンプ・強さバーは env(safe-area-inset-*) の 分 よける（アプリは 画面の はしまで 使うため。iPhone の Web にも きく）。
- 2026-11-28 たしかめた こと（エミュレーター）：起動 約1〜3秒・タイトル・出席カード・CPU 戦・戻る（まど → やめる 2回 → タイトルで とじる）・オンライン（アプリで 部屋を 作って Web の 本番から 入り、対戦が はじまる）。
- Play の 審査に むけて（2026-11-29）：
  - 対象年齢は **13歳以上**（ゆぐの 選択）。学校の 子は iPad・Chromebook で Web 版を 使う ので、アプリは 一般向け。ファミリー向けの 決まり（子ども向けの きびしい 審査）を さけるため。絵が 子ども向けに 見えて「子どもも 使う」と 言われたら そのとき 考える。
  - プライバシーポリシー：public/privacy.html（日本語・英語。?lang=ja|en、なければ 設定の 言葉→端末）。公開先 https://hal-88.github.io/keshibato/privacy.html を Play に 書く。設定画面の いちばん下に リンク（アプリでは target なし＝外の ブラウザで 開く）。集める 情報を かえたら ここも 直す。
  - まだ ない もの：データの 扱いの アンケート・年齢区分の アンケート・ストアの 画像と 説明文・テスター12人×14日。
  - 権限は INTERNET だけ。課金・広告なし。
- 上の 時計・電池の 文字の 色：capacitor.config.json の plugins.SystemBars.style を "LIGHT"（＝明るい 背景用の 黒い 文字）。DEFAULT だと 端末が ダークモードの とき 白い 文字に なって 読めない（2026-11-29 実機で 見つけた）。
- 2026-11-29 実機（Nothing A069P・Android 17・1260×2800・3ボタンの ナビ）：リリース版を 入れて 起動 0.6〜1秒・タイトルは 正しく 出た。
