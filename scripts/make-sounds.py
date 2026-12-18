"""
池の音のうち、録音を使うもの（src/assets/sounds/*.mp3）を、Pixabay の効果音から作る。

元の音（Docs/sound/*.mp3）は配信しない（Pixabay の規約で、手を加えていない素材を単体で配布できないため。
リポジトリは公開なので、そのまま置くと誰でも取り出せる）。ここで切り分け・並べ替え・大きさの整理などをしたものだけを配信する。

この PC には mp3 を読める道具がないので、元の音はブラウザ（開発サーバーで Docs/sound/ を開ける）で decodeAudioData して、
44.1kHz・左右そのままの WAV にしてから渡す。名前は元のファイルの名前に -hq を付けたもの（creek-swimming-hq.wav など）。
rain は30秒の録音のくり返しなので、頭の31秒だけでよい。

  python scripts/make-sounds.py <WAV のフォルダ> src/assets/sounds
  （lameenc が要る。`pip install --target <作業用フォルダ> lameenc` して PYTHONPATH に足す）

音質について（ユーザー「音質が悪い」）：はじめは 22.05kHz・32〜48kbps で作って、10kHz より上が消え、雨や空気のような
ざらざらした音にシュワシュワした濁りが出た。いまは 44.1kHz で、短い音は可変ビットレート（V4、およそ 70〜110kbps）、
ずっと鳴らす音は左右の広がりを残して平均 112kbps にする（可変にすると上限近くまで使い、1つ 1MB 近くになった）。大きすぎる山は、音をゆがめずに小さくする（limit）

作るもの（ゲームでの鳴らし方は src/view/sound.ts）
- swim    鯉が泳ぐ音。creek-swimming を切れ端にして並べ替えたもの。ゲームはどこか1〜2秒を鳴らす
- bubbles 泡の「ぽこっ」。water-bubbling から1つずつ切り出し、SLOT 秒ごとに並べたもの（並べた1つずつを鳴らす）
- drops   エサが水に落ちる「ぽちゃ」。through-ball-on-the-water の水音を1つずつ切り出して並べたもの
- splash  はじめるタップの「ぽちゃん」。water-splash の水しぶき1つ
- laps    岸に水が当たる「ちゃぷ」。waves-sfx の寄せる音を短く切り出し、高い成分を落として穏やかにしたもの
- air     いつも小さく鳴っている外の空気。pond の、低いゴーを切った上のほう。つなぎ目のない輪にする（左右あり）
- frogs   夕方から夜のカエル。frogs を並べ替えて、つなぎ目のない輪にする（左右あり）
- rain    雨の音。rain の1回ぶん（30秒）を並べ替えて、つなぎ目のない輪にする（左右あり）
"""
import sys
import wave
from pathlib import Path

import lameenc
import numpy as np

RATE = 44100
SEED = 20261217
# 音ごとに乱数を分ける。1つの音の作り方を変えても、ほかの音の並べ方が変わらないように（main で音ごとに作り直す）
random = np.random.default_rng(SEED)

# 音は (サンプル数, チャンネル数) の配列で扱う。モノラルはチャンネル数 1

# ---------------------------------------------------------------- 読む・整える


def load(path: Path, stereo: bool) -> np.ndarray:
    """WAV を読む。stereo でなければ左右を混ぜて1つにする"""
    with wave.open(str(path)) as w:
        assert w.getframerate() == RATE, f'{path.name} は {RATE}Hz で用意する'
        frames = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, w.getnchannels()) / 32768
    if stereo:
        return frames if frames.shape[1] == 2 else np.repeat(frames, 2, axis=1)
    return frames.mean(axis=1, keepdims=True)


def mono(x: np.ndarray) -> np.ndarray:
    return x.mean(axis=1)


def band(x: np.ndarray, low: float, high: float) -> np.ndarray:
    """low より下と high より上を切る。端はなめらかに（low の半分〜low、high〜high+1kHz で移る）"""
    spectrum = np.fft.rfft(x, axis=0)
    freq = np.fft.rfftfreq(len(x), 1 / RATE)
    gain = np.ones_like(freq)
    if low > 0:
        gain *= np.clip((freq - low / 2) / (low / 2), 0, 1)
    gain *= np.clip((high + 1000 - freq) / 1000, 0, 1)
    return np.fft.irfft(spectrum * gain[:, None], len(x), axis=0)


def level(x: np.ndarray, seconds: float) -> np.ndarray:
    """seconds 秒ごとの大きさ（dB）"""
    m = mono(x)
    size = int(RATE * seconds)
    count = len(m) // size
    power = (m[: count * size].reshape(count, size) ** 2).mean(axis=1)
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
        x[:a] *= (np.sin(np.linspace(0, np.pi / 2, a)) ** 2)[:, None]
    if b > 0:
        x[-b:] *= (np.cos(np.linspace(0, np.pi / 2, b)) ** 2)[:, None]
    return x


def peak_to(x: np.ndarray, db: float) -> np.ndarray:
    return x * (10 ** (db / 20) / max(np.abs(x).max(), 1e-9))


def rms_to(x: np.ndarray, db: float) -> np.ndarray:
    return x * (10 ** (db / 20) / max(np.sqrt((x**2).mean()), 1e-9))


def tame(x: np.ndarray, above: float, ratio: float) -> np.ndarray:
    """いつもの大きさより above dB 上から、1/ratio に縮める。大きな音だけが飛び出さないように（左右は同じだけ）"""
    window = int(RATE * 0.03)
    power = np.convolve(mono(x) ** 2, np.ones(window) / window, mode='same')
    db = 10 * np.log10(power + 1e-12)
    knee = np.percentile(db, 50) + above
    reduce = np.where(db > knee, (db - knee) * (1 - 1 / ratio), 0)
    smooth = np.hanning(int(RATE * 0.08))
    reduce = np.convolve(reduce, smooth / smooth.sum(), mode='same')
    return x * (10 ** (-reduce / 20))[:, None]


def limit(x: np.ndarray, ceiling: float) -> np.ndarray:
    """
    山が ceiling dB を超えないよう、その少し手前から音量をすばやく下げ、ゆっくり戻す（リミッター）。
    山を丸めて削る（tanh など）と音がゆがんでバリバリするので、形は変えずに大きさだけを変える
    """
    top = 10 ** (ceiling / 20)
    block = int(RATE * 0.001)
    count = len(x) // block + 1
    padded = np.zeros((count * block, x.shape[1]))
    padded[: len(x)] = x
    peaks = np.abs(padded).reshape(count, block, -1).max(axis=(1, 2))
    need = np.minimum(1, top / np.maximum(peaks, 1e-9))
    # 2ミリ秒先の山にも間に合うよう、先回りして下げる
    need = np.minimum.reduce([need, np.roll(need, -1), np.roll(need, -2)])
    gain = np.empty(count)
    current = 1.0
    release = np.exp(-1 / 60)  # 60ミリ秒ほどで戻る
    for i, want in enumerate(need):
        current = want if want < current else want + (current - want) * release
        gain[i] = current
    smooth = np.repeat(gain, block)[: len(x)]
    smooth = np.convolve(smooth, np.ones(block) / block, mode='same')
    return x * smooth[:, None]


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
    ramp = (np.sin(np.linspace(0, np.pi / 2, size)) ** 2)[:, None]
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
    ramp = (np.sin(np.linspace(0, np.pi / 2, size)) ** 2)[:, None]
    out = x[:-size].copy()
    out[:size] = out[:size] * ramp + x[-size:] * ramp[::-1]
    return out


def sprite(grains: list[np.ndarray], slot: float) -> np.ndarray:
    """1つずつの音を、slot 秒ごとに並べる。ゲームは slot 秒ずつ取り出して鳴らす"""
    size = int(RATE * slot)
    out = np.zeros((size * len(grains), grains[0].shape[1]))
    for i, grain in enumerate(grains):
        grain = grain[:size]
        out[i * size : i * size + len(grain)] = grain
    return out


def save(x: np.ndarray, path: Path, quality: int | None = None, average: int | None = None) -> None:
    """
    mp3 にする。quality（LAME の V0〜V9、小さいほど良い）なら可変ビットレート。
    average（kbps）なら平均のビットレートを決める。雨や空気のようなざらざらした音は、可変にすると上限近くまで使って大きくなる
    """
    channels = x.shape[1]
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    encoder = lameenc.Encoder()
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(channels)
    if average is not None:
        encoder.set_vbr(3)
        encoder.set_vbr_mean_bitrate_kbps(average)
    else:
        encoder.set_vbr(4)
        encoder.set_vbr_quality(quality if quality is not None else 4)
    encoder.set_quality(2)
    data = encoder.encode(pcm.tobytes()) + encoder.flush()
    path.write_bytes(data)
    seconds = len(x) / RATE
    rms = 20 * np.log10(np.sqrt((x**2).mean()) + 1e-9)
    peak = 20 * np.log10(np.abs(x).max() + 1e-9)
    print(f'{path.name:12s} {channels}ch {seconds:6.2f}s  rms {rms:6.1f}dB  peak {peak:5.1f}dB  {len(data) / 1000:6.1f}KB  {len(data) * 8 / seconds / 1000:4.0f}kbps')


# ---------------------------------------------------------------- 1つずつ

# 並べた1つずつの長さ（秒）。sound.ts の SLOTS と同じにする
BUBBLE_SLOT = 0.3
DROP_SLOT = 0.5
LAP_SLOT = 1.4
# 短い音の質（LAME の V 番号。小さいほど良い）と、ずっと鳴らす音（左右あり）の平均ビットレート
SHORT_QUALITY = 4
LOOP_KBPS = 112


def make_swim(src: Path, out: Path) -> None:
    x = band(load(src / 'creek-swimming-hq.wav', False), 180, 16000)
    x = joined(shuffled(x, 0.8, 1.6), 0.12)
    save(peak_to(tame(x, 6, 3), -3), out / 'swim.mp3', SHORT_QUALITY)


def make_bubbles(src: Path, out: Path) -> None:
    x = band(load(src / 'water-bubbling-hq.wav', False), 250, 14000)
    grains = [fade(x[max(0, at - int(RATE * 0.008)) : at + int(RATE * 0.22)], 0.004, 0.08) for at in events(x, 6, -40, 0.12)]
    grains = [peak_to(grain, -3) for grain in grains if len(grain) > RATE * 0.1]
    random.shuffle(grains)
    save(sprite(grains[:14], BUBBLE_SLOT), out / 'bubbles.mp3', SHORT_QUALITY)


# 使わない音の始まり（秒）。この録音には、ボールが硬いものに当たった「コン」「ゴコン」も入っていて、エサが水に落ちる音に
# 聞こえない（ユーザー）。見分け方：水の「ぽちゃ」は当たった直後に音の高さが上がる（泡が縮む）か、短いしぶき。
# 「コン」は 300〜450Hz あたりの澄んだ音が、高さを変えずに（または下がりながら）鳴り続ける。
# 2.54・17.55・20.45 は低い澄んだ音、12.66・16.05 は高さが下がる・変わらない澄んだ音、9.59 は小さな「ピッ」。
# 8.76（実際に切り出していたのは 9.02 あたり）は、高い成分の多い短い音で数字ではしぶきに見えたが、聞くと「コン」だった（ユーザー）
DROP_SKIP = (2.54, 8.76, 9.59, 12.66, 16.05, 17.55, 20.45)


def make_drops(src: Path, out: Path) -> None:
    x = band(load(src / 'through-ball-on-the-water-hq.wav', False), 200, 16000)
    grains = []
    found = events(x, 12, -45, 0.2)
    for index, at in enumerate(found):
        if any(abs(at / RATE - skip) < 0.05 for skip in DROP_SKIP):
            continue
        # 次の音が来る手前で切る（2つの音が続けて入ると「ぽちゃ…ゴコン」のように聞こえる）
        until = found[index + 1] - int(RATE * 0.02) if index + 1 < len(found) else len(x)
        # 小さな音のすぐあとに本当の「ぽちゃ」が来ることがある。いちばん大きいところの少し手前から切り出す
        # （始まりから切ると、タップしてから 0.1〜0.3秒遅れて鳴ってしまう）
        head = x[at : min(until, at + int(RATE * 0.35)), 0]
        at += max(0, int(np.argmax(np.abs(head))) - int(RATE * 0.015))
        grain = x[max(0, at - int(RATE * 0.005)) : min(until, at + int(RATE * 0.45))]
        if len(grain) < RATE * 0.12:
            continue
        # 小さすぎる音（しずくのはね返り）は入れない
        if 20 * np.log10(np.abs(grain).max() + 1e-9) < -42:
            continue
        grains.append(peak_to(fade(grain, 0.004, min(0.2, len(grain) / RATE / 3)), -3))
    random.shuffle(grains)
    save(sprite(grains, DROP_SLOT), out / 'drops.mp3', SHORT_QUALITY)


def make_splash(src: Path, out: Path) -> None:
    x = band(load(src / 'water-splash-hq.wav', False), 120, 16000)
    at = events(x, 12, -40, 1)[0]
    grain = x[max(0, at - int(RATE * 0.015)) : at + int(RATE * 3)]
    save(peak_to(fade(grain, 0.004, 1.4), -3), out / 'splash.mp3', SHORT_QUALITY)


def make_laps(src: Path, out: Path) -> None:
    # 高い成分を落として、海の波のざぶんではなく、池の岸のちゃぷに近づける
    x = band(load(src / 'waves-sfx-hq.wav', False), 200, 3500)
    grains = []
    for at in events(x, 7, -40, 1.5):
        grain = x[max(0, at - int(RATE * 0.15)) : at + int(RATE * (LAP_SLOT - 0.15))]
        if len(grain) < RATE * (LAP_SLOT - 0.1):
            continue
        grains.append(peak_to(fade(tame(grain, 4, 2), 0.08, 0.7), -3))
    random.shuffle(grains)
    save(sprite(grains[:10], LAP_SLOT), out / 'laps.mp3', SHORT_QUALITY)


def make_air(src: Path, out: Path) -> None:
    x = band(load(src / 'pond-hq.wav', True), 200, 16000)
    x = tame(x, 5, 3)
    x = looped(joined(shuffled(x[: RATE * 16], 1.5, 3), 0.3), 0.6)
    save(limit(rms_to(x, -20), -1), out / 'air.mp3', average=LOOP_KBPS)


def make_frogs(src: Path, out: Path) -> None:
    x = tame(band(load(src / 'frogs-hq.wav', True), 400, 12000), 8, 2)
    # 18〜20秒あたりの静かなところは使わない
    x = np.concatenate([x[: RATE * 17], x[RATE * 21 :]])
    x = looped(joined(shuffled(x[: RATE * 20], 1.5, 3), 0.25), 0.5)
    save(limit(rms_to(x, -20), -1), out / 'frogs.mp3', average=LOOP_KBPS)


def make_rain(src: Path, out: Path) -> None:
    # 近くの大きな雨粒は数ミリ秒の「ぱちっ」で、平均より30dB近く大きい。ゆるく押さえてから、リミッターで山だけ下げる
    x = tame(band(load(src / 'rain-hq.wav', True), 300, 16000), 6, 3)
    # 30秒の録音のくり返しなので、そのうち20秒ぶんだけ使う（ざらざらした音なので、くり返しても気づきにくい）
    x = looped(joined(shuffled(x[: RATE * 20], 1.5, 3), 0.25), 0.5)
    save(limit(rms_to(x, -20), -3), out / 'rain.mp3', average=LOOP_KBPS)


def main(source: str, target: str) -> None:
    src = Path(source)
    out = Path(target)
    out.mkdir(parents=True, exist_ok=True)
    global random
    for index, make in enumerate([make_swim, make_bubbles, make_drops, make_splash, make_laps, make_air, make_frogs, make_rain]):
        random = np.random.default_rng([SEED, index])
        make(src, out)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
