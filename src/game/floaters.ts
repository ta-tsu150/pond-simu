import type { Fish } from './fish'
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
      length: koi * between(random, 0.26, 0.36),
      angle: random() * Math.PI * 2,
      spin: between(random, -0.12, 0.12),
      color: LEAF_COLORS[Math.floor(random() * LEAF_COLORS.length)] ?? 'red',
    }
  })
}

/**
 * 睡蓮の葉は、もとの場所のまわりでわずかに揺れ、ゆっくり回る。
 * 水面近くの魚が下をくぐったり、そばで食べたりすると押されて動き、ばねのようにゆっくり戻る
 */
export function stepLilyPads(pads: LilyPad[], fish: Fish[], time: number, seconds: number): void {
  for (const pad of pads) {
    for (const one of fish) {
      if (one.depth > 0.3) continue
      const reach = pad.radius + one.length * 0.25
      const gap = distance(one, pad)
      if (gap > 0 && gap < reach) {
        // 大きい葉ほど重く、動きにくい
        const push = ((reach - gap) / reach) * 900 * (1 - one.depth / 0.3) * seconds / pad.radius
        pad.vx += ((pad.x - one.x) / gap) * push
        pad.vy += ((pad.y - one.y) / gap) * push
        pad.turn += push * 0.02 * Math.sign(Math.sin(one.heading - Math.atan2(pad.y - one.y, pad.x - one.x)) || 1)
      }
    }
    const restX = pad.anchorX + Math.sin(time * 0.17 + pad.id) * pad.radius * 0.06
    const restY = pad.anchorY + Math.cos(time * 0.13 + pad.id * 1.7) * pad.radius * 0.06
    // ゆるいばねと、水の抵抗
    pad.vx += ((restX - pad.x) * 2.5 - pad.vx * 1.8) * seconds
    pad.vy += ((restY - pad.y) * 2.5 - pad.vy * 1.8) * seconds
    pad.x += pad.vx * seconds
    pad.y += pad.vy * seconds
    pad.turn += (pad.spin - pad.turn) * Math.min(1, seconds * 0.8)
    pad.angle += pad.turn * seconds
  }
}

/**
 * 水面で何かがはねたとき（エサが落ちた、魚が食べた）に、まわりの葉を外へ押す。
 * reach の内側ほど強く押す
 */
export function splash(pads: LilyPad[], leaves: Leaf[], x: number, y: number, reach: number, strength: number): void {
  for (const pad of pads) {
    const gap = Math.hypot(pad.x - x, pad.y - y)
    const edge = Math.max(0, gap - pad.radius)
    if (edge >= reach) continue
    const push = (1 - edge / reach) * strength * (24 / pad.radius)
    const away = gap > 0 ? { x: (pad.x - x) / gap, y: (pad.y - y) / gap } : { x: 1, y: 0 }
    pad.vx += away.x * push
    pad.vy += away.y * push
    pad.turn += push * 0.01 * (pad.id % 2 === 0 ? 1 : -1)
  }
  for (const leaf of leaves) {
    const gap = Math.hypot(leaf.x - x, leaf.y - y)
    if (gap >= reach) continue
    const push = (1 - gap / reach) * strength * 1.6
    const away = gap > 0 ? { x: (leaf.x - x) / gap, y: (leaf.y - y) / gap } : { x: 1, y: 0 }
    leaf.vx += away.x * push
    leaf.vy += away.y * push
    leaf.angle += push * 0.01
  }
}

/** 落ち葉は流れにまかせて漂い、岸で跳ね返る。水面近くを泳ぐ魚が近くを通ると押しのけられる */
export function stepLeaves(leaves: Leaf[], fish: Fish[], width: number, height: number, seconds: number): void {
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
    // 押されたぶんは水の抵抗でだんだん弱まり、もとの流れに戻る
    const settle = Math.min(1, seconds * 0.4)
    leaf.vx += (leaf.driftX - leaf.vx) * settle
    leaf.vy += (leaf.driftY - leaf.vy) * settle
    leaf.x += leaf.vx * seconds
    leaf.y += leaf.vy * seconds
    leaf.angle += leaf.spin * seconds

    const margin = leaf.length * 0.5
    if (leaf.x < margin || leaf.x > width - margin) {
      leaf.driftX = Math.abs(leaf.driftX) * (leaf.x < margin ? 1 : -1)
      leaf.vx = Math.abs(leaf.vx) * (leaf.x < margin ? 1 : -1)
    }
    if (leaf.y < margin || leaf.y > height - margin) {
      leaf.driftY = Math.abs(leaf.driftY) * (leaf.y < margin ? 1 : -1)
      leaf.vy = Math.abs(leaf.vy) * (leaf.y < margin ? 1 : -1)
    }
    leaf.x = clamp(leaf.x, 0, width)
    leaf.y = clamp(leaf.y, 0, height)
  }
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
