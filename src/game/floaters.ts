import type { Fish, Pellet } from './fish'
import { clamp, distance } from './geometry'
import { between, type Random } from './random'

/** 水面に浮かぶ睡蓮の葉。岸の近くにかたまって浮かび、魚はその下をくぐる */
export interface LilyPad {
  id: number
  x: number
  y: number
  /** ゆらゆら揺れる中心。押されても、ばねのようにここへ戻る */
  anchorX: number
  anchorY: number
  vx: number
  vy: number
  /** 回る速さ（ラジアン/秒）。押されると回り、だんだん spin に戻る */
  turn: number
  /** まだ伝わりきっていない押し（速さの変化ぶん）。一度に足すとカクッと動くので、少しずつ速さに移す */
  kickX: number
  kickY: number
  kickTurn: number
  radius: number
  /** 切れ込みの向き */
  angle: number
  spin: number
  /** 花が咲いているか */
  flower: boolean
  /** 葉の色の違い（0〜1） */
  tone: number
}

export type LeafColor = 'red' | 'orange' | 'yellow'

/** 水面に落ちた葉。ゆっくり流され、水面近くを魚が通ると押しのけられる */
export interface Leaf {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  /** 何もなければこの速さで流れる */
  driftX: number
  driftY: number
  /** まだ伝わりきっていない押し */
  kickX: number
  kickY: number
  length: number
  angle: number
  spin: number
  color: LeafColor
}

/** 泡。食べたときや、ときどきえらから出て、水面ではじける */
export interface Bubble {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  radius: number
}

const LEAF_COLORS: readonly [LeafColor, ...LeafColor[]] = ['red', 'orange', 'yellow']

/**
 * 睡蓮の葉を、岸の近くにかたまりで置く。画面の真ん中はエサをやる場所なので空けておく。
 * 大きさは鯉の体長に合わせる
 */
export function createLilyPads(width: number, height: number, koi: number, random: Random, nextId: () => number): LilyPad[] {
  const clusters = width * height > 600_000 ? 2 : 1
  const corners = [
    [0.12, 0.1],
    [0.88, 0.9],
    [0.88, 0.12],
    [0.12, 0.88],
  ] as const
  const start = Math.floor(random() * corners.length)
  const pads: LilyPad[] = []
  for (let c = 0; c < clusters; c++) {
    const [cx, cy] = corners[(start + c * 2) % corners.length] ?? corners[0]
    const centerX = width * cx
    const centerY = height * cy
    const count = 2 + Math.floor(random() * 2)
    for (let i = 0; i < count; i++) {
      const radius = koi * between(random, 0.3, 0.46) * (i === 0 ? 1.15 : 1)
      const around = random() * Math.PI * 2
      const away = i === 0 ? 0 : koi * between(random, 0.5, 0.75)
      const x = clamp(centerX + Math.cos(around) * away, 0, width)
      const y = clamp(centerY + Math.sin(around) * away, 0, height)
      pads.push({
        id: nextId(),
        x,
        y,
        anchorX: x,
        anchorY: y,
        vx: 0,
        vy: 0,
        turn: 0,
        kickX: 0,
        kickY: 0,
        kickTurn: 0,
        radius,
        angle: random() * Math.PI * 2,
        spin: between(random, -0.03, 0.03),
        flower: i === 1,
        tone: random(),
      })
    }
  }
  return pads
}

export function createLeaves(width: number, height: number, koi: number, random: Random, nextId: () => number): Leaf[] {
  const count = width * height > 600_000 ? 3 : 2
  return Array.from({ length: count }, () => {
    const heading = random() * Math.PI * 2
    const speed = between(random, 2.5, 6)
    return {
      id: nextId(),
      x: between(random, width * 0.15, width * 0.85),
      y: between(random, height * 0.15, height * 0.85),
      vx: Math.cos(heading) * speed,
      vy: Math.sin(heading) * speed,
      driftX: Math.cos(heading) * speed,
      driftY: Math.sin(heading) * speed,
      kickX: 0,
      kickY: 0,
      length: koi * between(random, 0.26, 0.36),
      angle: random() * Math.PI * 2,
      spin: between(random, -0.12, 0.12),
      color: LEAF_COLORS[Math.floor(random() * LEAF_COLORS.length)] ?? 'red',
    }
  })
}

/** 押しが速さに伝わるまでの時間（秒）。押しは、およそこの時間をかけて少しずつ速さになる */
const KICK_TIME = 0.25

/** 押しのうち、このステップで速さに移すぶん（割合） */
function kickShare(seconds: number): number {
  return 1 - Math.exp(-seconds / KICK_TIME)
}

/** 睡蓮の葉が、ゆらゆら揺れながら戻ってくる場所 */
function restOf(pad: LilyPad, time: number): { x: number; y: number } {
  return {
    x: pad.anchorX + Math.sin(time * 0.17 + pad.id) * pad.radius * 0.06,
    y: pad.anchorY + Math.cos(time * 0.13 + pad.id * 1.7) * pad.radius * 0.06,
  }
}

/**
 * 睡蓮の葉は、もとの場所のまわりでわずかに揺れ、ゆっくり回る。
 * 水面近くの魚が下をくぐったり、そばで食べたりすると押されて動き、ばねのようにゆっくり戻る。
 * どの力も速さを少しずつ変えるだけにして、葉がカクッと動き出さないようにする
 */
/** 風の速さ（px/秒）。なければ無風 */
export interface Wind {
  x: number
  y: number
}
const STILL: Wind = { x: 0, y: 0 }

export function stepLilyPads(pads: LilyPad[], fish: Fish[], time: number, seconds: number, wind: Wind = STILL): void {
  const share = kickShare(seconds)
  for (const pad of pads) {
    let torque = 0
    for (const one of fish) {
      if (one.depth > 0.3) continue
      const reach = pad.radius + one.length * 0.25
      const gap = distance(one, pad)
      if (gap > 0 && gap < reach) {
        // 大きい葉ほど重く、動きにくい
        const push = (((reach - gap) / reach) * 900 * (1 - one.depth / 0.3) * seconds) / pad.radius
        pad.vx += ((pad.x - one.x) / gap) * push
        pad.vy += ((pad.y - one.y) / gap) * push
        // 葉の中心をはずれたところを押すと、葉は回る。押す向きと中心からのずれの外積で、回る向きと強さが決まる
        const across = Math.cos(one.heading) * (one.y - pad.y) - Math.sin(one.heading) * (one.x - pad.x)
        torque -= (across / pad.radius) * push * 0.03
      }
    }
    pad.turn += torque

    const takeX = pad.kickX * share
    const takeY = pad.kickY * share
    const takeTurn = pad.kickTurn * share
    pad.vx += takeX
    pad.vy += takeY
    pad.turn += takeTurn
    pad.kickX -= takeX
    pad.kickY -= takeY
    pad.kickTurn -= takeTurn

    const rest = restOf(pad, time)
    // ゆるいばねと、水の抵抗。風が吹くと、茎につながったまま風下へ少し流される
    pad.vx += ((rest.x - pad.x) * 2.2 - pad.vx * 2 + wind.x * 0.6) * seconds
    pad.vy += ((rest.y - pad.y) * 2.2 - pad.vy * 2 + wind.y * 0.6) * seconds
    pad.x += pad.vx * seconds
    pad.y += pad.vy * seconds
    pad.turn += (pad.spin - pad.turn) * Math.min(1, seconds * 0.8)
    pad.angle += pad.turn * seconds
  }
}

/** 睡蓮の葉を、揺れの始まりの位置に置く（池を作った直後に、葉が跳ねないように） */
export function settleLilyPads(pads: LilyPad[], time: number): void {
  for (const pad of pads) {
    const rest = restOf(pad, time)
    pad.x = rest.x
    pad.y = rest.y
  }
}

/** 落ち葉は流れにまかせて漂い、岸で向きを変える。水面近くを泳ぐ魚が近くを通ると押しのけられる */
export function stepLeaves(leaves: Leaf[], fish: Fish[], width: number, height: number, seconds: number, wind: Wind = STILL): void {
  const share = kickShare(seconds)
  for (const leaf of leaves) {
    for (const one of fish) {
      if (one.depth > 0.3) continue
      const reach = one.length * 0.35
      const gap = distance(one, leaf)
      if (gap > 0 && gap < reach) {
        const push = ((reach - gap) / reach) * 60 * (1 - one.depth / 0.3) * seconds
        leaf.vx += ((leaf.x - one.x) / gap) * push
        leaf.vy += ((leaf.y - one.y) / gap) * push
        leaf.angle += (push / leaf.length) * 0.5
      }
    }
    const takeX = leaf.kickX * share
    const takeY = leaf.kickY * share
    leaf.vx += takeX
    leaf.vy += takeY
    leaf.kickX -= takeX
    leaf.kickY -= takeY

    // 岸に近づいたら、流れの向きを池の内側へ変える。速さは少しずつそちらへ向かうので、跳ね返ってもカクッとしない
    const margin = leaf.length
    if (leaf.x < margin) leaf.driftX = Math.abs(leaf.driftX)
    if (leaf.x > width - margin) leaf.driftX = -Math.abs(leaf.driftX)
    if (leaf.y < margin) leaf.driftY = Math.abs(leaf.driftY)
    if (leaf.y > height - margin) leaf.driftY = -Math.abs(leaf.driftY)

    // 風に流される。岸の手前まで来たら、それ以上は岸へ押しつけない（画面の外へはみ出さない）
    const towardX = wind.x > 0 ? width - margin - leaf.x : leaf.x - margin
    const towardY = wind.y > 0 ? height - margin - leaf.y : leaf.y - margin
    const blownX = wind.x * clamp(towardX / margin, 0, 1)
    const blownY = wind.y * clamp(towardY / margin, 0, 1)

    // 押されたぶんは水の抵抗でだんだん弱まり、もとの流れに戻る
    const settle = Math.min(1, seconds * 0.6)
    leaf.vx += (leaf.driftX + blownX - leaf.vx) * settle
    leaf.vy += (leaf.driftY + blownY - leaf.vy) * settle
    leaf.x = clamp(leaf.x + leaf.vx * seconds, 0, width)
    leaf.y = clamp(leaf.y + leaf.vy * seconds, 0, height)
    leaf.angle += leaf.spin * seconds
  }
}

/**
 * 水面で何かがはねたとき（エサが落ちた、魚が食べた）に、まわりの葉を外へ押す。
 * reach の内側ほど強く押す。押しはすぐには速さにならず、少しずつ伝わる
 */
export function splash(pads: LilyPad[], leaves: Leaf[], x: number, y: number, reach: number, strength: number): void {
  for (const pad of pads) {
    const gap = Math.hypot(pad.x - x, pad.y - y)
    const edge = Math.max(0, gap - pad.radius)
    if (edge >= reach) continue
    const push = (1 - edge / reach) * strength * (24 / pad.radius)
    const away = gap > 0 ? { x: (pad.x - x) / gap, y: (pad.y - y) / gap } : { x: 1, y: 0 }
    pad.kickX += away.x * push
    pad.kickY += away.y * push
    pad.kickTurn += push * 0.008 * (pad.id % 2 === 0 ? 1 : -1)
  }
  for (const leaf of leaves) {
    const gap = Math.hypot(leaf.x - x, leaf.y - y)
    if (gap >= reach) continue
    const push = (1 - gap / reach) * strength * 1.6
    const away = gap > 0 ? { x: (leaf.x - x) / gap, y: (leaf.y - y) / gap } : { x: 1, y: 0 }
    leaf.kickX += away.x * push
    leaf.kickY += away.y * push
  }
}

/** エサが乗れる、葉の縁からの内側の割合 */
const PAD_LIP = 0.92

/** その場所に睡蓮の葉があれば返す。重なっていれば、上に描かれる（あとの）葉 */
export function padAt(pads: LilyPad[], x: number, y: number): LilyPad | undefined {
  let found: LilyPad | undefined
  for (const pad of pads) {
    if (Math.hypot(x - pad.x, y - pad.y) < pad.radius * PAD_LIP) found = pad
  }
  return found
}

/** エサを葉の上に乗せる */
export function restOnPad(pellet: Pellet, pad: LilyPad): void {
  const dx = pellet.x - pad.x
  const dy = pellet.y - pad.y
  const cos = Math.cos(pad.angle)
  const sin = Math.sin(pad.angle)
  pellet.rest = {
    padId: pad.id,
    u: dx * cos + dy * sin,
    v: -dx * sin + dy * cos,
    vu: 0,
    vv: 0,
    time: 0,
    padVx: pad.vx,
    padVy: pad.vy,
  }
}

/**
 * 葉の上のエサを転がす。転がる理由は3つ。
 * - 水面近くの魚が下から葉をつつくと、鼻先で押し上げられて、エサは魚の泳ぐ向きへ転がる
 * - 葉が急に動くと、エサは慣性で取り残されて、葉の上をすべる
 * - しばらく誰も落とさなければ、葉がわずかに傾いて、いちばん近い縁へゆっくり転がる
 * 縁から出たら水に落ちたとして true を返す（そのあとは、ふつうのエサとして魚が食べられる）
 */
export function rollOnPad(pellet: Pellet, pad: LilyPad, fish: Fish[], seconds: number): boolean {
  const rest = pellet.rest
  if (!rest) return false
  rest.time += seconds

  let ax = 0
  let ay = 0
  for (const one of fish) {
    if (one.depth > 0.3) continue
    const gap = Math.hypot(pellet.x - one.x, pellet.y - one.y)
    const reach = pad.radius * 0.7
    if (gap > reach) continue
    // 鼻先で下から押し上げながら進むので、エサは魚の泳ぐ向きへ転がる。口でつついているときほど強い
    const lift = 110 * (1 - one.depth / 0.3) * (0.5 + 0.5 * one.mouth) * (1 - (gap / reach) * 0.6)
    ax += Math.cos(one.heading) * lift
    ay += Math.sin(one.heading) * lift
  }
  // 葉の加速の逆向きに、取り残される
  ax -= (pad.vx - rest.padVx) / seconds
  ay -= (pad.vy - rest.padVy) / seconds
  rest.padVx = pad.vx
  rest.padVy = pad.vy

  const cos = Math.cos(pad.angle)
  const sin = Math.sin(pad.angle)
  let au = ax * cos + ay * sin
  let av = -ax * sin + ay * cos
  if (rest.time > 10) {
    const out = Math.hypot(rest.u, rest.v)
    au += out > 0.5 ? (rest.u / out) * 14 : 14
    av += out > 0.5 ? (rest.v / out) * 14 : 0
  }
  // 弱い力では、ざらざらした葉の上でエサは動かない
  const force = Math.hypot(au, av)
  const moving = Math.hypot(rest.vu, rest.vv) > 0.5
  if (force > 6 || moving) {
    rest.vu += au * seconds
    rest.vv += av * seconds
  }
  const drag = Math.min(1, seconds * 1.8)
  rest.vu -= rest.vu * drag
  rest.vv -= rest.vv * drag
  rest.u += rest.vu * seconds
  rest.v += rest.vv * seconds

  pellet.x = pad.x + rest.u * cos - rest.v * sin
  pellet.y = pad.y + rest.u * sin + rest.v * cos
  return Math.hypot(rest.u, rest.v) > pad.radius * 0.96
}

/** 泡をいくつか出す */
export function makeBubbles(x: number, y: number, count: number, size: number, random: Random): Bubble[] {
  return Array.from({ length: count }, () => {
    const away = random() * Math.PI * 2
    const speed = between(random, 2, 10)
    return {
      x: x + Math.cos(away) * size * random(),
      y: y + Math.sin(away) * size * random(),
      vx: Math.cos(away) * speed,
      vy: Math.sin(away) * speed,
      age: 0,
      life: between(random, 0.5, 1.8),
      radius: between(random, 1.2, 3.2),
    }
  })
}

export function stepBubbles(bubbles: Bubble[], seconds: number): Bubble[] {
  for (const bubble of bubbles) {
    bubble.age += seconds
    bubble.x += bubble.vx * seconds
    bubble.y += bubble.vy * seconds
    bubble.vx *= 1 - Math.min(1, seconds * 1.5)
    bubble.vy *= 1 - Math.min(1, seconds * 1.5)
  }
  return bubbles.filter((bubble) => bubble.age < bubble.life)
}
