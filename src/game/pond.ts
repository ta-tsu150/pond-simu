import { createFish, stepFish, type Fish, type Pellet } from './fish'
import { clamp } from './geometry'
import { createKoiPattern } from './koiPattern'
import { between, type Random } from './random'

export interface Ripple {
  x: number
  y: number
  age: number
  /** 消えるまでの秒数 */
  life: number
  /** 広がりきったときの半径（px） */
  radius: number
  /** エサが落ちたときの波紋は二重にする */
  rings: 1 | 2
}

export interface Pond {
  width: number
  height: number
  fish: Fish[]
  pellets: Pellet[]
  ripples: Ripple[]
  /** 池ができてからの秒数 */
  time: number
  nextId: number
}

/** 水面に浮いていられるエサの数。段階2でエサ袋ができたら、そちらで数を絞る */
export const MAX_PELLETS = 40
/** 食べられなかったエサは、この秒数で沈んで消える */
export const PELLET_LIFE = 30

export interface PondOptions {
  width: number
  height: number
  random: Random
  koiCount?: number
}

export function createPond({ width, height, random, koiCount = 3 }: PondOptions): Pond {
  const pond: Pond = { width, height, fish: [], pellets: [], ripples: [], time: 0, nextId: 1 }
  const length = koiLength(width, height)
  for (let i = 0; i < koiCount; i++) {
    const start = {
      x: between(random, width * 0.2, width * 0.8),
      y: between(random, height * 0.2, height * 0.8),
    }
    pond.fish.push(
      createFish(pond.nextId++, start, between(random, 0, Math.PI * 2), length * between(random, 0.85, 1.1), createKoiPattern(random), random),
    )
  }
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
  }
  pond.pellets.push(pellet)
  pond.ripples.push({ x: pellet.x, y: pellet.y, age: 0, life: 1.4, radius: 34, rings: 2 })
  return pellet
}

export function stepPond(pond: Pond, random: Random, seconds: number): void {
  pond.time += seconds

  for (const pellet of pond.pellets) {
    pellet.age += seconds
    // 水面でゆっくり漂う
    pellet.x += Math.sin(pond.time * 0.6 + pellet.id) * 3 * seconds
    pellet.y += Math.cos(pond.time * 0.5 + pellet.id * 1.7) * 3 * seconds
  }
  pond.pellets = pond.pellets.filter((pellet) => pellet.age < PELLET_LIFE)

  for (const ripple of pond.ripples) ripple.age += seconds
  pond.ripples = pond.ripples.filter((ripple) => ripple.age < ripple.life)

  for (const fish of pond.fish) {
    const eaten = stepFish(fish, pond, random, seconds)
    if (!eaten) continue
    pond.pellets = pond.pellets.filter((pellet) => pellet.id !== eaten.id)
    pond.ripples.push({ x: fish.x, y: fish.y, age: 0, life: 0.9, radius: fish.length * 0.18, rings: 1 })
  }
}

/** 画面の大きさが変わったとき。池の外に出たものは内側へ寄せる */
export function resizePond(pond: Pond, width: number, height: number): void {
  pond.width = width
  pond.height = height
  for (const fish of pond.fish) {
    fish.x = clamp(fish.x, 0, width)
    fish.y = clamp(fish.y, 0, height)
  }
  for (const pellet of pond.pellets) {
    pellet.x = clamp(pellet.x, 0, width)
    pellet.y = clamp(pellet.y, 0, height)
  }
}
