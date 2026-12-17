import { describe, expect, it } from 'vitest'
import { jointLimit, MAX_BEND, SPINE_POINTS, type Fish } from './fish'
import { angleDifference, distance } from './geometry'
import { STEP_SECONDS } from './loop'
import { createPond, dropFood, koiLength, MAX_PELLETS, PELLET_LIFE, pelletDepth, pelletSoak, resizePond, stepPond, takeEvents, touchWater, type Pond } from './pond'
import { createRandom, type Random } from './random'

function run(pond: Pond, random: Random, seconds: number, each?: () => void): void {
  const steps = Math.round(seconds / STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    stepPond(pond, random, STEP_SECONDS)
    each?.()
  }
}

describe('createPond', () => {
  it('鯉3匹を池の中に置く', () => {
    const pond = createPond({ width: 375, height: 812, random: createRandom(1) })
    expect(pond.fish).toHaveLength(3)
    for (const fish of pond.fish) {
      expect(fish.x).toBeGreaterThanOrEqual(0)
      expect(fish.x).toBeLessThanOrEqual(375)
      expect(fish.spine).toHaveLength(SPINE_POINTS)
    }
  })

  it('鯉の大きさは画面の短い辺に合わせ、極端な画面でも上限と下限に収まる', () => {
    expect(koiLength(375, 812)).toBeCloseTo(90)
    expect(koiLength(200, 200)).toBe(70)
    expect(koiLength(3000, 2000)).toBe(170)
  })
})

describe('dropFood', () => {
  it('エサと波紋ができる。池の外を押しても内側に落ちる', () => {
    const pond = createPond({ width: 300, height: 300, random: createRandom(1) })
    const pellet = dropFood(pond, 320, -5)
    expect(pellet).toMatchObject({ x: 300, y: 0 })
    expect(pond.pellets).toHaveLength(1)
    expect(pond.ripples).toHaveLength(1)
  })

  it('浮いているエサが上限に達したら、それ以上は落ちない', () => {
    const pond = createPond({ width: 300, height: 300, random: createRandom(1) })
    for (let i = 0; i < MAX_PELLETS; i++) dropFood(pond, 150, 150)
    expect(dropFood(pond, 150, 150)).toBeNull()
    expect(pond.pellets).toHaveLength(MAX_PELLETS)
  })
})

describe('stepPond', () => {
  it('落としたエサに鯉が寄ってきて食べる', () => {
    const random = createRandom(7)
    const pond = createPond({ width: 375, height: 812, random })
    dropFood(pond, 187, 406)
    run(pond, random, 8)
    expect(pond.pellets).toHaveLength(0)
    expect(pond.fish.reduce((sum, fish) => sum + fish.eaten, 0)).toBe(1)
  })

  it('1粒を2匹が食べることはない', () => {
    for (let seed = 0; seed < 10; seed++) {
      const random = createRandom(seed)
      const pond = createPond({ width: 400, height: 400, random })
      dropFood(pond, 200, 200)
      run(pond, random, 10)
      expect(pond.fish.reduce((sum, fish) => sum + fish.eaten, 0)).toBeLessThanOrEqual(1)
    }
  })

  it('いくつか落とすと、複数の鯉がそれぞれ食べに来る', () => {
    const random = createRandom(3)
    const pond = createPond({ width: 1280, height: 800, random })
    for (const [x, y] of [[300, 200], [900, 600], [640, 400], [200, 650], [1000, 150]] as const) dropFood(pond, x, y)
    run(pond, random, 20)
    expect(pond.pellets).toHaveLength(0)
    expect(pond.fish.filter((fish) => fish.eaten > 0).length).toBeGreaterThanOrEqual(2)
  })

  it('同じシードなら同じ動きになる', () => {
    const a = createPond({ width: 375, height: 812, random: createRandom(9) })
    const b = createPond({ width: 375, height: 812, random: createRandom(9) })
    const randomA = createRandom(10)
    const randomB = createRandom(10)
    dropFood(a, 100, 100)
    dropFood(b, 100, 100)
    run(a, randomA, 5)
    run(b, randomB, 5)
    expect(a.fish.map((fish) => [fish.x, fish.y])).toEqual(b.fish.map((fish) => [fish.x, fish.y]))
  })

  it('鯉は岸に張りつかず、ほとんどの時間を池の内側で泳ぐ', () => {
    const random = createRandom(5)
    const pond = createPond({ width: 375, height: 812, random })
    let samples = 0
    let nearEdge = 0
    run(pond, random, 120, () => {
      for (const fish of pond.fish) {
        samples += 1
        const edge = Math.min(fish.x, fish.y, pond.width - fish.x, pond.height - fish.y)
        if (edge < fish.length * 0.15) nearEdge += 1
      }
    })
    expect(nearEdge / samples).toBeLessThan(0.05)
  })

  it('体は背骨の間隔を保ったまま、頭についていく', () => {
    const random = createRandom(11)
    const pond = createPond({ width: 375, height: 812, random })
    run(pond, random, 10)
    for (const fish of pond.fish) {
      const segment = fish.length / (SPINE_POINTS - 1)
      for (let i = 1; i < fish.spine.length; i++) {
        const ahead = fish.spine[i - 1]
        const point = fish.spine[i]
        if (!ahead || !point) throw new Error('spine is short')
        expect(distance(ahead, point)).toBeCloseTo(segment, 5)
      }
    }
  })

  it('急に向きを変えても、体は輪のように丸まらない', () => {
    const random = createRandom(4)
    const pond = createPond({ width: 375, height: 812, random })
    let sharpest = 0
    let overLimit = 0
    // エサを何度も落として、急な方向転換をさせる
    run(pond, random, 30, () => {
      if (Math.round(pond.time * 120) % 180 === 0) dropFood(pond, random() * 375, random() * 812)
      for (const fish of pond.fish) {
        jointBends(fish).forEach((bend, index) => {
          sharpest = Math.max(sharpest, Math.abs(bend))
          overLimit = Math.max(overLimit, Math.abs(bend) - jointLimit(index + 1))
        })
      }
    })
    expect(sharpest).toBeLessThanOrEqual(MAX_BEND + 1e-9)
    expect(overLimit).toBeLessThanOrEqual(1e-9)
  })

  it('頭のほうはほとんど曲がらず、尾に近いほど大きくしなる（ミミズのように全身は曲がらない）', () => {
    const random = createRandom(6)
    const pond = createPond({ width: 375, height: 812, random })
    const total = Array.from({ length: SPINE_POINTS - 1 }, () => 0)
    run(pond, random, 20, () => {
      if (Math.round(pond.time * 120) % 240 === 0) dropFood(pond, random() * 375, random() * 812)
      for (const fish of pond.fish) jointBends(fish).forEach((bend, index) => (total[index] = (total[index] ?? 0) + Math.abs(bend)))
    })
    const front = (total[0] ?? 0) + (total[1] ?? 0) + (total[2] ?? 0)
    const back = (total[6] ?? 0) + (total[7] ?? 0) + (total[8] ?? 0)
    expect(front * 4).toBeLessThan(back)
  })

  it('エサの手前で口を開け、開いた口で食べる', () => {
    const random = createRandom(7)
    const pond = createPond({ width: 375, height: 812, random })
    dropFood(pond, 187, 406)
    let mouthWhenEaten = -1
    let eaten = 0
    run(pond, random, 8, () => {
      const total = pond.fish.reduce((sum, fish) => sum + fish.eaten, 0)
      if (total > eaten) {
        eaten = total
        mouthWhenEaten = Math.max(...pond.fish.filter((fish) => fish.gulp > 0.99).map((fish) => fish.mouth))
      }
    })
    expect(eaten).toBe(1)
    expect(mouthWhenEaten).toBeGreaterThan(0.6)
    // 食べ終わったら口は閉じる
    run(pond, random, 3)
    for (const fish of pond.fish) expect(fish.mouth).toBeLessThan(0.05)
  })

  it('尾びれは跳ねない（1/60 秒で 0.12 ラジアンより大きく向きが変わらない）', () => {
    const random = createRandom(4)
    const pond = createPond({ width: 375, height: 812, random })
    const previous: number[] = []
    let biggest = 0
    for (let frame = 0; frame < 60 * 40; frame++) {
      if (frame % 90 === 0) dropFood(pond, random() * 375, random() * 812)
      run(pond, random, 1 / 60)
      pond.fish.forEach((fish, i) => {
        const tail = fish.spine[SPINE_POINTS - 1]
        const beforeTail = fish.spine[SPINE_POINTS - 2]
        if (!tail || !beforeTail) throw new Error('spine is short')
        const fin = Math.atan2(tail.y - beforeTail.y, tail.x - beforeTail.x) + fish.tailFin
        const last = previous[i]
        if (last !== undefined) biggest = Math.max(biggest, Math.abs(angleDifference(last, fin)))
        previous[i] = fin
      })
    }
    expect(biggest).toBeLessThan(0.12)
  })

  it('エサを食べるときは水面まで上がってくる', () => {
    const random = createRandom(7)
    const pond = createPond({ width: 375, height: 812, random })
    for (const fish of pond.fish) fish.depth = 0.9
    dropFood(pond, 187, 406)
    let depthWhenEaten = -1
    run(pond, random, 10, () => {
      const eater = pond.fish.find((fish) => fish.gulp > 0.99)
      if (eater) depthWhenEaten = eater.depth
    })
    expect(depthWhenEaten).toBeGreaterThanOrEqual(0)
    expect(depthWhenEaten).toBeLessThan(0.25)
  })

  it('食べられなかったエサは、時間がたつと消える', () => {
    const random = createRandom(1)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 0 })
    dropFood(pond, 100, 100)
    run(pond, random, PELLET_LIFE + 1)
    expect(pond.pellets).toHaveLength(0)
    expect(pond.ripples).toHaveLength(0)
  })

  it('食べられなかったエサは、水を吸ってから、だんだん速く沈んでいく', () => {
    const at = (age: number) => ({ id: 1, x: 0, y: 0, age, rest: null })
    expect(pelletSoak(at(0))).toBe(0)
    expect(pelletDepth(at(10))).toBe(0)
    expect(pelletSoak(at(18))).toBe(1)
    const depths = [18, 21, 24, 27, 30].map((age) => pelletDepth(at(age)))
    for (let i = 1; i < depths.length; i++) {
      const before = depths[i - 1] ?? 0
      const now = depths[i] ?? 0
      expect(now).toBeGreaterThan(before)
      if (i > 1) expect(now - before).toBeGreaterThan(before - (depths[i - 2] ?? 0))
    }
    expect(depths.at(-1)).toBe(1)
  })

  it('沈みかけのエサは、鯉がその深さまで追っていって水の中で食べる', () => {
    const random = createRandom(3)
    const pond = createPond({ width: 375, height: 812, random, floaters: false })
    const pellet = dropFood(pond, 187, 406)
    if (!pellet) throw new Error('no pellet')
    pellet.age = 22
    let depthWhenEaten = -1
    let foodDepth = -1
    run(pond, random, 8, () => {
      if (pond.pellets.includes(pellet)) foodDepth = pelletDepth(pellet)
      const eater = pond.fish.find((fish) => fish.gulp > 0.99)
      if (eater && depthWhenEaten < 0) depthWhenEaten = eater.depth
    })
    expect(pond.pellets).not.toContain(pellet)
    expect(foodDepth).toBeGreaterThan(0.1)
    expect(Math.abs(depthWhenEaten - foodDepth)).toBeLessThan(0.25)
  })
})

describe('touchWater', () => {
  it('はじめるときに水面に触れると、波紋が広がって音のきっかけが出るが、エサは落ちない', () => {
    const random = createRandom(4)
    const pond = createPond({ width: 375, height: 812, random, floaters: false })
    takeEvents(pond)
    touchWater(pond, 200, 400)
    expect(pond.pellets).toHaveLength(0)
    expect(pond.ripples).toHaveLength(1)
    expect(pond.ripples[0]!.rings).toBe(3)
    expect(takeEvents(pond)).toEqual([{ kind: 'touch', x: 200, y: 400 }])
  })
})

describe('音のきっかけ', () => {
  it('エサが水に落ちる・鯉が食べるたびにイベントが出て、取り出すと空になる', () => {
    const random = createRandom(1)
    const pond = createPond({ width: 375, height: 812, random, floaters: false })
    dropFood(pond, 187, 406)
    expect(takeEvents(pond).map((event) => event.kind)).toEqual(['drop'])
    run(pond, random, 10)
    // 泳いでいるあいだの泡や泳ぐ音のイベントも出るが、エサのイベントは食べたときの1つだけ
    const food = takeEvents(pond).filter((event) => event.kind !== 'bubble' && event.kind !== 'swim')
    expect(food.map((event) => event.kind)).toEqual(['eat'])
    expect(takeEvents(pond)).toHaveLength(0)
  })

  it('鯉のえらから泡が出たときと、泳いだときにもイベントが出る', () => {
    const random = createRandom(2)
    const pond = createPond({ width: 375, height: 812, random, floaters: false })
    const kinds = new Set<string>()
    for (let i = 0; i < 6; i++) {
      dropFood(pond, 100 + i * 30, 300 + i * 40)
      run(pond, random, 10, () => {
        for (const event of takeEvents(pond)) kinds.add(event.kind)
      })
    }
    expect(kinds.has('bubble')).toBe(true)
    expect(kinds.has('swim')).toBe(true)
  })

  it('泳ぐ音は、エサを追って勢いよく泳ぐときに多く強く、ぶらぶら泳ぐときは少なく弱い', () => {
    const count = (feed: boolean) => {
      const random = createRandom(4)
      const pond = createPond({ width: 375, height: 812, random, floaters: false })
      const swims: number[] = []
      // エサをやるときは、4秒ごとに3粒ずつ（ふつうに遊ぶときくらい）
      for (let i = 0; i < 12; i++) {
        if (feed) for (let k = 0; k < 3; k++) dropFood(pond, 80 + ((i * 70 + k * 90) % 220), 200 + ((i * 110 + k * 150) % 420))
        run(pond, random, 4, () => {
          for (const event of takeEvents(pond)) if (event.kind === 'swim') swims.push(event.strength ?? 0)
        })
      }
      return { count: swims.length, strength: swims.reduce((sum, value) => sum + value, 0) / Math.max(1, swims.length) }
    }
    const calm = count(false)
    const feeding = count(true)
    expect(calm.count).toBeGreaterThan(0)
    expect(feeding.count).toBeGreaterThan(calm.count * 1.5)
    expect(feeding.strength).toBeGreaterThan(calm.strength)
  })

  it('誰も取り出さなくても、イベントは溜まりすぎない', () => {
    const pond = createPond({ width: 375, height: 812, random: createRandom(1), floaters: false })
    for (let i = 0; i < 100; i++) {
      dropFood(pond, 100, 100)
      pond.pellets = []
    }
    expect(pond.events.length).toBeLessThanOrEqual(32)
  })
})

describe('resizePond', () => {
  it('画面が小さくなったら、外に出た魚とエサを内側に寄せる', () => {
    const random = createRandom(2)
    const pond = createPond({ width: 1280, height: 800, random })
    dropFood(pond, 1200, 700)
    resizePond(pond, 375, 812)
    for (const fish of pond.fish) expect(fish.x).toBeLessThanOrEqual(375)
    expect(pond.pellets[0]?.x).toBe(375)
  })
})

/** 背骨の各関節の曲がり（1番目は、泳ぐ向きに対する頭の振れ） */
function jointBends(fish: Fish): number[] {
  const bends: number[] = []
  let previous = fish.heading + Math.PI
  for (let i = 1; i < fish.spine.length; i++) {
    const ahead = fish.spine[i - 1]
    const point = fish.spine[i]
    if (!ahead || !point) throw new Error('spine is short')
    const direction = Math.atan2(point.y - ahead.y, point.x - ahead.x)
    bends.push(angleDifference(previous, direction))
    previous = direction
  }
  return bends
}
