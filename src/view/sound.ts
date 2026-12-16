import type { PondEvent } from '../game/pond'

/**
 * 池の音。すべて Web Audio で合成する（音の素材は持ち込まない）。
 * ブラウザは、人が画面に触れるまで音を出させないので、最初のタップ（unlock）で鳴らせるようにする
 */
export interface PondSound {
  /** タップやキー入力のたびに呼ぶ。最初の1回で音を出せるようにする */
  unlock(): void
  /** 池で起きたことを音にする。x は池の幅に対する位置で、左右に振り分ける */
  play(event: PondEvent, width: number): void
  /** 雨と風の強さ（0〜1）。毎フレーム呼んでよい */
  setWeather(rain: number, wind: number): void
  setMuted(muted: boolean): void
  /** タブが見えなくなったら止め、戻ったら再開する */
  setHidden(hidden: boolean): void
  dispose(): void
}

/** 同じ瞬間に重ねて鳴らす数の上限。連打したときにうるさくならないように */
const MAX_VOICES_PER_MOMENT = 5
const MOMENT_SECONDS = 0.12

interface Beds {
  rain: GainNode
  wind: GainNode
  windFilter: BiquadFilterNode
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

  const shouldRun = () => !isMuted && !hidden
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
    master = audio.createGain()
    master.gain.value = 0.8
    master.connect(audio.destination)
    noise = createNoise(audio)
    beds = createBeds(audio, master, noise)
    sync()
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
      if (!audio || !master || !noise || !shouldRun() || audio.state !== 'running') return
      const now = audio.currentTime
      if (!takeVoice(now)) return
      const out = panned(audio, master, width > 0 ? (event.x / width) * 2 - 1 : 0)
      const vary = 0.9 + Math.random() * 0.2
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
    setWeather(rain, wind) {
      if (!audio || !beds || !master || !noise) return
      const now = audio.currentTime
      beds.rain.gain.setTargetAtTime(rain * 0.05, now, 0.5)
      beds.wind.gain.setTargetAtTime(wind * 0.09, now, 0.4)
      // 風が強いほど、ごうっという音が高くなる
      beds.windFilter.frequency.setTargetAtTime(220 + wind * 380, now, 0.4)
      // 雨の日は、ときどき近くでぽつんと雨粒の音
      if (rain > 0 && shouldRun() && Math.random() < rain * 0.12) {
        const out = panned(audio, master, Math.random() * 2 - 1)
        bloop(audio, out, now, 1400 + Math.random() * 1200, 1.5, 0.05, 0.035)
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

/** 2秒ぶんのホワイトノイズ。雨・風・しぶきの元にする */
function createNoise(audio: AudioContext): AudioBuffer {
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/** 雨と風の音。ずっと鳴らしておき、強さに合わせて音量だけ変える（ふだんは 0） */
function createBeds(audio: AudioContext, master: GainNode, noise: AudioBuffer): Beds {
  const loop = () => {
    const source = audio.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.start()
    return source
  }
  // 雨：高めの音を残した、さあっという音
  const rain = audio.createGain()
  rain.gain.value = 0
  const rainFilter = audio.createBiquadFilter()
  rainFilter.type = 'bandpass'
  rainFilter.frequency.value = 3200
  rainFilter.Q.value = 0.5
  loop().connect(rainFilter).connect(rain).connect(master)
  // 風：低い音だけを残した、ごうっという音
  const wind = audio.createGain()
  wind.gain.value = 0
  const windFilter = audio.createBiquadFilter()
  windFilter.type = 'lowpass'
  windFilter.frequency.value = 300
  windFilter.Q.value = 2
  loop().connect(windFilter).connect(wind).connect(master)
  return { rain, wind, windFilter }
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
