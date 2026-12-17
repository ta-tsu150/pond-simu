"""
鯉が泳ぐ音（src/assets/sounds/swim.mp3）を、Pixabay の効果音から作る。元の音（Docs/sound/creek-swimming.mp3、配信しない）は
ブラウザで WAV に読み解いてから渡す（この PC に mp3 を読める道具がないため）。

作り方：低いゴーという成分（100Hz より下。全体の8割を占めるが、スマホでは鳴らず、水の音でもない）を切り、
高さを 22.05kHz に落とし、0.8〜1.6秒の切れ端に分けて並べ替え、つなぎ目を重ねてなめらかにつなぐ。ゲームはこの中から
ランダムな位置を1〜2秒だけ鳴らす。
大きな水しぶきだけが飛び出さないよう、ゆるく押さえてある。

  python scripts/make-swim-sound.py <読み解いた WAV> <出力 mp3>
  （lameenc が要る。`pip install --target <作業用フォルダ> lameenc` して PYTHONPATH に足す）
"""
import sys
import wave

import lameenc
import numpy as np

RATE = 22050
SEED = 20261217


def main(source: str, target: str) -> None:
    with wave.open(source) as w:
        rate = w.getframerate()
        frames = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, w.getnchannels())
    mono = frames.mean(axis=1) / 32768

    # 周波数の上で、低いゴーと、11kHz より上（22.05kHz にすると表せない）を切る。端はなめらかに
    spectrum = np.fft.rfft(mono)
    freq = np.fft.rfftfreq(len(mono), 1 / rate)
    gain = np.clip((freq - 90) / 90, 0, 1) * np.clip((10500 - freq) / 1000, 0, 1)
    clean = np.fft.irfft(spectrum * gain, len(mono))

    # 高さを落とす（切ったあとなので、間引くだけでよい）
    step = rate / RATE
    at = np.arange(0, len(clean) - 1, step)
    low = np.interp(at, np.arange(len(clean)), clean)

    # 切れ端に分けて、並べ替えてつなぐ
    random = np.random.default_rng(SEED)
    pieces = []
    start = 0
    while start < len(low) - RATE * 0.5:
        size = int(RATE * random.uniform(0.8, 1.6))
        pieces.append(low[start : start + size])
        start += size
    random.shuffle(pieces)
    fade = int(RATE * 0.12)
    ramp = np.sin(np.linspace(0, np.pi / 2, fade)) ** 2
    out = pieces[0].copy()
    for piece in pieces[1:]:
        if len(piece) <= fade * 2:
            continue
        out[-fade:] = out[-fade:] * ramp[::-1] + piece[:fade] * ramp
        out = np.concatenate([out, piece[fade:]])

    # 大きな水しぶきだけが飛び出さないよう、ゆるく押さえる（いつもの大きさより 6dB 上から、1/3 に縮める）
    power = np.convolve(out**2, np.ones(int(RATE * 0.03)) / int(RATE * 0.03), mode='same')
    level = 10 * np.log10(power + 1e-12)
    knee = np.percentile(level, 50) + 6
    reduce = np.where(level > knee, (level - knee) * (1 - 1 / 3), 0)
    # 押さえ方が急に変わらないよう、なだらかにする
    reduce = np.convolve(reduce, np.hanning(int(RATE * 0.08)) / np.hanning(int(RATE * 0.08)).sum(), mode='same')
    out = out * 10 ** (-reduce / 20)

    # 山を -3dB にそろえる
    out *= 10 ** (-3 / 20) / np.abs(out).max()
    pcm = (out * 32767).astype(np.int16)

    encoder = lameenc.Encoder()
    encoder.set_bit_rate(40)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    data = encoder.encode(pcm.tobytes()) + encoder.flush()
    with open(target, 'wb') as file:
        file.write(data)
    rms = 20 * np.log10(np.sqrt((out**2).mean()))
    print(f'{len(out) / RATE:.2f}s, {len(pieces)} pieces, rms {rms:.1f}dB, {len(data)} bytes -> {target}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
