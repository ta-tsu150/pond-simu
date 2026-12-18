import type { PondEvent } from '../game/pond'
import airUrl from '../assets/sounds/air.mp3'
import bubblesUrl from '../assets/sounds/bubbles.mp3'
import dropsUrl from '../assets/sounds/drops.mp3'
import frogsUrl from '../assets/sounds/frogs.mp3'
import lapsUrl from '../assets/sounds/laps.mp3'
import rainUrl from '../assets/sounds/rain.mp3'
import splashUrl from '../assets/sounds/splash.mp3'
import swimUrl from '../assets/sounds/swim.mp3'

/**
 * 池の音。水の音の多くは録音（Pixabay の効果音を scripts/make-sounds.py で加工した src/assets/sounds/*.mp3）を鳴らし、
 * 読みこむまでのあいだや、録音のない音（エサが葉に乗る・食べる・そよ風・さわさわ）は Web Audio で合成する。
 * - きっかけの音：エサが落ちる・葉に乗る・葉から落ちる・鯉が食べる・えらの泡・鯉が泳ぐ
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
  /**
   * 毎フレーム呼ぶ。雨と風の強さ（0〜1）、夜らしさ（0：昼〜1：夜。夕方と明け方はそのあいだ）に合わせて環境音を変え、
   * ときどきの泡や葉の音を鳴らす
   */
  update(surroundings: { rain: number; wind: number; night: number }): void
  setMuted(muted: boolean): void
  /** タブが見えなくなったら止め、戻ったら再開する */
  setHidden(hidden: boolean): void
  dispose(): void
}

/** 同じ瞬間に重ねて鳴らす数の上限。連打したときにうるさくならないように */
const MAX_VOICES_PER_MOMENT = 5
const MOMENT_SECONDS = 0.12

/** 録音の名前と、その場所 */
const CLIP_URLS = {
  swim: swimUrl,
  bubbles: bubblesUrl,
  drops: dropsUrl,
  splash: splashUrl,
  laps: lapsUrl,
  air: airUrl,
  frogs: frogsUrl,
  rain: rainUrl,
} as const
type ClipName = keyof typeof CLIP_URLS
/** すぐ使う短い録音。タイトルが出ているあいだに読んでおく（はじめるタップの「ぽちゃん」に間に合うように） */
const SHORT_CLIPS: readonly ClipName[] = ['splash', 'drops', 'bubbles', 'swim', 'laps']
/**
 * 1つずつの音を並べた録音の、1つぶんの長さ（秒）。scripts/make-sounds.py の *_SLOT と同じ
 */
const SLOTS = { bubbles: 0.3, drops: 0.5, laps: 1.4 } as const
/** ずっと鳴らす録音（輪にしてある）。強さに合わせて音量だけ変える */
type LoopName = 'air' | 'frogs' | 'rain'
/** 鯉が泳ぐ音を、同時にいくつまで重ねるか */
const MAX_SWIMS = 3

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
  /** 読みこんだ録音。読みこむまでは、合成の音で代わりに鳴らす（泳ぐ音は鳴らさない） */
  const clips: Partial<Record<ClipName, AudioBuffer>> = {}
  /**
   * 録音の頭の無音（秒）。mp3 は頭に少し無音が入り、その長さを取り除くかどうかがブラウザで違う。
   * 並べた録音の1つずつの位置がずれないよう、読みこんだときに測って足す
   */
  const leads: Partial<Record<ClipName, number>> = {}
  const loading = new Set<ClipName>()
  const loops: Partial<Record<LoopName, GainNode>> = {}
  /** 並べた録音ごとの、前に鳴らした番号。同じ音が続かないように */
  const lastSlot: Partial<Record<keyof typeof SLOTS, number>> = {}
  /** 鳴っている泳ぐ音が、それぞれ終わる時刻 */
  let swimEnds: number[] = []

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
    for (const name of SHORT_CLIPS) load(name, audio)
    load('air', audio)
    sync()
  }

  /** 録音を読みこむ。失敗したら、合成の音のままにするだけ */
  const load = (name: ClipName, context: BaseAudioContext) => {
    if (clips[name] || loading.has(name)) return
    loading.add(name)
    fetch(CLIP_URLS[name])
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .then(
        (buffer) => {
          leads[name] = leadingSilence(buffer)
          clips[name] = buffer
        },
        () => loading.delete(name),
      )
  }

  /**
   * 短い録音は、タイトルが出ているあいだに読んでおく。池が見えてから少し待ってから読み、見えるまでの早さに響かせない。
   * 音を出す準備（AudioContext）はタップまで作れないので、読み解きには音を出さない OfflineAudioContext を使う
   */
  const prefetch = window.setTimeout(() => {
    if (audio || typeof OfflineAudioContext !== 'function') return
    try {
      // 読み解いた音は、この速さ（サンプリング周波数）に変えられる。低くすると高い音が消えるので、録音と同じ 44.1kHz にする
      const decoder = new OfflineAudioContext(1, 1, 44100)
      for (const name of SHORT_CLIPS) load(name, decoder)
    } catch {
      // 読み解けないブラウザでは、タップのあとに読む
    }
  }, 600)

  /** ずっと鳴らす録音を、読みこめていたら鳴らしはじめる。音量は 0 から */
  const loopOf = (name: LoopName): GainNode | null => {
    const existing = loops[name]
    if (existing) return existing
    const buffer = clips[name]
    if (!audio || !master || !buffer) return null
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const gain = audio.createGain()
    gain.gain.value = 0
    source.connect(gain).connect(master)
    source.start(0, Math.random() * buffer.duration)
    loops[name] = gain
    return gain
  }

  /** 並べた録音から1つ選んで鳴らす。前と同じものは避ける */
  const playSlot = (name: keyof typeof SLOTS, out: AudioNode, at: number, rate: number, volume: number): boolean => {
    const buffer = clips[name]
    if (!audio || !buffer) return false
    const slot = SLOTS[name]
    const count = Math.max(1, Math.floor(buffer.duration / slot + 0.01))
    let index = Math.floor(Math.random() * count)
    if (count > 1 && index === lastSlot[name]) index = (index + 1) % count
    lastSlot[name] = index
    playClip(audio, out, buffer, at, (leads[name] ?? 0) + index * slot, slot, rate, volume)
    return true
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
        const count = 1 + Math.floor(Math.random() * 2)
        for (let i = 0; i < count; i++) {
          const at = now + i * (0.05 + Math.random() * 0.08)
          // 録音の泡は山で約 -34dB
          if (!playSlot('bubbles', out, at, 0.95 + Math.random() * 0.3, 0.05)) bloop(audio, out, at, 900 + Math.random() * 700, 1.7, 0.045, 0.025)
        }
        return
      }
      // 鯉がひとかきする音。録音のどこか1〜2秒を、高さを少し変えて鳴らす。勢いよく泳ぐほど大きく長い。
      // 大きさは、強いときの山で約 -27〜-37dB（岸のちゃぷと同じくらいまで）、ぶらぶら泳ぐときはずっと小さい
      if (event.kind === 'swim') {
        const buffer = clips.swim
        const strength = event.strength ?? 0.5
        swimEnds = swimEnds.filter((end) => end > now)
        if (!buffer || strength < 0.05 || swimEnds.length >= MAX_SWIMS) return
        const length = 0.8 + strength + Math.random() * 0.4
        const rate = 0.9 + Math.random() * 0.2
        playSlice(audio, panned(audio, master, pan * 0.7), buffer, now, length, rate, 0.06 + strength * 0.24)
        swimEnds.push(now + length)
        return
      }
      if (!takeVoice(now)) return
      const out = panned(audio, master, pan)
      if (event.kind === 'touch') {
        // はじめるときの「ぽちゃん…」。水しぶきの録音（山で約 -16dB）に、澄んだ高い響きが少し遅れて重なる
        const splash = clips.splash
        if (splash) {
          const lead = leads.splash ?? 0
          playClip(audio, out, splash, now, lead, splash.duration - lead, 1, 0.38)
        } else {
          bloop(audio, out, now, 330, 1.7, 0.32, 0.26)
          splashNoise(audio, out, noise, now, 1600, 0.08, 0.05)
        }
        bloop(audio, out, now + 0.09, 760, 1.4, 0.5, 0.05)
        bloop(audio, out, now + 0.22, 1140, 1.3, 0.6, 0.025)
        return
      }
      if (event.kind === 'drop') {
        // エサが水に落ちる「ぽちゃ」。録音は山で約 -17dB
        if (!playSlot('drops', out, now, 0.9 + Math.random() * 0.25, 0.33 * vary)) {
          bloop(audio, out, now, 620 * vary, 2.1, 0.16, 0.32)
          splashNoise(audio, out, noise, now, 2600, 0.05, 0.07)
        }
      } else if (event.kind === 'plop') {
        // 葉から転がり落ちる、小さな「ぽちゃ」。高めにして小さく
        if (!playSlot('drops', out, now, 1.15 + Math.random() * 0.2, 0.17 * vary)) bloop(audio, out, now, 900 * vary, 1.8, 0.11, 0.2)
      } else if (event.kind === 'land') {
        splashNoise(audio, out, noise, now, 900 * vary, 0.06, 0.12)
      } else {
        // 水面で口を閉じる「ちゅぽっ」。低く落ちる音と、小さな吸いこみの音
        bloop(audio, out, now, 240 * vary, 0.5, 0.09, 0.3)
        bloop(audio, out, now + 0.05, 520 * vary, 1.6, 0.06, 0.12)
        // 吸いこんだあとにこぼれる泡
        playSlot('bubbles', out, now + 0.06, 1 + Math.random() * 0.3, 0.1)
      }
    },
    update({ rain, wind, night }) {
      if (!audio || !beds || !master || !noise || !running()) return
      const now = audio.currentTime
      // 雨とカエルの録音は、来たときにはじめて読む（来ないこともあるので）
      if (rain > 0) load('rain', audio)
      if (night > 0.02) load('frogs', audio)
      // ときどき、岸に水が当たる「ちゃぷ…ちゃぷ」。2〜7秒あける。岸の音なので、左右のどちらかに寄せる。
      // 録音（寄せる水の音を穏やかにしたもの、山で約 -29dB）があればそれを1つ、なければ合成の音を1〜3回
      if (now >= nextLap) {
        nextLap = now + 2 + Math.random() * 5
        const out = panned(audio, master, (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.6))
        if (!playSlot('laps', out, now, 0.9 + Math.random() * 0.2, 0.09 * (0.7 + Math.random() * 0.3))) {
          const count = 1 + Math.floor(Math.random() * 3)
          let at = now
          for (let i = 0; i < count; i++) {
            lapSplash(audio, out, noise, at, (1 - i * 0.25) * (0.7 + Math.random() * 0.3))
            at += 0.22 + Math.random() * 0.3
          }
        }
      }
      // そよ風。ゆっくり吹いたり止んだりする。風が来ると少し強く高くなる。
      // 主役は池の水の音なので、風はごく小さなおまけにする（ユーザーの希望）
      const breeze = 0.55 + 0.3 * Math.sin(now * 0.13) + 0.15 * Math.sin(now * 0.31 + 2)
      // スマホのスピーカーは低い音がほとんど出ないので、低すぎない高さまで残す
      // 外の空気の録音（約 -51〜-56dB）があれば、そよ風の下地はそちらにして、合成の風は強い風のときだけ足す
      const air = loopOf('air')
      if (air) air.gain.setTargetAtTime(0.04 * breeze + wind * 0.025, now, 0.5)
      beds.breeze.gain.setTargetAtTime((air ? 0 : 0.015 * breeze) + wind * 0.025, now, 0.5)
      beds.breezeFilter.frequency.setTargetAtTime(480 + breeze * 260 + wind * 500, now, 0.5)
      // 雨は録音（本降りで約 -32dB、近い雨粒の山で約 -14dB）。読みこむまでは合成の音
      const rainLoop = loopOf('rain')
      if (rainLoop) rainLoop.gain.setTargetAtTime(rain * 0.4, now, 0.5)
      beds.rain.gain.setTargetAtTime(rainLoop ? 0 : rain * 0.1, now, 0.5)
      // 夕方から夜は、遠くでカエルが鳴く（夜で約 -47dB）。雨のあいだは少し静かに
      const frogs = loopOf('frogs')
      if (frogs) frogs.gain.setTargetAtTime(night * 0.06 * (1 - rain * 0.5), now, 2)

      // ときどき、水の中から泡が上がってくる「ぽこっ」
      if (now >= nextBubble) {
        nextBubble = now + 0.8 + Math.random() * 3.5
        const out = panned(audio, master, Math.random() * 2 - 1)
        const twice = Math.random() < 0.3
        // 録音の泡は山で約 -37dB
        if (playSlot('bubbles', out, now, 0.85 + Math.random() * 0.35, 0.035)) {
          if (twice) playSlot('bubbles', out, now + 0.09 + Math.random() * 0.1, 1 + Math.random() * 0.3, 0.025)
        } else {
          bloop(audio, out, now, 320 + Math.random() * 520, 1.6 + Math.random() * 0.8, 0.07, 0.03 + Math.random() * 0.02)
          if (twice) bloop(audio, out, now + 0.09 + Math.random() * 0.1, 500 + Math.random() * 500, 1.8, 0.05, 0.02)
        }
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
      window.clearTimeout(prefetch)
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

/** 頭の無音の長さ（秒）。はじめて音が出るところの、少し手前まで。0.2秒より長くは見ない */
function leadingSilence(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0)
  const end = Math.min(data.length, Math.floor(buffer.sampleRate * 0.2))
  for (let i = 0; i < end; i++) {
    if (Math.abs(data[i] ?? 0) > 0.0005) return Math.max(0, i - buffer.sampleRate * 0.002) / buffer.sampleRate
  }
  return 0
}

/** 録音の from 秒から length 秒ぶんを、そのまま鳴らす（音の始まりと終わりは録音の側で整えてある） */
function playClip(audio: AudioContext, out: AudioNode, buffer: AudioBuffer, at: number, from: number, length: number, rate: number, volume: number): void {
  const source = audio.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = rate
  const gain = audio.createGain()
  gain.gain.value = volume
  source.connect(gain).connect(out)
  source.start(at, from, length)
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
