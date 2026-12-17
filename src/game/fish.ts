import { angleDifference, clamp, distance, type Point } from './geometry'
import type { KoiPattern } from './koiPattern'
import { between, type Random } from './random'

/** 背骨の点の数。0番が鼻先、最後が尾びれの付け根 */
export const SPINE_POINTS = 10

export interface Fish {
  id: number
  /** 鼻先の位置 */
  x: number
  y: number
  /** 泳いでいる向き（ラジアン） */
  heading: number
  /** 速さ（px/秒） */
  speed: number
  /** 鼻先から尾びれの付け根までの長さ（px）。尾びれはこの外に描く */
  length: number
  /** 体の形。毎ステップ、向き・曲がり・尾の振りから組み立て直す */
  spine: Point[]
  /** 尾を振る波の位相 */
  swimPhase: number
  /** 尾を振る強さ。加速するときに強く、惰性で進むときは弱い（0〜1.2くらい） */
  beat: number
  /** 向きが変わる速さ（ラジアン/秒）。いきなり曲がりはじめたり止まったりしないよう、なめらかに変わる */
  turnSpeed: number
  /** 曲がっているぶんの体の曲がり（頭から尾までの合計、ラジアン）。正なら左回り */
  bend: number
  /** 尾びれの、尾の付け根に対する角度。尾の振りに遅れてしなる（ばねのように動く） */
  tailFin: number
  tailFinSpeed: number
  /** 前のステップの、尾の付け根の向き。尾びれのしなりを求めるのに使う */
  peduncle: number
  /** 深さ（0：水面〜1：池の底近く）。深いほど水の色に沈んで見える */
  depth: number
  /** いま目指している深さ。ときどき気ままに変える */
  depthGoal: number
  /** 次に航跡の波紋を出すまでの秒数（水面近くを泳ぐとき） */
  wake: number
  /** 次に泳ぐ音のきっかけを出すまでの秒数 */
  stroke: number
  /** ぶらぶら泳ぐときの、向きの揺らぎ */
  wanderAngle: number
  /** エサに気づくまでの秒数。個体ごとに違うので、寄ってくる順番がばらける */
  reaction: number
  /** 追いかけているエサの id */
  targetId: number | null
  /** 口の開き（0：閉じている〜1：いっぱいに開いて突き出している） */
  mouth: number
  /** 食べてからの余韻。1 から 0 へ減る。そのあいだ口をもぐもぐさせ、えらぶたを動かす */
  gulp: number
  eaten: number
  pattern: KoiPattern
  /** はじめからいる鯉。この鯉は帰らない。エサにつられてあとから来た鯉は false */
  resident: boolean
  /** 池の外から入ってくる途中か、外へ帰っていく途中なら、その行き先。ふだんは null */
  travel: Travel | null
}

/**
 * 池の外との行き来。arriving は外から入ってくるところで、池の内側に入りきったら終わる。
 * leaving は岸の外へ帰っていくところ。帰る途中でもエサに気づいたら、引き返してくる
 */
export interface Travel {
  kind: 'arriving' | 'leaving'
  x: number
  y: number
}

export interface Pellet {
  id: number
  x: number
  y: number
  /** 水に浮いてからの秒数。葉の上に乗っているあいだは進まない（水を吸わないので沈まない） */
  age: number
  /** 睡蓮の葉の上に乗っているとき、その葉の上での位置。乗っているあいだは魚が食べられない */
  rest: PadRest | null
}

/** 食べられなかったエサは、この秒数で沈んで消える */
export const PELLET_LIFE = 30
/** エサが水を吸いはじめるまでの秒数と、沈みはじめるまでの秒数 */
const SOAK_START = 8
const SINK_START = 18

/** エサの深さ。0 が水面、1 で底に着いて見えなくなる。水を吸って重くなるほど速く沈む */
export function pelletDepth(pellet: Pellet): number {
  const t = clamp((pellet.age - SINK_START) / (PELLET_LIFE - SINK_START), 0, 1)
  return t * t
}

/** エサがどれだけ水を吸ったか（0〜1）。吸うほど色が濃くなる */
export function pelletSoak(pellet: Pellet): number {
  return clamp((pellet.age - SOAK_START) / (SINK_START - SOAK_START), 0, 1)
}

/** 葉の上のエサ。位置と速さは葉といっしょに回る座標（葉の中心が原点）で持つ */
export interface PadRest {
  padId: number
  u: number
  v: number
  vu: number
  vv: number
  /** 葉に乗ってからの秒数 */
  time: number
  /** 前のステップの葉の速さ。葉が急に動いたとき、エサが慣性で取り残されて転がるのに使う */
  padVx: number
  padVy: number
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
/** 向きを変えるときの回転の中心。鼻先から体長のこの割合だけ後ろ（重心のあたり）で回る */
const PIVOT = 0.3
/** 口を開けはじめる、エサまでの距離（体長に対する倍率） */
const MOUTH_REACH = 0.45
/** 口が開いているとき、エサを吸い寄せる距離（体長に対する倍率） */
const SUCTION_REACH = 0.28

export function createFish(
  id: number,
  start: Point,
  heading: number,
  length: number,
  pattern: KoiPattern,
  random: Random,
): Fish {
  const fish: Fish = {
    id,
    x: start.x,
    y: start.y,
    heading,
    speed: length * CRUISE_SPEED,
    length,
    spine: Array.from({ length: SPINE_POINTS }, () => ({ x: start.x, y: start.y })),
    swimPhase: between(random, 0, Math.PI * 2),
    beat: 0.5,
    turnSpeed: 0,
    bend: 0,
    tailFin: 0,
    tailFinSpeed: 0,
    peduncle: heading + Math.PI,
    depth: between(random, 0.35, 0.85),
    depthGoal: between(random, 0.35, 0.85),
    wake: 0,
    stroke: between(random, 0.5, 4),
    wanderAngle: 0,
    reaction: between(random, 0.15, 0.7),
    targetId: null,
    mouth: 0,
    gulp: 0,
    eaten: 0,
    pattern,
    resident: true,
    travel: null,
  }
  poseSpine(fish)
  return fish
}

/**
 * 1ステップぶん泳がせる。向かいたい方向をいくつかの力の足し合わせで決め（ステアリング）、
 * そこへ曲がれる角度の上限つきで向きを変える。いきなり向きが変わらないのが、生き物らしさになる。
 * エサが近づくと口を開けて吸い込み、食べたエサを返す。
 */
export function stepFish(fish: Fish, around: Surroundings, random: Random, seconds: number): Pellet | null {
  const target = chooseTarget(fish, around)

  let wantX = Math.cos(fish.heading)
  let wantY = Math.sin(fish.heading)

  fish.wanderAngle = clamp(fish.wanderAngle + (random() - 0.5) * WANDER_JITTER * seconds, -1, 1)
  wantX += Math.cos(fish.heading + fish.wanderAngle) * 0.8
  wantY += Math.sin(fish.heading + fish.wanderAngle) * 0.8

  // 帰る途中でもエサに気づいたら、引き返してくる（エサへはふだんどおり寄っていく。行き先は池の真ん中にしておき、
  // 岸ぎわのエサを行き先にして、岸の外で回り続けないようにする）
  if (target && fish.travel?.kind === 'leaving') fish.travel = { kind: 'arriving', x: around.width / 2, y: around.height / 2 }
  // 池の外との行き来の途中は、岸から押し戻されず、行き先へ向かう
  if (fish.travel) {
    const gap = distance(fish, fish.travel)
    if (gap > 0) {
      wantX += ((fish.travel.x - fish.x) / gap) * 2.5
      wantY += ((fish.travel.y - fish.y) / gap) * 2.5
    }
  } else {
    const [edgeX, edgeY] = awayFromEdges(fish, around)
    wantX += edgeX
    wantY += edgeY
  }
  const [apartX, apartY] = awayFromOthers(fish, around.fish)
  wantX += apartX
  wantY += apartY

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

  // 向きを変える速さにも慣性がある。目指す向きに近づくと回るのをゆるめ、急には止まらない
  const before = fish.heading
  const wantTurnSpeed = clamp(angleDifference(fish.heading, Math.atan2(wantY, wantX)) * 3, -turnRate, turnRate)
  const turnAcceleration = turnRate * 5 * seconds
  fish.turnSpeed += clamp(wantTurnSpeed - fish.turnSpeed, -turnAcceleration, turnAcceleration)
  fish.heading += fish.turnSpeed * seconds
  // 鼻先ではなく重心のあたりを中心に回る。鼻先を中心に回すと、尾が振り子のように大きく振れてしまう
  const pivot = fish.length * PIVOT
  fish.x += (Math.cos(fish.heading) - Math.cos(before)) * pivot
  fish.y += (Math.sin(fish.heading) - Math.sin(before)) * pivot

  // 速くなろうとしているときは尾を強く振り、ゆるめるときは振らずに惰性で進む
  const accelerating = (wantSpeed - fish.speed) / fish.length
  const wantBeat = accelerating < -0.08 ? 0.12 : clamp(0.3 + (fish.speed / fish.length) * 0.6 + accelerating * 1.5, 0.2, 1.2)
  fish.beat += (wantBeat - fish.beat) * Math.min(1, seconds * 3)
  fish.speed += (wantSpeed - fish.speed) * Math.min(1, seconds * 2.5)

  fish.x += Math.cos(fish.heading) * fish.speed * seconds
  fish.y += Math.sin(fish.heading) * fish.speed * seconds
  if (!fish.travel) {
    fish.x = clamp(fish.x, 0, around.width)
    fish.y = clamp(fish.y, 0, around.height)
  } else if (fish.travel.kind === 'arriving' && isWellInside(fish, around)) {
    // 入りきったら、ふだんどおり池の中を泳ぐ
    fish.travel = null
  }

  // 曲がっているあいだは、通ってきた弧に沿うように体を曲げる。遅いときに急に向きを変えると、C の字に曲がる
  const wantBend = clamp((fish.turnSpeed / Math.max(fish.speed / fish.length, 0.35)) * 0.75, -MAX_TURN_BEND, MAX_TURN_BEND)
  fish.bend += (wantBend - fish.bend) * Math.min(1, seconds * 5)

  // 尾を振る速さは泳ぐ速さに比例する（1回振るごとに体長の 0.7 倍ほど進む）
  fish.swimPhase += seconds * Math.PI * 2 * (0.45 + (fish.speed / fish.length) * 1.0)
  poseSpine(fish)
  swingTailFin(fish, seconds)
  dive(fish, target, random, seconds)

  return feed(fish, target, seconds)
}

/** 尾びれは尾の付け根の動きに遅れてしなる。付け根が回る速さの逆向きへ倒れようとするばねとして動かす */
function swingTailFin(fish: Fish, seconds: number): void {
  const tail = fish.spine[SPINE_POINTS - 1]
  const beforeTail = fish.spine[SPINE_POINTS - 2]
  if (!tail || !beforeTail) return
  const peduncle = Math.atan2(tail.y - beforeTail.y, tail.x - beforeTail.x)
  const rotating = angleDifference(fish.peduncle, peduncle) / seconds
  fish.peduncle = peduncle
  const want = clamp(-rotating * 0.09, -0.6, 0.6)
  // 固有の速さ 14 rad/s、減衰比 0.7 のばね
  const stiffness = 14 * 14
  const damping = 2 * 0.7 * 14
  fish.tailFinSpeed += (stiffness * (want - fish.tailFin) - damping * fish.tailFinSpeed) * seconds
  fish.tailFin = clamp(fish.tailFin + fish.tailFinSpeed * seconds, -0.7, 0.7)
}

/** 深さを変える。エサを追うときはエサの深さ（ふつうは水面）へ上がり、ふだんはときどき気ままに深さを変える */
function dive(fish: Fish, target: Pellet | undefined, random: Random, seconds: number): void {
  if (random() < seconds / 7) fish.depthGoal = between(random, 0.3, 0.95)
  let want = fish.depthGoal
  if (target) {
    const food = target.rest ? 0 : pelletDepth(target)
    want = distance(fish, target) < fish.length * 2.5 ? food : Math.min(want, Math.max(0.3, food))
  }
  else if (fish.gulp > 0) want = 0
  const rate = (want < fish.depth ? 0.8 : 0.25) * seconds
  fish.depth = clamp(fish.depth + clamp(want - fish.depth, -rate, rate), 0, 1)
}

/** 口の開け閉めと、エサを吸い込んで食べるところ */
function feed(fish: Fish, target: Pellet | undefined, seconds: number): Pellet | null {
  const gap = target ? distance(fish, target) : Infinity
  // エサと同じくらいの深さにいるか。沈みかけのエサは、水の中で食べる
  const level = target ? Math.abs(fish.depth - (target.rest ? 0 : pelletDepth(target))) < 0.25 : false
  let wantMouth = 0
  if (target?.rest && gap < fish.length * MOUTH_REACH && level) {
    // 葉の上のエサには口が届かない。葉の裏をぱくぱくつついて、揺らして落とそうとする
    wantMouth = 0.35 + 0.35 * Math.sin(fish.swimPhase * 2.5)
  } else if (target && gap < fish.length * MOUTH_REACH && level) {
    wantMouth = 1
  } else if (fish.gulp > 0) {
    // 食べたあと、もぐもぐと2回ほど小さく口を動かす
    wantMouth = 0.32 * Math.max(0, Math.sin((1 - fish.gulp) * Math.PI * 5 - 1.2))
  }
  fish.mouth += (wantMouth - fish.mouth) * Math.min(1, seconds * (wantMouth > fish.mouth ? 12 : 9))
  fish.gulp = Math.max(0, fish.gulp - seconds * 0.8)

  if (!target || target.rest) return null
  // 口が開いていると、近くのエサが水ごと口へ吸い寄せられる
  if (fish.mouth > 0.5 && gap < fish.length * SUCTION_REACH && gap > 0) {
    const pull = Math.min(gap, fish.length * 1.4 * fish.mouth * seconds)
    target.x += ((fish.x - target.x) / gap) * pull
    target.y += ((fish.y - target.y) / gap) * pull
  }
  if (fish.mouth > 0.6 && distance(fish, target) < fish.length * 0.1 + 2) {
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
    // 葉の上のエサは水に浮いていないので age が進まない。葉に乗ってからの時間で気づく
    const seen = pellet.rest ? pellet.rest.time : pellet.age
    if (seen < fish.reaction) continue
    const gap = distance(fish, pellet)
    if (gap < nearestGap) {
      nearest = pellet
      nearestGap = gap
    }
  }
  fish.targetId = nearest?.id ?? null
  return nearest
}

/** 体が岸から十分に内側に入ったか。入ってくる鯉は、ここまで来たらふだんの泳ぎに戻る */
function isWellInside(fish: Fish, around: Surroundings): boolean {
  const margin = Math.min(fish.length * 0.9, around.width / 3, around.height / 3)
  return fish.x > margin && fish.x < around.width - margin && fish.y > margin && fish.y < around.height - margin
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

/** 曲がるときの体の曲がりの上限（頭から尾までの合計、ラジアン）。およそ 65° */
const MAX_TURN_BEND = 1.15
/** 尾の付け根での、尾の振れ幅（体長に対する割合）。beat が 1 のとき */
const TAIL_SWING = 0.085
/** 体をつたう波の長さ（体長に対する割合）。鯉は体長くらいの長さの波が1つ乗る */
const WAVELENGTH = 1.1

/**
 * 背骨の関節1つが曲がれる角度（ラジアン）の上限。尾の付け根の関節がこの値で、頭に近い関節ほど小さい。
 * 魚の頭は硬く、曲がるのは体の後ろ半分。全部の関節を同じだけ曲げると、骨のないミミズのようになる
 */
export const MAX_BEND = 0.24

/** i 番目の関節（1〜SPINE_POINTS-1）が曲がれる角度の上限 */
export function jointLimit(i: number): number {
  const s = i / (SPINE_POINTS - 1)
  return MAX_BEND * (0.15 + 0.85 * s * s)
}

/**
 * 鼻先の位置と向きから、背骨を組み立てる。体の各所の向きは次の2つの足し合わせ。
 * - 曲がり（bend）：尾に近いほど大きく効く
 * - 尾を振る波：頭ではほとんど振れず、尾に近いほど大きく振れる波が、頭から尾へつたわる
 * 通ってきた道をなぞるのではなく毎回組み立てるので、体はヘビのように道筋をたどらない。
 */
export function poseSpine(fish: Fish): void {
  const last = SPINE_POINTS - 1
  const segment = fish.length / last
  const swing = TAIL_SWING * fish.beat
  const k = (Math.PI * 2) / WAVELENGTH

  let point = { x: fish.x, y: fish.y }
  setSpinePoint(fish, 0, point)
  // 体節の向きを、まっすぐ後ろ（heading + π）からのずれで表す
  let relative = 0
  for (let i = 1; i <= last; i++) {
    const s = (i - 0.5) / last
    const turnPart = -fish.bend * s ** 1.6
    // 横への振れ y(s) = A(s)·sin(k·s − 位相)、A(s) = swing·(0.12 + 0.88·s²)。その傾きを体節の向きにする
    const amplitude = swing * (0.12 + 0.88 * s * s)
    const slope = swing * 1.76 * s * Math.sin(k * s - fish.swimPhase) + amplitude * k * Math.cos(k * s - fish.swimPhase)
    const want = turnPart + Math.atan(slope)
    relative += clamp(want - relative, -jointLimit(i), jointLimit(i))
    const direction = fish.heading + Math.PI + relative
    point = { x: point.x + Math.cos(direction) * segment, y: point.y + Math.sin(direction) * segment }
    setSpinePoint(fish, i, point)
  }
}

function setSpinePoint(fish: Fish, i: number, at: Point): void {
  const point = fish.spine[i]
  if (point) {
    point.x = at.x
    point.y = at.y
  } else {
    fish.spine[i] = { ...at }
  }
}
