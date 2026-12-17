import { createVisits, noteMeal, stepVisits, type Visits } from './visitors'
import { createFish, PELLET_LIFE, pelletDepth, pelletSoak, stepFish, type Fish, type Pellet } from './fish'
import {
  createLeaves,
  createLilyPads,
  makeBubbles,
  padAt,
  restOnPad,
  rollOnPad,
  settleLilyPads,
  splash,
  stepBubbles,
  stepLeaves,
  stepLilyPads,
  type Bubble,
  type Leaf,
  type LilyPad,
} from './floaters'
import { clamp } from './geometry'
import { createKoiPattern } from './koiPattern'
import { between, createRandom, type Random } from './random'
import { createWeather, rainStrength, stepWeather, windAt, type Weather } from './weather'

export interface Ripple {
  x: number
  y: number
  age: number
  /** 消えるまでの秒数 */
  life: number
  /** 広がりきったときの半径（px） */
  radius: number
  /** 輪の数。エサが落ちたときは1〜3重 */
  rings: number
  /** 輪と輪のあいだの時間差（秒）。外の輪が先に広がり、内の輪が遅れて追いかける */
  gap: number
  /** 濃さ（1 がいちばん濃い）。航跡の波紋は薄い */
  strength: number
  /** 縦横の比（1 で真円）と傾き。水面の揺れで、きれいな円にはならない */
  aspect: number
  tilt: number
  /** はね上がった水しぶきの粒の数と、その散らばり方を決める値 */
  drops: number
  seed: number
}

/** 1重で真円の、ふつうの波紋 */
function plainRipple(x: number, y: number, life: number, radius: number, strength: number): Ripple {
  return { x, y, age: 0, life, radius, rings: 1, gap: 0, strength, aspect: 1, tilt: 0, drops: 0, seed: 0 }
}

/**
 * 池で起きた、音を鳴らすきっかけになること。view が毎フレーム取り出して音にする。
 * drop：エサが水に落ちた／land：エサが睡蓮の葉に乗った／plop：葉の上のエサが水に落ちた／eat：鯉が食べた／
 * bubble：鯉のえらから泡が出た／swim：鯉がひとかきした（strength が強さ）／touch：はじめるときに水面に触れた
 */
export interface PondEvent {
  kind: 'drop' | 'land' | 'plop' | 'eat' | 'bubble' | 'swim' | 'touch'
  x: number
  y: number
  /** swim の強さ（0〜1）。速く泳ぐ・急に曲がるほど強く、深いほど弱い */
  strength?: number
}

/** 取り出されないまま溜まるイベントの上限。テストのように誰も取り出さないときに、際限なく増えないように */
const MAX_EVENTS = 32

function emit(pond: Pond, event: PondEvent): void {
  if (pond.events.length >= MAX_EVENTS) pond.events.shift()
  pond.events.push(event)
}

/** 溜まったイベントを取り出して空にする */
export function takeEvents(pond: Pond): PondEvent[] {
  const events = pond.events
  pond.events = []
  return events
}

export interface Pond {
  width: number
  height: number
  fish: Fish[]
  pellets: Pellet[]
  ripples: Ripple[]
  bubbles: Bubble[]
  pads: LilyPad[]
  leaves: Leaf[]
  weather: Weather
  /** エサにつられて来る鯉・放っておくと帰る鯉（src/game/visitors.ts） */
  visits: Visits
  events: PondEvent[]
  /** 池ができてからの秒数 */
  time: number
  nextId: number
}

/** 水面に浮いていられるエサの数。段階2でエサ袋ができたら、そちらで数を絞る */
export const MAX_PELLETS = 40
export { PELLET_LIFE, pelletDepth, pelletSoak }

export interface PondOptions {
  width: number
  height: number
  random: Random
  koiCount?: number
  /** 睡蓮の葉と落ち葉を浮かべるか。テストで魚だけを見たいときに外す */
  floaters?: boolean
}

export function createPond({ width, height, random, koiCount = 3, floaters = true }: PondOptions): Pond {
  const pond: Pond = {
    width,
    height,
    fish: [],
    pellets: [],
    ripples: [],
    bubbles: [],
    pads: [],
    leaves: [],
    weather: { kind: 'calm', time: 0, length: Infinity, windAngle: 0 },
    visits: createVisits(),
    events: [],
    time: 0,
    nextId: 1,
  }
  const length = koiLength(width, height)
  const nextId = () => pond.nextId++
  if (floaters) {
    pond.pads = createLilyPads(width, height, length, random, nextId)
    settleLilyPads(pond.pads, 0)
    pond.leaves = createLeaves(width, height, length, random, nextId)
  }
  for (let i = 0; i < koiCount; i++) {
    const start = {
      x: between(random, width * 0.2, width * 0.8),
      y: between(random, height * 0.2, height * 0.8),
    }
    pond.fish.push(
      createFish(pond.nextId++, start, between(random, 0, Math.PI * 2), length * between(random, 0.85, 1.1), createKoiPattern(random), random),
    )
  }
  pond.weather = createWeather(random)
  return pond
}

/** 鯉の体長。池（画面）の短い辺に合わせて、スマホでも PC でも同じくらいの見え方にする */
export function koiLength(width: number, height: number): number {
  return clamp(Math.min(width, height) * 0.24, 70, 170)
}

/** エサを1粒落とす。池の外なら内側へ寄せる。浮いているエサが多すぎるときは落とさず null */
export function dropFood(pond: Pond, x: number, y: number): Pellet | null {
  if (pond.pellets.length >= MAX_PELLETS) return null
  const pellet: Pellet = {
    id: pond.nextId++,
    x: clamp(x, 0, pond.width),
    y: clamp(y, 0, pond.height),
    age: 0,
    rest: null,
  }
  pond.pellets.push(pellet)
  const pad = padAt(pond.pads, pellet.x, pellet.y)
  if (pad) {
    // 睡蓮の葉の上に落ちた。水には落ちないので波紋は出ず、葉が少し揺れるだけ
    restOnPad(pellet, pad)
    splash([pad], [], pellet.x, pellet.y, 10, 4)
    emit(pond, { kind: 'land', x: pellet.x, y: pellet.y })
    return pellet
  }
  emit(pond, { kind: 'drop', x: pellet.x, y: pellet.y })
  pond.ripples.push(dropRipple(pellet))
  splash(pond.pads, pond.leaves, pellet.x, pellet.y, 45, 8)
  return pellet
}

/**
 * はじめるときに、指先でそっと水面に触れる。エサは落とさず、大きくゆっくりした波紋が広がり、近くの葉が少し揺れる
 */
export function touchWater(pond: Pond, x: number, y: number): void {
  const at = { x: clamp(x, 0, pond.width), y: clamp(y, 0, pond.height) }
  const radius = koiLength(pond.width, pond.height) * 1.4
  pond.ripples.push({ ...plainRipple(at.x, at.y, 3.2, radius, 0.85), rings: 3, gap: 0.45 })
  splash(pond.pads, pond.leaves, at.x, at.y, radius * 0.8, 5)
  emit(pond, { kind: 'touch', x: at.x, y: at.y })
}

export function stepPond(pond: Pond, random: Random, seconds: number): void {
  pond.time += seconds
  stepWeather(pond.weather, random, seconds)
  const wind = windAt(pond.weather, pond.time, koiLength(pond.width, pond.height))
  rain(pond, random, seconds)

  for (const pellet of pond.pellets) {
    if (pellet.rest) continue
    pellet.age += seconds
    // 水面でゆっくり漂う。沈みはじめると、水面の流れから離れて動かなくなる
    const floating = 1 - pelletDepth(pellet)
    // 風が吹くと、浮いているエサも風下へ流される
    pellet.x = clamp(pellet.x + (Math.sin(pond.time * 0.6 + pellet.id) * 3 + wind.x * 0.3) * seconds * floating, 0, pond.width)
    pellet.y = clamp(pellet.y + (Math.cos(pond.time * 0.5 + pellet.id * 1.7) * 3 + wind.y * 0.3) * seconds * floating, 0, pond.height)
    // 浮いているエサは葉の下にもぐりこまない。葉の縁で止まる（沈んだエサは葉の下をくぐれる）
    if (floating < 0.97) continue
    for (const pad of pond.pads) {
      const gap = Math.hypot(pellet.x - pad.x, pellet.y - pad.y)
      const edge = pad.radius * 1.03
      if (gap >= edge) continue
      const out = gap > 0 ? { x: (pellet.x - pad.x) / gap, y: (pellet.y - pad.y) / gap } : { x: 1, y: 0 }
      pellet.x = pad.x + out.x * edge
      pellet.y = pad.y + out.y * edge
    }
  }
  pond.pellets = pond.pellets.filter((pellet) => pellet.age < PELLET_LIFE)

  for (const ripple of pond.ripples) ripple.age += seconds
  pond.ripples = pond.ripples.filter((ripple) => ripple.age < ripple.life)
  pond.bubbles = stepBubbles(pond.bubbles, seconds)
  stepLilyPads(pond.pads, pond.fish, pond.time, seconds, wind)
  stepLeaves(pond.leaves, pond.fish, pond.width, pond.height, seconds, wind)
  stepFoodOnPads(pond, seconds)

  for (const fish of pond.fish) {
    const eaten = stepFish(fish, pond, random, seconds)
    makeWake(pond, fish, seconds)
    makeStroke(pond, fish, random, seconds)
    // ときどき、えらから泡がこぼれる
    if (random() < seconds / 9) {
      pond.bubbles.push(...makeBubbles(fish.x, fish.y, 1 + Math.floor(random() * 2), fish.length * 0.05, random))
      emit(pond, { kind: 'bubble', x: fish.x, y: fish.y })
    }
    if (!eaten) continue
    noteMeal(pond.visits)
    pond.pellets = pond.pellets.filter((pellet) => pellet.id !== eaten.id)
    emit(pond, { kind: 'eat', x: fish.x, y: fish.y })
    pond.ripples.push(plainRipple(fish.x, fish.y, 0.9, fish.length * 0.18, 0.8))
    pond.bubbles.push(...makeBubbles(fish.x, fish.y, 4 + Math.floor(random() * 4), fish.length * 0.08, random))
    // 水面で口を開けて吸いこむので、まわりの水が動いて、近くの葉が揺れる
    splash(pond.pads, pond.leaves, fish.x, fish.y, fish.length * 0.9, 26)
  }

  const length = koiLength(pond.width, pond.height)
  const visits = stepVisits(pond.visits, pond.fish, pond, length, () => pond.nextId++, random, seconds)
  pond.fish = visits.fish
  if (visits.arrived) pond.fish.push(visits.arrived)
}

/**
 * 雨粒を降らせる。水面に落ちると小さな波紋になり、葉に当たると葉が少し揺れる。
 * 降る量は池の広さに比例するが、広い画面でも波紋だらけにならないよう上限がある
 */
function rain(pond: Pond, random: Random, seconds: number): void {
  const strength = rainStrength(pond.weather)
  if (strength === 0) return
  const perSecond = strength * Math.min(45, (pond.width * pond.height) / 7000)
  if (random() >= perSecond * seconds) return
  const x = random() * pond.width
  const y = random() * pond.height
  const pad = padAt(pond.pads, x, y)
  if (pad) {
    splash([pad], [], x, y, 6, 1.5)
    return
  }
  pond.ripples.push({
    ...plainRipple(x, y, between(random, 0.8, 1.2), between(random, 9, 20), between(random, 0.7, 1)),
    rings: random() < 0.3 ? 2 : 1,
    gap: 0.12,
    aspect: between(random, 0.9, 1),
    tilt: random() * Math.PI,
  })
}

/** 葉の上のエサを転がし、縁から落ちたら水に浮かべる */
function stepFoodOnPads(pond: Pond, seconds: number): void {
  for (const pellet of pond.pellets) {
    const rest = pellet.rest
    if (!rest) continue
    const pad = pond.pads.find((one) => one.id === rest.padId)
    if (!pad) {
      pellet.rest = null
      continue
    }
    if (!rollOnPad(pellet, pad, pond.fish, seconds)) continue
    // 縁から水へ落ちる。葉のすぐ外に、ぽちゃんと小さな波紋
    pellet.rest = null
    const out = Math.hypot(pellet.x - pad.x, pellet.y - pad.y) || 1
    pellet.x = clamp(pad.x + ((pellet.x - pad.x) / out) * pad.radius * 1.06, 0, pond.width)
    pellet.y = clamp(pad.y + ((pellet.y - pad.y) / out) * pad.radius * 1.06, 0, pond.height)
    pond.ripples.push(plainRipple(pellet.x, pellet.y, 1, 18, 0.8))
    splash(pond.pads, pond.leaves, pellet.x, pellet.y, 30, 5)
    emit(pond, { kind: 'plop', x: pellet.x, y: pellet.y })
  }
}

/**
 * エサが落ちたときの波紋。毎回、大きさ・輪の数・広がる速さ・形・しぶきが少しずつ違う。
 * ばらつきはエサの id と位置から決めるので、同じ落とし方なら同じ波紋になる（テストで再現できる）
 */
function dropRipple(pellet: Pellet): Ripple {
  const vary = createRandom(Math.imul(pellet.id, 2654435761) ^ Math.round(pellet.x * 31 + pellet.y * 17))
  const rings = 1 + Math.floor(vary() * 3)
  return {
    x: pellet.x,
    y: pellet.y,
    age: 0,
    life: between(vary, 1.1, 1.8),
    radius: between(vary, 24, 44),
    rings,
    gap: between(vary, 0.12, 0.3),
    strength: between(vary, 0.75, 1),
    aspect: between(vary, 0.86, 1),
    tilt: vary() * Math.PI,
    drops: Math.floor(between(vary, 2, 7)),
    seed: vary() * 1000,
  }
}

/** 水面近くを泳ぐと、鼻先から小さな波紋が続いて、航跡になる */
function makeWake(pond: Pond, fish: Fish, seconds: number): void {
  fish.wake -= seconds
  if (fish.depth > 0.18 || fish.speed < fish.length * 0.3 || fish.wake > 0) return
  fish.wake = 0.26
  const strength = 0.35 * (1 - fish.depth / 0.18)
  pond.ripples.push(plainRipple(fish.x, fish.y, 1.1, fish.length * 0.2, strength))
}

/**
 * 鯉の泳ぐ音のきっかけ。尾を強く振る（速くなろうとする・エサを追う）か、急に曲がると、ひとかきごとに強い音。
 * ぶらぶら泳いでいるときも、ときどき小さな音を出す（ユーザー「魚の動きに対して音が少ない」）
 */
function makeStroke(pond: Pond, fish: Fish, random: Random, seconds: number): void {
  fish.stroke -= seconds
  if (fish.stroke > 0) return
  const turning = Math.abs(fish.turnSpeed)
  // ぶらぶら泳ぐときも 1.1 ラジアン/秒までは曲がるので、それより速く曲がるときだけを「急に曲がる」とする
  const vigorous = fish.beat > 0.6 || turning > 1.5
  const effort = clamp((fish.beat - 0.3) / 0.8 + Math.max(0, turning - 1.1) * 0.2, 0.15, 1)
  fish.stroke = vigorous ? between(random, 0.6, 1.2) : between(random, 2.5, 6)
  const strength = (vigorous ? effort : effort * 0.6) * (1 - fish.depth * 0.6)
  emit(pond, { kind: 'swim', x: fish.x, y: fish.y, strength })
}

/** 画面の大きさが変わったとき。池の外に出たものは内側へ寄せる */
export function resizePond(pond: Pond, width: number, height: number): void {
  const oldWidth = pond.width
  const oldHeight = pond.height
  pond.width = width
  pond.height = height
  for (const fish of pond.fish) {
    // 池の外との行き来の途中の鯉は、岸の外にいてよい
    if (fish.travel) continue
    fish.x = clamp(fish.x, 0, width)
    fish.y = clamp(fish.y, 0, height)
  }
  for (const pellet of pond.pellets) {
    pellet.x = clamp(pellet.x, 0, width)
    pellet.y = clamp(pellet.y, 0, height)
  }
  for (const leaf of pond.leaves) {
    leaf.x = clamp(leaf.x, 0, width)
    leaf.y = clamp(leaf.y, 0, height)
  }
  // 睡蓮の葉は、池の大きさに対する位置を保つ
  for (const pad of pond.pads) {
    pad.anchorX = (pad.anchorX / Math.max(1, oldWidth)) * width
    pad.anchorY = (pad.anchorY / Math.max(1, oldHeight)) * height
  }
}
