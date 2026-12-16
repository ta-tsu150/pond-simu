import { between, pick, type Random } from './random'

export type KoiVariety = 'kohaku' | 'taisho' | 'showa' | 'ogon'

export const KOI_VARIETIES: readonly [KoiVariety, ...KoiVariety[]] = ['kohaku', 'taisho', 'showa', 'ogon']

/**
 * 模様の斑点1つ。位置は体に対する割合で持つので、魚の大きさや曲がり方が変わっても模様がついていく。
 * u：頭（0）から尾の付け根（1）まで。v：体の幅の中で、片側（-1）から反対側（1）まで。r：体長に対する半径。
 */
export interface Spot {
  u: number
  v: number
  r: number
  color: string
}

export interface KoiPattern {
  variety: KoiVariety
  body: string
  fin: string
  spots: Spot[]
  /** 金属のような光沢（黄金） */
  sheen: boolean
}

const RED = ['#d6452c', '#e0562f', '#c93b26'] as const
const BLACK = '#1f1c1b'
const WHITE = '#f3eee4'

/** 1匹ずつ違う模様を作る。同じ乱数の並びからは同じ模様になる */
export function createKoiPattern(random: Random, variety: KoiVariety = pick(random, KOI_VARIETIES)): KoiPattern {
  switch (variety) {
    case 'kohaku':
      return { variety, body: WHITE, fin: WHITE, sheen: false, spots: redPatches(random) }
    case 'taisho':
      return {
        variety,
        body: WHITE,
        fin: WHITE,
        sheen: false,
        spots: [...redPatches(random), ...blackDots(random)],
      }
    case 'showa':
      return {
        variety,
        body: BLACK,
        fin: '#2c2826',
        sheen: false,
        spots: [...patches(random, WHITE, 2, 3), ...redPatches(random)],
      }
    case 'ogon':
      return { variety, body: '#e3b04b', fin: '#efc66a', sheen: true, spots: [] }
  }
}

/** 赤い模様。紅白らしく、頭のあたりから背中にかけていくつかの塊になる */
function redPatches(random: Random): Spot[] {
  return patches(random, pick(random, RED), 2, 4)
}

/** 塊1つは、少しずつずらした円を重ねて作る。円1つだと水玉に見えてしまう */
function patches(random: Random, color: string, min: number, max: number): Spot[] {
  const spots: Spot[] = []
  const count = Math.floor(between(random, min, max + 1))
  for (let i = 0; i < count; i++) {
    const u = between(random, 0.04, 0.72)
    const v = between(random, -0.35, 0.35)
    const size = between(random, 0.07, 0.12)
    const blobs = Math.floor(between(random, 2, 5))
    for (let j = 0; j < blobs; j++) {
      spots.push({
        u: u + between(random, -0.07, 0.07),
        v: v + between(random, -0.35, 0.35),
        r: size * between(random, 0.6, 1),
        color,
      })
    }
  }
  return spots
}

/** 大正三色の墨。小さめで、背中に散らばる */
function blackDots(random: Random): Spot[] {
  const spots: Spot[] = []
  const count = Math.floor(between(random, 3, 7))
  for (let i = 0; i < count; i++) {
    spots.push({
      u: between(random, 0.18, 0.85),
      v: between(random, -0.7, 0.7),
      r: between(random, 0.022, 0.045),
      color: BLACK,
    })
  }
  return spots
}
