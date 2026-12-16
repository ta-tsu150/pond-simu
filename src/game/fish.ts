import { angleDifference, clamp, distance, type Point } from './geometry'
import type { KoiPattern } from './koiPattern'
import { between, type Random } from './random'

/** 背骨の点の数。頭（0番）のあとを残りの点が一定の間隔でついていき、曲がると体がしなる */
export const SPINE_POINTS = 10

export interface Fish {
  id: number
  /** 頭の位置 */
  x: number
  y: number
  /** 向き（ラジアン） */
  heading: number
  /** 速さ（px/秒） */
  speed: number
  /** 体長（px） */
  length: number
  spine: Point[]
  /** 体をくねらせる波の位相。描画で使う */
  swimPhase: number
  /** ぶらぶら泳ぐときの、向きの揺らぎ */
  wanderAngle: number
  /** エサに気づくまでの秒数。個体ごとに違うので、寄ってくる順番がばらける */
  reaction: number
  /** 追いかけているエサの id */
  targetId: number | null
  /** 食べた直後の口の動き。1 から 0 へ減る */
  gulp: number
  eaten: number
  pattern: KoiPattern
}

export interface Pellet {
  id: number
  x: number
  y: number
  /** 落ちてからの秒数 */
  age: number
}

/** 魚が動くために見るもの。池（Pond）はこれを満たす */
export interface Surroundings {
  width: number
  height: number
  fish: Fish[]
  pellets: Pellet[]
}

/** ふだんの速さと、エサを追うときの速さ（体長に対する倍率）。画面が小さいと魚も小さくなるので、速さも体長で決める */
const CRUISE_SPEED = 0.32
const CHASE_SPEED = 1.15
/** 1秒に曲がれる角度（ラジアン） */
const CRUISE_TURN = 1.1
const CHASE_TURN = 3.4
/** 向きの揺らぎの強さ */
const WANDER_JITTER = 9

export function createFish(
  id: number,
  start: Point,
  heading: number,
  length: number,
  pattern: KoiPattern,
  random: Random,
): Fish {
  const segment = length / (SPINE_POINTS - 1)
  const spine = Array.from({ length: SPINE_POINTS }, (_, i) => ({
    x: start.x - Math.cos(heading) * segment * i,
    y: start.y - Math.sin(heading) * segment * i,
  }))
  return {
    id,
    x: start.x,
    y: start.y,
    heading,
    speed: length * CRUISE_SPEED,
    length,
    spine,
    swimPhase: between(random, 0, Math.PI * 2),
    wanderAngle: 0,
    reaction: between(random, 0.15, 0.7),
    targetId: null,
    gulp: 0,
    eaten: 0,
    pattern,
  }
}

/**
 * 1ステップぶん泳がせる。向かいたい方向をいくつかの力の足し合わせで決め（ステアリング）、
 * そこへ曲がれる角度の上限つきで向きを変える。いきなり向きが変わらないのが、生き物らしさになる。
 * 届いたエサは食べて、食べたエサを返す。
 */
export function stepFish(fish: Fish, around: Surroundings, random: Random, seconds: number): Pellet | null {
  const target = chooseTarget(fish, around)

  let wantX = Math.cos(fish.heading)
  let wantY = Math.sin(fish.heading)

  fish.wanderAngle = clamp(fish.wanderAngle + (random() - 0.5) * WANDER_JITTER * seconds, -1, 1)
  wantX += Math.cos(fish.heading + fish.wanderAngle) * 0.8
  wantY += Math.sin(fish.heading + fish.wanderAngle) * 0.8

  const [edgeX, edgeY] = awayFromEdges(fish, around)
  const [apartX, apartY] = awayFromOthers(fish, around.fish)
  wantX += edgeX + apartX
  wantY += edgeY + apartY

  let wantSpeed = fish.length * CRUISE_SPEED
  let turnRate = CRUISE_TURN
  if (target) {
    const gap = distance(fish, target)
    if (gap > 0) {
      wantX += ((target.x - fish.x) / gap) * 4
      wantY += ((target.y - fish.y) / gap) * 4
    }
    // 近づいたら速度を落とす。落とさないと、エサの周りを回り続けてしまう
    wantSpeed = fish.length * CHASE_SPEED * clamp(gap / (fish.length * 0.6), 0.3, 1)
    turnRate = CHASE_TURN
  }
  // 食べた直後は少しのあいだゆっくりになる
  wantSpeed *= 1 - fish.gulp * 0.6

  const turn = angleDifference(fish.heading, Math.atan2(wantY, wantX))
  fish.heading += clamp(turn, -turnRate * seconds, turnRate * seconds)
  fish.speed += (wantSpeed - fish.speed) * Math.min(1, seconds * 2.5)

  fish.x = clamp(fish.x + Math.cos(fish.heading) * fish.speed * seconds, 0, around.width)
  fish.y = clamp(fish.y + Math.sin(fish.heading) * fish.speed * seconds, 0, around.height)
  followSpine(fish)

  fish.swimPhase += seconds * (3 + (fish.speed / fish.length) * 5)
  fish.gulp = Math.max(0, fish.gulp - seconds * 1.5)

  if (target && distance(fish, target) < fish.length * 0.14 + 3) {
    fish.targetId = null
    fish.gulp = 1
    fish.eaten += 1
    return target
  }
  return null
}

/** 追っているエサがなくなっていたら、気づいているエサの中からいちばん近いものを選び直す */
function chooseTarget(fish: Fish, around: Surroundings): Pellet | undefined {
  const current = around.pellets.find((pellet) => pellet.id === fish.targetId)
  if (current) return current

  let nearest: Pellet | undefined
  let nearestGap = Infinity
  for (const pellet of around.pellets) {
    if (pellet.age < fish.reaction) continue
    const gap = distance(fish, pellet)
    if (gap < nearestGap) {
      nearest = pellet
      nearestGap = gap
    }
  }
  fish.targetId = nearest?.id ?? null
  return nearest
}

/** 岸に近づくほど強く、池の内側へ押し戻す */
function awayFromEdges(fish: Fish, around: Surroundings): [number, number] {
  const margin = Math.min(fish.length * 0.9, around.width / 3, around.height / 3)
  let x = 0
  let y = 0
  if (fish.x < margin) x += ((margin - fish.x) / margin) * 3
  if (fish.x > around.width - margin) x -= ((fish.x - (around.width - margin)) / margin) * 3
  if (fish.y < margin) y += ((margin - fish.y) / margin) * 3
  if (fish.y > around.height - margin) y -= ((fish.y - (around.height - margin)) / margin) * 3
  return [x, y]
}

/** ほかの魚と頭がぶつかりそうなら離れる。エサの取り合いで重なりすぎないように */
function awayFromOthers(fish: Fish, school: Fish[]): [number, number] {
  let x = 0
  let y = 0
  for (const other of school) {
    if (other === fish) continue
    const room = (fish.length + other.length) * 0.3
    const gap = distance(fish, other)
    if (gap > 0 && gap < room) {
      const push = ((room - gap) / room) * 2
      x += ((fish.x - other.x) / gap) * push
      y += ((fish.y - other.y) / gap) * push
    }
  }
  return [x, y]
}

/**
 * 背骨の関節1つが曲がれる角度（ラジアン）。これがないと、急に向きを変えたときに体が輪のように丸まってしまう。
 * 関節は9つなので、頭から尾までで最大およそ 115° 曲がる
 */
export const MAX_BEND = 0.22

/** 背骨の各点を、一つ前の点から体節の長さだけ離れた位置へ引っぱる。曲がりすぎる関節は戻す */
function followSpine(fish: Fish): void {
  const segment = fish.length / (SPINE_POINTS - 1)
  const head = fish.spine[0]
  if (!head) return
  head.x = fish.x
  head.y = fish.y
  // 一つ前の体節の向き（後ろ向き）。頭の後ろは、泳いでいる向きの真後ろが基準
  let previous = fish.heading + Math.PI
  for (let i = 1; i < fish.spine.length; i++) {
    const ahead = fish.spine[i - 1]
    const point = fish.spine[i]
    if (!ahead || !point) continue
    const pulled = Math.atan2(point.y - ahead.y, point.x - ahead.x)
    const direction = previous + clamp(angleDifference(previous, pulled), -MAX_BEND, MAX_BEND)
    point.x = ahead.x + Math.cos(direction) * segment
    point.y = ahead.y + Math.sin(direction) * segment
    previous = direction
  }
}
