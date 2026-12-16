/** 0 以上 1 未満を返す乱数。シードが同じなら同じ並びになるので、テストで動きを再現できる */
export type Random = () => number

/** mulberry32。32bit の状態だけで速く、ゲームの演出には十分にばらつく */
export function createRandom(seed: number): Random {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function between(random: Random, min: number, max: number): number {
  return min + (max - min) * random()
}

export function pick<T>(random: Random, items: readonly [T, ...T[]]): T {
  return items[Math.floor(random() * items.length)] ?? items[0]
}
