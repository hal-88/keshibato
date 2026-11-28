# Android アプリの アイコンを public/icons/icon-512.png から 作る（Capacitor の 初めの アイコンを おきかえる）
# 使い方: python scripts/make-android-icons.py
# ・ふつうの アイコン（ic_launcher・ic_launcher_round）：大きさごとに 縮める
# ・アダプティブアイコン（Android 8 以降）：背景は アイコンと 同じ オレンジ、前は 絵を 安全な 範囲（まん中 66%）に 入れる
import os
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), '..')
SRC = os.path.join(ROOT, 'public', 'icons', 'icon-512.png')
RES = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
BG = (255, 107, 74)  # アイコンの 背景の オレンジ（#ff6b4a）

src = Image.open(SRC).convert('RGBA')
# 大きさ（dp → px）：ふつうの アイコンは 48dp、アダプティブの 前の 絵は 108dp
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

for name, k in DENS.items():
    d = os.path.join(RES, f'mipmap-{name}')
    os.makedirs(d, exist_ok=True)
    n = round(48 * k)
    icon = src.resize((n, n), Image.LANCZOS)
    icon.save(os.path.join(d, 'ic_launcher.png'))
    # まるい アイコン
    mask = Image.new('L', (n, n), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, n - 1, n - 1), fill=255)
    rnd = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    rnd.paste(icon, (0, 0), mask)
    rnd.save(os.path.join(d, 'ic_launcher_round.png'))
    # アダプティブの 前の 絵：108dp の 中の まん中 72dp（66%）に 絵を 入れる。まわりは 背景と 同じ 色
    f = round(108 * k)
    inner = round(f * 0.74)
    fg = Image.new('RGBA', (f, f), BG + (255,))
    fg.paste(src.resize((inner, inner), Image.LANCZOS), ((f - inner) // 2, (f - inner) // 2))
    fg.save(os.path.join(d, 'ic_launcher_foreground.png'))

# 背景の 色
colors = os.path.join(RES, 'values', 'ic_launcher_background.xml')
with open(colors, 'w', encoding='utf-8') as fp:
    fp.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FF6B4A</color>\n</resources>\n')
print('ok')

# 起動の 画面（スプラッシュ）：ノートの 色の 背景の まん中に アイコン
for d in os.listdir(RES):
    p = os.path.join(RES, d, 'splash.png')
    if not d.startswith('drawable') or not os.path.exists(p):
        continue
    w, h = Image.open(p).size
    img = Image.new('RGB', (w, h), (251, 247, 238))  # #fbf7ee
    n = round(min(w, h) * 0.32)
    ic = src.resize((n, n), Image.LANCZOS)
    mask = Image.new('L', (n, n), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, n - 1, n - 1), radius=round(n * 0.22), fill=255)
    img.paste(ic, ((w - n) // 2, (h - n) // 2), mask)
    img.save(p)
print('splash ok')
