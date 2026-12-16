import { describe, expect, it } from 'vitest'
import { angleDifference, distance } from './geometry'
import { STEP_SECONDS } from './loop'
import { splash } from './floaters'
import { createPond, dropFood, resizePond, stepPond, type Pond } from './pond'
import { createRandom, type Random } from './random'

function run(pond: Pond, random: Random, seconds: number, each?: () => void): void {
  const steps = Math.round(seconds / STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    stepPond(pond, random, STEP_SECONDS)
    each?.()
  }
}

describe('睡蓮の葉と落ち葉', () => {
  it('スマホでは睡蓮の葉が1かたまり、PC では2かたまり。どのかたまりにも花が1つ', () => {
    const phone = createPond({ width: 375, height: 812, random: createRandom(1) })
    const pc = createPond({ width: 1280, height: 800, random: createRandom(1) })
    expect(phone.pads.length).toBeGreaterThanOrEqual(2)
    expect(phone.pads.length).toBeLessThanOrEqual(3)
    expect(phone.pads.filter((pad) => pad.flower)).toHaveLength(1)
    expect(pc.pads.filter((pad) => pad.flower)).toHaveLength(2)
    expect(phone.leaves).toHaveLength(2)
    expect(pc.leaves).toHaveLength(3)
  })

  it('睡蓮の葉は岸の近くにあり、真ん中（エサをやる場所）をふさがない', () => {
    for (let seed = 0; seed < 20; seed++) {
      const pond = createPond({ width: 375, height: 812, random: createRandom(seed) })
      for (const pad of pond.pads) {
        const center = { x: pond.width / 2, y: pond.height / 2 }
        expect(distance(pad, center) - pad.radius).toBeGreaterThan(Math.min(pond.width, pond.height) * 0.2)
      }
    }
  })

  it('長いあいだ漂っても、落ち葉は池から出ず、睡蓮の葉はもとの場所から離れない', () => {
    const random = createRandom(8)
    const pond = createPond({ width: 375, height: 812, random })
    const anchors = pond.pads.map((pad) => ({ x: pad.x, y: pad.y, radius: pad.radius }))
    let farthest = 0
    run(pond, random, 180, () => {
      // 葉のそばにもエサを落として、魚に押させる
      if (Math.round(pond.time * 120) % 600 === 0) {
        const pad = pond.pads[0]
        if (pad) dropFood(pond, pad.x + pad.radius, pad.y)
      }
      pond.pads.forEach((pad, i) => {
        const anchor = anchors[i]
        if (anchor) farthest = Math.max(farthest, distance(pad, anchor) / anchor.radius)
      })
      for (const leaf of pond.leaves) {
        expect(leaf.x).toBeGreaterThanOrEqual(0)
        expect(leaf.x).toBeLessThanOrEqual(pond.width)
        expect(leaf.y).toBeGreaterThanOrEqual(0)
        expect(leaf.y).toBeLessThanOrEqual(pond.height)
      }
    })
    // 押されても、葉の大きさほどは動かない
    expect(farthest).toBeLessThan(0.8)
    // 押されたあと、何もなければ、もとの場所に戻る
    const calm = createPond({ width: 375, height: 812, random: createRandom(8), koiCount: 0 })
    const pad = calm.pads[0]
    if (!pad) throw new Error('no pad')
    const start = { x: pad.x, y: pad.y }
    splash(calm.pads, calm.leaves, pad.x - pad.radius, pad.y, 80, 30)
    run(calm, random, 0.5)
    const pushed = distance(pad, start)
    run(calm, random, 20)
    expect(pushed).toBeGreaterThan(pad.radius * 0.05)
    expect(distance(pad, start)).toBeLessThan(pad.radius * 0.12)
  })

  it('睡蓮の葉はカクッと動かない（1/60 秒で速さが 3 px/秒、回る速さが 0.05 rad/秒より大きく変わらない）', () => {
    const random = createRandom(4)
    const pond = createPond({ width: 375, height: 812, random })
    const previous = new Map<number, { x: number; y: number; angle: number; vx: number; vy: number; turn: number }>()
    let speedJump = 0
    let turnJump = 0
    for (let frame = 0; frame < 60 * 60; frame++) {
      // 葉のそばにエサを落として、はねる水と、食べに来る魚で葉を押させる
      if (frame % 120 === 0) {
        const pad = pond.pads[(frame / 120) % pond.pads.length]
        if (pad) dropFood(pond, pad.x + pad.radius * 1.1, pad.y)
      }
      run(pond, random, 1 / 60)
      for (const pad of pond.pads) {
        const last = previous.get(pad.id)
        const vx = last ? (pad.x - last.x) * 60 : 0
        const vy = last ? (pad.y - last.y) * 60 : 0
        const turn = last ? angleDifference(last.angle, pad.angle) * 60 : 0
        if (last) {
          speedJump = Math.max(speedJump, Math.hypot(vx - last.vx, vy - last.vy))
          turnJump = Math.max(turnJump, Math.abs(turn - last.turn))
        }
        previous.set(pad.id, { x: pad.x, y: pad.y, angle: pad.angle, vx, vy, turn })
      }
    }
    expect(speedJump).toBeLessThan(3)
    expect(turnJump).toBeLessThan(0.05)
  })

  it('睡蓮の葉のそばで魚が水面に上がってエサを食べると、葉が揺れる', () => {
    const random = createRandom(4)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 1 })
    const fish = pond.fish[0]
    const pad = pond.pads[0]
    if (!fish || !pad) throw new Error('setup failed')
    fish.x = pad.x + pad.radius + fish.length * 1.5
    fish.y = pad.y
    dropFood(pond, pad.x + pad.radius + 6, pad.y)
    let quickest = 0
    run(pond, random, 8, () => {
      quickest = Math.max(quickest, Math.hypot(pad.vx, pad.vy))
    })
    expect(fish.eaten).toBe(1)
    expect(quickest).toBeGreaterThan(2)
  })

  it('水面近くを泳ぐ魚がそばを通ると、落ち葉は押しのけられる', () => {
    const random = createRandom(2)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 1 })
    const fish = pond.fish[0]
    const leaf = pond.leaves[0]
    if (!fish || !leaf) throw new Error('setup failed')
    leaf.x = 200
    leaf.y = 400
    fish.depth = 0
    fish.depthGoal = 0
    fish.x = 200 - fish.length * 0.2
    fish.y = 400
    const before = Math.hypot(leaf.vx, leaf.vy)
    stepPond(pond, random, STEP_SECONDS)
    expect(Math.hypot(leaf.vx, leaf.vy)).toBeGreaterThan(before)
  })

  it('画面の大きさが変わっても、睡蓮の葉は池に対して同じ位置にある', () => {
    const random = createRandom(3)
    const pond = createPond({ width: 1280, height: 800, random })
    const pad = pond.pads[0]
    if (!pad) throw new Error('no pad')
    const ratio = { x: pad.anchorX / 1280, y: pad.anchorY / 800 }
    resizePond(pond, 375, 812)
    expect(pad.anchorX / 375).toBeCloseTo(ratio.x)
    expect(pad.anchorY / 812).toBeCloseTo(ratio.y)
  })
})

describe('睡蓮の葉の上のエサ', () => {
  it('葉の上に落ちたエサは葉に乗り、水には落ちない（波紋が出ない）', () => {
    const pond = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 0 })
    const pad = pond.pads[0]
    if (!pad) throw new Error('no pad')
    const pellet = dropFood(pond, pad.x, pad.y)
    expect(pellet?.rest?.padId).toBe(pad.id)
    expect(pond.ripples).toHaveLength(0)
  })

  it('葉の上のエサは葉といっしょに動く', () => {
    const random = createRandom(1)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 0 })
    const pad = pond.pads[0]
    if (!pad) throw new Error('no pad')
    const pellet = dropFood(pond, pad.x + pad.radius * 0.3, pad.y)
    if (!pellet) throw new Error('no pellet')
    splash(pond.pads, [], pad.x - pad.radius * 2, pad.y, pad.radius * 3, 20)
    run(pond, random, 2)
    expect(pellet.rest).not.toBeNull()
    expect(Math.hypot(pellet.x - pad.x, pellet.y - pad.y)).toBeLessThan(pad.radius)
  })

  for (const seed of [1, 2, 3, 4, 5]) {
    it(`魚は葉の上のエサを食べられない。下からつついて落としてから食べる（シード ${seed}）`, () => {
      const random = createRandom(seed)
      const pond = createPond({ width: 375, height: 812, random })
      const pad = pond.pads[0]
      if (!pad) throw new Error('no pad')
      const pellet = dropFood(pond, pad.x + pad.radius * 0.2, pad.y)
      if (!pellet) throw new Error('no pellet')
      let onPadAtLastSight = true
      let fellAt = -1
      run(pond, random, 25, () => {
        if (!pond.pellets.includes(pellet)) return
        onPadAtLastSight = pellet.rest !== null
        if (!onPadAtLastSight && fellAt < 0) fellAt = pond.time
      })
      expect(pond.pellets).not.toContain(pellet)
      expect(onPadAtLastSight).toBe(false)
      expect(fellAt).toBeGreaterThan(0)
      // 何もしなくても 10 秒で転がりはじめるが、魚がつつけばそれより早く落ちる
      expect(fellAt).toBeLessThan(10)
    })
  }

  it('魚がいなくても、しばらくすると葉から転がり落ちて水に浮かぶ', () => {
    const random = createRandom(1)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 0 })
    const pad = pond.pads[0]
    if (!pad) throw new Error('no pad')
    const pellet = dropFood(pond, pad.x, pad.y)
    if (!pellet) throw new Error('no pellet')
    run(pond, random, 8)
    expect(pellet.rest).not.toBeNull()
    expect(pellet.age).toBe(0)
    let plop = 0
    run(pond, random, 15, () => {
      if (!pellet.rest) plop = Math.max(plop, pond.ripples.length)
    })
    expect(pellet.rest).toBeNull()
    expect(Math.hypot(pellet.x - pad.x, pellet.y - pad.y)).toBeGreaterThan(pad.radius)
    // 水に落ちたとき、ぽちゃんと波紋が出る
    expect(plop).toBeGreaterThan(0)
  })
})

describe('波紋', () => {
  it('エサを落とすたびに、波紋の大きさ・輪の数・形が少しずつ違う', () => {
    const pond = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 0, floaters: false })
    for (let i = 0; i < 12; i++) dropFood(pond, 40 + i * 25, 300 + (i % 3) * 40)
    const ripples = pond.ripples
    expect(new Set(ripples.map((ripple) => ripple.rings)).size).toBeGreaterThanOrEqual(2)
    expect(new Set(ripples.map((ripple) => Math.round(ripple.radius))).size).toBeGreaterThanOrEqual(6)
    for (const ripple of ripples) {
      expect(ripple.rings).toBeGreaterThanOrEqual(1)
      expect(ripple.rings).toBeLessThanOrEqual(3)
      expect(ripple.aspect).toBeGreaterThan(0.8)
      expect(ripple.aspect).toBeLessThanOrEqual(1)
      // 最後の輪も、寿命のうちに広がりきる
      expect((ripple.rings - 1) * ripple.gap).toBeLessThan(ripple.life)
    }
  })

  it('同じ場所に同じ順で落とせば、同じ波紋になる', () => {
    const a = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 0 })
    const b = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 0 })
    dropFood(a, 100, 200)
    dropFood(b, 100, 200)
    expect(a.ripples).toEqual(b.ripples)
  })
})

describe('泡と航跡', () => {
  it('エサを食べると泡が出て、しばらくするとはじけて消える', () => {
    const random = createRandom(7)
    const pond = createPond({ width: 375, height: 812, random })
    dropFood(pond, 187, 406)
    let most = 0
    let eatenAt = -1
    run(pond, random, 8, () => {
      if (eatenAt < 0 && pond.fish.some((fish) => fish.eaten > 0)) {
        eatenAt = pond.time
        most = pond.bubbles.length
      }
    })
    expect(eatenAt).toBeGreaterThan(0)
    expect(most).toBeGreaterThanOrEqual(4)
    // 泡は 2 秒もたない。食べてから時間がたてば、えらから出るぶんだけになる
    expect(pond.bubbles.length).toBeLessThan(most)
  })

  it('水面近くを速く泳ぐと航跡の波紋が出て、深いところでは出ない', () => {
    const shallow = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 1, floaters: false })
    const deep = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 1, floaters: false })
    for (const [pond, depth] of [
      [shallow, 0],
      [deep, 0.8],
    ] as const) {
      const fish = pond.fish[0]
      if (!fish) throw new Error('no fish')
      const random = createRandom(5)
      run(pond, random, 3, () => {
        fish.depth = depth
        fish.depthGoal = depth
        fish.speed = fish.length * 0.6
      })
    }
    expect(shallow.ripples.length).toBeGreaterThan(3)
    expect(deep.ripples).toHaveLength(0)
  })
})
