#!/usr/bin/env bash
# エミュレーターで アプリを 入れて 開く（開発用）
# 使い方: bash scripts/emu.sh [install] [clear] [shot 名前]
#   install … いまの app-debug.apk を 入れる
#   clear   … アプリの データを 消す（図鑑・出席カードなど はじめから）
#   shot    … 画面を scratchpad に 保存（名前.png）
A="$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"
PKG=io.github.hal88.keshibato
APK="$(dirname "$0")/../android/app/build/outputs/apk/debug/app-debug.apk"
OUT="${SHOT_DIR:-$(dirname "$0")/../.emu}"
mkdir -p "$OUT"
until [ "$("$A" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do sleep 2; done
while [ $# -gt 0 ]; do
  case "$1" in
    install) "$A" install -r "$APK" | tail -1 ;;
    clear) "$A" shell pm clear $PKG ;;
    start) "$A" shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1 ;;
    stop) "$A" shell am force-stop $PKG ;;
    back) "$A" shell input keyevent KEYCODE_BACK ;;
    tap) "$A" shell input tap "$2" "$3"; shift 2 ;;
    wait) sleep "$2"; shift ;;
    shot) "$A" exec-out screencap -p > "$OUT/$2.png" && echo "$OUT/$2.png"; shift ;;
    devtools)
      P=$("$A" shell pidof $PKG | tr -d '\r')
      "$A" forward tcp:9222 localabstract:webview_devtools_remote_$P > /dev/null && echo "devtools pid $P" ;;
  esac
  shift
done
