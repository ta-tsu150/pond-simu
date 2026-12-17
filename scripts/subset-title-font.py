"""
タイトルまわりに使う手書きフォント（夜すがら手書きフォント、てててって作）から、使う文字だけを抜き出して
src/assets/fonts/yosugara-title.woff2 を作る。

元のフォントは日本語の全文字で約 1MB あるので、そのまま配信しない。画面に出す文字を変えたら、TEXTS に足して作り直す。
元の ZIP は Docs/font/ に置いている（Docs は git に入れない）。

  python -m pip install --target <作業用のフォルダ> fonttools brotli
  PYTHONPATH=<作業用のフォルダ> python scripts/subset-title-font.py <展開した yosugaraver1_2.ttf>
"""

import sys
from pathlib import Path

from fontTools import subset

# このフォントで書く文字。「戻」「鯉」「睡蓮」などはフォントに入っていないので、ここには使わない
TEXTS = [
    'pond-simu',
    'コイにエサやるだけ',
    'タップしてはじめる',
    'クリックしてはじめる',
    '水面をタップしてエサをあげよう',
    '水面をクリックしてエサをあげよう',
]

OUTPUT = Path(__file__).resolve().parent.parent / 'src' / 'assets' / 'fonts' / 'yosugara-title.woff2'


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit('使い方: python scripts/subset-title-font.py <yosugaraver1_2.ttf>')
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'palt']
    options.name_IDs = ['*']
    font = subset.load_font(sys.argv[1], options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=''.join(TEXTS) + ' ')
    subsetter.subset(font)
    missing = sorted({c for c in ''.join(TEXTS) if c != ' ' and ord(c) not in font.getBestCmap()})
    if missing:
        sys.exit('フォントに入っていない文字があります: ' + ''.join(missing))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    subset.save_font(font, str(OUTPUT), options)
    print(f'{OUTPUT.name}: {OUTPUT.stat().st_size} bytes')


if __name__ == '__main__':
    main()
