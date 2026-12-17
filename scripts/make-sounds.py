"""
池の音のうち、録音を使うもの（src/assets/sounds/*.mp3）を、Pixabay の効果音から作る。

元の音（Docs/sound/*.mp3）は配信しない（Pixabay の規約で、手を加えていない素材を単体で配布できないため。
リポジトリは公開なので、そのまま置くと誰でも取り出せる）。ここで切り分け・並べ替え・高さの整理などをしたものだけを配信する。

この PC には mp3 を読める道具がないので、元の音はブラウザ（開発サーバーで Docs/sound/ を開ける）で decodeAudioData して、
WAV にしてから渡す。名前は元のファイルと同じ（creek-swimming.mp3 → creek.wav だけ例外）。

  python scripts/make-sounds.py <WAV のフォルダ> src/assets/sounds
  （lameenc が要る。`pip install --target <作業用フォルダ> lameenc` して PYTHONPATH に足す）

作るもの（ゲームでの鳴らし方は src/view/sound.ts）
- swim    鯉が泳ぐ音。creek-swimming を切れ端にして並べ替えたもの。ゲームはどこか1〜2秒を鳴らす
- bubbles 泡の「ぽこっ」。water-bubbling から1つずつ切り出し、SLOT 秒ごとに並べたもの（並べた1つずつを鳴らす）
- drops   エサが水に落ちる「ぽちゃ」。through-ball-on-the-water の水音を1つずつ切り出して並べたもの
- splash  はじめるタップの「ぽちゃん」。water-splash の水しぶき1つ
- laps    岸に水が当たる「ちゃぷ」。waves-sfx の寄せる音を短く切り出し、高い成分を落として穏やかにしたもの
- air     いつも小さく鳴っている外の空気。pond の、低いゴーを切った上のほう。つなぎ目のない輪にする
- frogs   夕方から夜のカエル。frogs を並べ替えて、つなぎ目のない輪にする
- rain    雨の音。rain（30秒の録音のくり返しだった）の1回ぶんを並べ替えて、つなぎ目のない輪にする
"""
import sys
import wave
from pathlib import Path

import lameenc
import numpy as np

RATE = 22050
SEED = 20261217
random = np.random.default_rng(SEED)

# ---------------------------------------------------------------- 読む・整える


def load(path: Path) -> np.ndarray:
    """WAV を読み、モノラル・RATE にそろえる"""
    with wave.open(str(path)) as w:
        rate = w.getframerate()
        frames = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, w.getnchannels())
    mono = frames.mean(axis=1) / 32768
    if rate != RATE:
        mono = band(mono, rate, 0, RATE / 2 - 600)
        at = np.arange(0, len(mono) - 1, rate / RATE)
        mono = np.interp(at, np.arange(len(mono)), mono)
    return mono


def band(x: np.ndarray, rate: int, low: float, high: float) -> np.ndarray:
    """low より下と high より上を切る。端はなめらかに（low の半分〜low、high〜high+1kHz で移る）"""
    spectrum = np.fft.rfft(x)
    freq = np.fft.rfftfreq(len(x), 1 / rate)
    gain = np.ones_like(freq)
    if low > 0:
        gain *= np.clip((freq - low / 2) / (low / 2), 0, 1)
    gain *= np.clip((high + 1000 - freq) / 1000, 0, 1)
    return np.fft.irfft(spectrum * gain, len(x))


def level(x: np.ndarray, seconds: float) -> np.ndarray:
    """seconds 秒ごとの大きさ（dB）"""
    size = int(RATE * seconds)
    count = len(x) // size
    power = (x[: count * size].reshape(count, size) ** 2).mean(axis=1)
    return 10 * np.log10(power + 1e-12)


def events(x: np.ndarray, rise: float, floor: float, gap: float) -> list[int]:
    """まわりより rise dB 以上大きく、floor dB より大きいところの始まり（サンプル位置）。gap 秒以内のものはまとめる"""
    db = level(x, 0.01)
    around = np.array([np.median(db[max(0, i - 30) : i + 30]) for i in range(len(db))])
    found: list[int] = []
    for i, value in enumerate(db):
        if value - around[i] > rise and value > floor and (not found or i - found[-1] > gap / 0.01):
            found.append(i)
    return [int(i * 0.01 * RATE) for i in found]


def fade(x: np.ndarray, into: float, out: float) -> np.ndarray:
    x = x.copy()
    a = int(RATE * into)
    b = int(RATE * out)
    if a > 0:
        x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b > 0:
        x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x


def peak_to(x: np.ndarray, db: float) -> np.ndarray:
    return x * (10 ** (db / 20) / max(np.abs(x).max(), 1e-9))


def rms_to(x: np.ndarray, db: float, peak: float = -1) -> np.ndarray:
    """平均の大きさを db にそろえる。ただし山が peak を超えないよう、超えるならそこで止める"""
    gain = 10 ** (db / 20) / max(np.sqrt((x**2).mean()), 1e-9)
    gain = min(gain, 10 ** (peak / 20) / max(np.abs(x).max(), 1e-9))
    return x * gain


def tame(x: np.ndarray, above: float, ratio: float) -> np.ndarray:
    """いつもの大きさより above dB 上から、1/ratio に縮める。大きな音だけが飛び出さないように"""
    window = int(RATE * 0.03)
    power = np.convolve(x**2, np.ones(window) / window, mode='same')
    db = 10 * np.log10(power + 1e-12)
    knee = np.percentile(db, 50) + above
    reduce = np.where(db > knee, (db - knee) * (1 - 1 / ratio), 0)
    smooth = np.hanning(int(RATE * 0.08))
    reduce = np.convolve(reduce, smooth / smooth.sum(), mode='same')
    return x * 10 ** (-reduce / 20)


def shuffled(x: np.ndarray, shortest: float, longest: float) -> list[np.ndarray]:
    """切れ端に分けて、並べ替える"""
    pieces = []
    start = 0
    while start < len(x) - RATE * shortest:
        size = int(RATE * random.uniform(shortest, longest))
        pieces.append(x[start : start + size])
        start += size
    random.shuffle(pieces)
    return pieces


def joined(pieces: list[np.ndarray], overlap: float) -> np.ndarray:
    """切れ端を、つなぎ目を overlap 秒重ねてつなぐ"""
    size = int(RATE * overlap)
    ramp = np.sin(np.linspace(0, np.pi / 2, size)) ** 2
    out = pieces[0].copy()
    for piece in pieces[1:]:
        if len(piece) <= size * 2:
            continue
        out[-size:] = out[-size:] * ramp[::-1] + piece[:size] * ramp
        out = np.concatenate([out, piece[size:]])
    return out


def looped(x: np.ndarray, overlap: float) -> np.ndarray:
    """終わりを始まりに重ねて、くり返してもつなぎ目のない輪にする"""
    size = int(RATE * overlap)
    ramp = np.sin(np.linspace(0, np.pi / 2, size)) ** 2
    out = x[:-size].copy()
    out[:size] = out[:size] * ramp + x[-size:] * ramp[::-1]
    return out


def sprite(grains: list[np.ndarray], slot: float) -> np.ndarray:
    """1つずつの音を、slot 秒ごとに並べる。ゲームは slot 秒ずつ取り出して鳴らす"""
    size = int(RATE * slot)
    out = np.zeros(size * len(grains))
    for i, grain in enumerate(grains):
        grain = grain[:size]
        out[i * size : i * size + len(grain)] = grain
    return out


def save(x: np.ndarray, path: Path, bitrate: int) -> None:
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(bitrate)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    data = encoder.encode(pcm.tobytes()) + encoder.flush()
    path.write_bytes(data)
    rms = 20 * np.log10(np.sqrt((x**2).mean()) + 1e-9)
    print(f'{path.name:12s} {len(x) / RATE:6.2f}s  rms {rms:6.1f}dB  {len(data) / 1000:6.1f}KB')


# ---------------------------------------------------------------- 1つずつ


def make_swim(src: Path, out: Path) -> None:
    x = band(load(src / 'creek.wav'), RATE, 180, 10000)
    x = joined(shuffled(x, 0.8, 1.6), 0.12)
    save(peak_to(tame(x, 6, 3), -3), out / 'swim.mp3', 40)


# 並べた1つずつの長さ（秒）。sound.ts の SLOT と同じにする
BUBBLE_SLOT = 0.3
DROP_SLOT = 0.5
LAP_SLOT = 1.4


def make_bubbles(src: Path, out: Path) -> None:
    x = band(load(src / 'water-bubbling.wav'), RATE, 250, 4000)
    grains = [fade(x[max(0, at - int(RATE * 0.008)) : at + int(RATE * 0.22)], 0.004, 0.08) for at in events(x, 6, -40, 0.12)]
    grains = [peak_to(grain, -3) for grain in grains if len(grain) > RATE * 0.1]
    random.shuffle(grains)
    save(sprite(grains[:14], BUBBLE_SLOT), out / 'bubbles.mp3', 48)


def make_drops(src: Path, out: Path) -> None:
    x = band(load(src / 'through-ball-on-the-water.wav'), RATE, 200, 9000)
    grains = []
    for at in events(x, 12, -45, 0.2):
        grain = x[max(0, at - int(RATE * 0.01)) : at + int(RATE * 0.45)]
        # 小さすぎる音（しずくのはね返り）は入れない
        if 20 * np.log10(np.abs(grain).max() + 1e-9) < -42:
            continue
        grains.append(peak_to(fade(grain, 0.004, 0.2), -3))
    random.shuffle(grains)
    save(sprite(grains, DROP_SLOT), out / 'drops.mp3', 48)


def make_splash(src: Path, out: Path) -> None:
    x = band(load(src / 'water-splash.wav'), RATE, 120, 9000)
    at = events(x, 12, -40, 1)[0]
    grain = x[max(0, at - int(RATE * 0.015)) : at + int(RATE * 3)]
    save(peak_to(fade(grain, 0.004, 1.4), -3), out / 'splash.mp3', 48)


def make_laps(src: Path, out: Path) -> None:
    # 高い成分を落として、海の波のざぶんではなく、池の岸のちゃぷに近づける
    x = band(load(src / 'waves-sfx.wav'), RATE, 200, 2600)
    grains = []
    for at in events(x, 7, -40, 1.5):
        grain = x[max(0, at - int(RATE * 0.15)) : at + int(RATE * (LAP_SLOT - 0.15))]
        if len(grain) < RATE * (LAP_SLOT - 0.1):
            continue
        grains.append(peak_to(fade(tame(grain, 4, 2), 0.08, 0.7), -3))
    random.shuffle(grains)
    save(sprite(grains[:10], LAP_SLOT), out / 'laps.mp3', 40)


def make_air(src: Path, out: Path) -> None:
    x = band(load(src / 'pond.wav'), RATE, 200, 9000)
    x = tame(x, 5, 3)
    x = looped(joined(shuffled(x[: RATE * 28], 1.5, 3), 0.3), 0.6)
    save(rms_to(x, -20), out / 'air.mp3', 32)


def make_frogs(src: Path, out: Path) -> None:
    x = tame(band(load(src / 'frogs.wav'), RATE, 400, 7000), 8, 2)
    # 18〜20秒あたりの静かなところは使わない
    x = np.concatenate([x[: RATE * 17], x[RATE * 21 :]])
    x = looped(joined(shuffled(x[: RATE * 26], 1.5, 3), 0.25), 0.5)
    save(rms_to(x, -20), out / 'frogs.mp3', 32)


def make_rain(src: Path, out: Path) -> None:
    # 近くの大きな雨粒だけが飛び出して、平均がとても小さくなるので、押さえてからそろえる
    x = band(load(src / 'rain.wav'), RATE, 300, 9000)
    # 2回押さえる。1回目で大きな粒をつぶし、2回目で残りの山をならす
    x = tame(tame(x, 3, 6), 3, 3)
    # 30秒の録音のくり返しなので、1回ぶんだけ使う
    x = looped(joined(shuffled(x[: RATE * 30], 1.5, 3), 0.25), 0.5)
    # 近くの雨粒は数ミリ秒の「ぱちっ」なので、上の押さえ方では間に合わない。平均をそろえてから、山だけをやわらかく丸める
    x = rms_to(x, -20, peak=40)
    x = 0.5 * np.tanh(x / 0.5)
    save(rms_to(x, -20), out / 'rain.mp3', 32)


def main(source: str, target: str) -> None:
    src = Path(source)
    out = Path(target)
    out.mkdir(parents=True, exist_ok=True)
    for make in [make_swim, make_bubbles, make_drops, make_splash, make_laps, make_air, make_frogs, make_rain]:
        make(src, out)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
