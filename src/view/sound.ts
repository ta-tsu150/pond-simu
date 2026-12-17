import type { PondEvent } from '../game/pond'
import swimUrl from '../assets/sounds/swim.mp3'

/**
 * 池の音。ほとんどは Web Audio で合成する。鯉が泳ぐ音だけは、合成では水の中の感じが出なかったので、
 * 録音（Pixabay の効果音を加工した src/assets/sounds/swim.mp3、scripts/make-swim-sound.py）の切れ端を鳴らす。
 * - きっかけの音：エサが落ちる・葉に乗る・葉から落ちる・鯉が食べる・えらの泡・水面近くを泳ぐ鯉
 * - 環境音：ときどき岸に水が当たる「ちゃぷ…」、ときどきの泡、ごく小さなそよ風、ときどき葉のさわさわ。
 *   雨と風が来たときは、雨の音と強い風の音が重なる。
 *   ずっと鳴らすざーっという水の音は、風や波のように聞こえてしまったのでやめた（ユーザー「サァーササァーという音が大きい」）
 * ブラウザは、人が画面に触れるまで音を出させないので、最初のタップ（unlock）で鳴らせるようにする
 */
export interface PondSound {
  /** タップやキー入力のたびに呼ぶ。最初の1回で音を出せるようにする */
  unlock(): void
  /** 池で起きたことを音にする。x は池の幅に対する位置で、左右に振り分ける */
  play(event: PondEvent, width: number): void
  /** 毎フレーム呼ぶ。雨と風の強さ（0〜1）に合わせて環境音を変え、ときどきの泡や葉の音を鳴らす */
  update(weather: { rain: number; wind: number }): void
  setMuted(muted: boolean): void
  /** タブが見えなくなったら止め、戻ったら再開する */
  setHidden(hidden: boolean): void
  dispose(): void
}

/** 同じ瞬間に重ねて鳴らす数の上限。連打したときにうるさくならないように */
const MAX_VOICES_PER_MOMENT = 5
const MOMENT_SECONDS = 0.12

interface Beds {
  /** そよ風。風が来ると強く、高くなる */
  breeze: GainNode
  breezeFilter: BiquadFilterNode
  rain: GainNode
}

export function createSound(muted: boolean): PondSound {
  let audio: AudioContext | null = null
  let master: GainNode | null = null
  let noise: AudioBuffer | null = null
  let beds: Beds | null = null
  let isMuted = muted
  let hidden = false
  let momentStart = 0
  let voices = 0
  let nextBubble = 0
  let nextLap = 0
  let nextRustle = 0
  /** 鯉が泳ぐ音の録音。はじめるタップのあとで読みこむ。読みこむまでは鳴らさない */
  let swim: AudioBuffer | null = null
  let nextSwim = 0

  const shouldRun = () => !isMuted && !hidden
  const running = () => audio !== null && audio.state === 'running' && shouldRun()
  /**
   * きっかけの音を鳴らしてよいか。作ったばかりの音は、ブラウザが鳴らす準備（resume）を終えるまで少し待たされる。
   * そのあいだに予約した音は、準備が終わったところで鳴るので、はじめるタップの音を取りこぼさない
   */
  const playable = () => audio !== null && audio.state !== 'closed' && shouldRun()
  const sync = () => {
    if (!audio) return
    if (shouldRun()) void audio.resume()
    else void audio.suspend()
  }

  const unlock = () => {
    if (audio) {
      if (shouldRun() && audio.state !== 'running') void audio.resume()
      return
    }
    if (isMuted) return
    preferAmbient()
    audio = new AudioContext()
    // はじめるタップの音がすぐ聞こえるよう、全体の大きさは最初から上げておく。
    // 環境音のほうは、それぞれ 0 からゆっくり上がる（いきなり大きく聞こえない）
    master = audio.createGain()
    master.gain.value = 0.8
    master.connect(audio.destination)
    noise = createNoise(audio)
    beds = createBeds(audio, master, noise)
    nextBubble = audio.currentTime + 1.5
    nextLap = audio.currentTime + 0.8
    nextRustle = audio.currentTime + 6
    loadSwim(audio)
    sync()
  }

  /** 泳ぐ音を読みこむ。池が見えるまでの早さに響かないよう、はじめるタップのあとに読む。失敗したら鳴らさないだけ */
  const loadSwim = (context: AudioContext) => {
    fetch(swimUrl)
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .then(
        (buffer) => {
          swim = buffer
        },
        () => undefined,
      )
  }

  /** 一度にたくさん鳴りそうなときは、間引く */
  const takeVoice = (now: number): boolean => {
    if (now - momentStart > MOMENT_SECONDS) {
      momentStart = now
      voices = 0
    }
    voices += 1
    return voices <= MAX_VOICES_PER_MOMENT
  }

  return {
    unlock,
    play(event, width) {
      if (!audio || !master || !noise || !playable()) return
      const now = audio.currentTime
      const pan = width > 0 ? (event.x / width) * 2 - 1 : 0
      const vary = 0.9 + Math.random() * 0.2
      // 鯉の気配の音は小さく、まれに。エサの音の邪魔をしない
      if (event.kind === 'bubble') {
        const out = panned(audio, master, pan)
        const count = 1 + Math.floor(Math.random() * 3)
        for (let i = 0; i < count; i++) bloop(audio, out, now + i * (0.04 + Math.random() * 0.06), 900 + Math.random() * 700, 1.7, 0.045, 0.025)
        return
      }
      // 鯉が水面近くを泳ぐ音。録音のどこか1〜2秒を、高さを少し変えて鳴らす。続けて鳴らさず、ときどきにする。
      // 大きさは、山で約 -27〜-37dB（岸のちゃぷより少し小さい）、続くところで約 -45〜-51dB
      if (event.kind === 'wake') {
        if (!swim || now < nextSwim) return
        const length = 1 + Math.random() * 1.2
        playSlice(audio, panned(audio, master, pan * 0.7), swim, now, length, 0.9 + Math.random() * 0.2, 0.2 + Math.random() * 0.08)
        nextSwim = now + length + 1.5 + Math.random() * 4
        return
      }
      if (!takeVoice(now)) return
      const out = panned(audio, master, pan)
      if (event.kind === 'touch') {
        // はじめるときの「ぽちゃん…」。深めの音に、澄んだ高い響きが少し遅れて重なる
        bloop(audio, out, now, 330, 1.7, 0.32, 0.26)
        bloop(audio, out, now + 0.09, 760, 1.4, 0.5, 0.05)
        bloop(audio, out, now + 0.22, 1140, 1.3, 0.6, 0.025)
        splashNoise(audio, out, noise, now, 1600, 0.08, 0.05)
        return
      }
      if (event.kind === 'drop') {
        bloop(audio, out, now, 620 * vary, 2.1, 0.16, 0.32)
        splashNoise(audio, out, noise, now, 2600, 0.05, 0.07)
      } else if (event.kind === 'plop') {
        bloop(audio, out, now, 900 * vary, 1.8, 0.11, 0.2)
      } else if (event.kind === 'land') {
        splashNoise(audio, out, noise, now, 900 * vary, 0.06, 0.12)
      } else {
        // 水面で口を閉じる「ちゅぽっ」。低く落ちる音と、小さな吸いこみの音
        bloop(audio, out, now, 240 * vary, 0.5, 0.09, 0.3)
        bloop(audio, out, now + 0.05, 520 * vary, 1.6, 0.06, 0.12)
      }
    },
    update({ rain, wind }) {
      if (!audio || !beds || !master || !noise || !running()) return
      const now = audio.currentTime
      // ときどき、岸に水が当たる「ちゃぷ…ちゃぷ」。1〜3回続けて当たり、2〜7秒あける。
      // 岸の音なので、左右のどちらかに寄せる
      if (now >= nextLap) {
        nextLap = now + 2 + Math.random() * 5
        const out = panned(audio, master, (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.6))
        const count = 1 + Math.floor(Math.random() * 3)
        let at = now
        for (let i = 0; i < count; i++) {
          lapSplash(audio, out, noise, at, (1 - i * 0.25) * (0.7 + Math.random() * 0.3))
          at += 0.22 + Math.random() * 0.3
        }
      }
      // そよ風。ゆっくり吹いたり止んだりする。風が来ると少し強く高くなる。
      // 主役は池の水の音なので、風はごく小さなおまけにする（ユーザーの希望）
      const breeze = 0.55 + 0.3 * Math.sin(now * 0.13) + 0.15 * Math.sin(now * 0.31 + 2)
      // スマホのスピーカーは低い音がほとんど出ないので、低すぎない高さまで残す
      beds.breeze.gain.setTargetAtTime(0.015 * breeze + wind * 0.025, now, 0.5)
      beds.breezeFilter.frequency.setTargetAtTime(480 + breeze * 260 + wind * 500, now, 0.5)
      beds.rain.gain.setTargetAtTime(rain * 0.1, now, 0.5)

      // ときどき、水の中から泡が上がってくる「ぽこっ」
      if (now >= nextBubble) {
        nextBubble = now + 0.8 + Math.random() * 3.5
        const out = panned(audio, master, Math.random() * 2 - 1)
        const twice = Math.random() < 0.3
        bloop(audio, out, now, 320 + Math.random() * 520, 1.6 + Math.random() * 0.8, 0.07, 0.03 + Math.random() * 0.02)
        if (twice) bloop(audio, out, now + 0.09 + Math.random() * 0.1, 500 + Math.random() * 500, 1.8, 0.05, 0.02)
      }
      // ときどき、岸の草や葉がそよいで「さわさわ」。風が強いほど多い
      if (now >= nextRustle) {
        nextRustle = now + (10 + Math.random() * 20) / (1 + wind * 2)
        rustle(audio, panned(audio, master, Math.random() * 2 - 1), noise, now, 0.3 + wind * 0.3)
      }
      // 雨の日は、ときどき近くでぽつんと雨粒の音
      if (rain > 0 && Math.random() < rain * 0.12) {
        bloop(audio, panned(audio, master, Math.random() * 2 - 1), now, 1400 + Math.random() * 1200, 1.5, 0.05, 0.035)
      }
    },
    setMuted(next) {
      isMuted = next
      if (!next) unlock()
      sync()
    },
    setHidden(next) {
      hidden = next
      sync()
    },
    dispose() {
      void audio?.close()
      audio = null
    },
  }
}

/** iPhone のマナーモード（消音スイッチ）のときは鳴らさない。対応していないブラウザでは何もしない */
function preferAmbient(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'ambient'
}

/** 2秒ぶんのホワイトノイズ。水・風・雨・しぶきの元にする */
function createNoise(audio: AudioContext): AudioBuffer {
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/** ずっと鳴らしておく音。強さに合わせて音量だけ変える */
function createBeds(audio: AudioContext, master: GainNode, noise: AudioBuffer): Beds {
  // 同じノイズを使い回すので、鳴らしはじめる位置をずらして、似た音が重ならないようにする
  const loop = () => {
    const source = audio.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.start(0, Math.random() * 2)
    return source
  }
  const gain = (value: number) => {
    const node = audio.createGain()
    node.gain.value = value
    return node
  }
  const filter = (type: BiquadFilterType, frequency: number, q: number) => {
    const node = audio.createBiquadFilter()
    node.type = type
    node.frequency.value = frequency
    node.Q.value = q
    return node
  }
  // 水の中のこもった音。ごく低く小さく（無音にならない程度）。スマホではほとんど聞こえない
  const murmur = gain(0)
  murmur.gain.setTargetAtTime(0.05, audio.currentTime, 1)
  loop().connect(filter('lowpass', 180, 0.7)).connect(murmur).connect(master)
  // 風：低い音だけを残した、ごうっという音
  const breeze = gain(0)
  const breezeFilter = filter('lowpass', 600, 0.6)
  loop().connect(breezeFilter).connect(breeze).connect(master)
  // 雨：高めの音を残した、さあっという音
  const rain = gain(0)
  loop().connect(filter('bandpass', 3200, 0.5)).connect(rain).connect(master)
  return { breeze, breezeFilter, rain }
}

/** 左右に振り分ける出口。pan は -1（左）〜 1（右）。広がりすぎないよう弱める */
function panned(audio: AudioContext, master: GainNode, pan: number): AudioNode {
  if (typeof audio.createStereoPanner !== 'function') return master
  const panner = audio.createStereoPanner()
  panner.pan.value = Math.max(-1, Math.min(1, pan)) * 0.6
  panner.connect(master)
  return panner
}

/**
 * 水の「ぽちゃん」。水に入った空気の泡が震える音で、音の高さが急に上がりながら消える。
 * rise は高さが何倍になるか（1 より小さいと下がる）
 */
function bloop(audio: AudioContext, out: AudioNode, at: number, frequency: number, rise: number, length: number, volume: number): void {
  const tone = audio.createOscillator()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(frequency, at)
  tone.frequency.exponentialRampToValueAtTime(frequency * rise, at + length * 0.7)
  const gain = audio.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  tone.connect(gain).connect(out)
  tone.start(at)
  tone.stop(at + length + 0.02)
}

/** しぶきや、葉に当たる「ぽすっ」。ノイズを短く切って、ある高さのまわりだけ残す */
function splashNoise(audio: AudioContext, out: AudioNode, noise: AudioBuffer, at: number, frequency: number, length: number, volume: number): void {
  const source = audio.createBufferSource()
  source.buffer = noise
  const filter = audio.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = 1.2
  const gain = audio.createGain()
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(filter).connect(gain).connect(out)
  source.start(at, Math.random() * 1.5)
  source.stop(at + length + 0.02)
}

/**
 * 岸に水が当たる「ちゃぷ」。短いしぶきの音（中くらいの高さのノイズ、すぐ消える）と、
 * 水がくぼむ低めの「ぽ」を重ねる。size は 0〜1 の当たる強さ
 */
function lapSplash(audio: AudioContext, out: AudioNode, noise: AudioBuffer, at: number, size: number): void {
  const source = audio.createBufferSource()
  source.buffer = noise
  const filter = audio.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(1100 + Math.random() * 700, at)
  filter.frequency.exponentialRampToValueAtTime(700, at + 0.16)
  filter.Q.value = 1.4
  const gain = audio.createGain()
  const length = 0.12 + Math.random() * 0.08
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.1 * size, at + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(filter).connect(gain).connect(out)
  source.start(at, Math.random() * 1.8)
  source.stop(at + length + 0.02)
  bloop(audio, out, at + 0.01, 260 + Math.random() * 120, 1.5, 0.09, 0.07 * size)
}

/** 録音のどこか length 秒を、ゆっくり大きくして、ゆっくり消しながら鳴らす。rate で高さ（と速さ）を少し変える */
function playSlice(audio: AudioContext, out: AudioNode, buffer: AudioBuffer, at: number, length: number, rate: number, volume: number): void {
  const source = audio.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = rate
  const gain = audio.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + length * 0.3)
  gain.gain.setValueAtTime(volume, at + length * 0.55)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(gain).connect(out)
  const room = Math.max(0, buffer.duration - length * rate)
  source.start(at, Math.random() * room)
  source.stop(at + length + 0.02)
}

/** 草や葉がそよぐ「さわさわ」。高い音のノイズを、細かく途切れさせながら1秒ほど鳴らす */
function rustle(audio: AudioContext, out: AudioNode, noise: AudioBuffer, at: number, strength: number): void {
  const filter = audio.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 4200 + Math.random() * 1800
  filter.Q.value = 0.7
  filter.connect(out)
  const length = 0.8 + Math.random() * 0.8
  const grains = 8 + Math.floor(Math.random() * 10)
  for (let i = 0; i < grains; i++) {
    // 真ん中あたりで強く、はじめと終わりは弱い
    const t = Math.random()
    const start = at + t * length
    const swell = Math.sin(t * Math.PI)
    const grain = 0.03 + Math.random() * 0.05
    const source = audio.createBufferSource()
    source.buffer = noise
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.05 * swell * strength * (0.5 + Math.random() * 0.5)), start + grain * 0.3)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + grain)
    source.connect(gain).connect(filter)
    source.start(start, Math.random() * 1.8)
    source.stop(start + grain + 0.02)
  }
}
