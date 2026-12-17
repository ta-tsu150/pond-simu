import { createFish, type Fish } from './fish'
import { between, type Random } from './random'
import { createKoiPattern } from './koiPattern'

/**
 * エサにつられてやって来る鯉と、放っておくと帰っていく鯉（ユーザーの希望）。
 * - はじめからいる鯉（resident）は帰らない。あとから来た鯉だけが行き来する
 * - 鯉が食べたエサの数がたまると、池の外から1匹入ってくる。にぎやかになるほど、次に来るまでのエサが多く要る
 * - しばらく誰もエサを食べないと、あとから来た鯉が1匹ずつ帰っていく。帰る途中でもエサに気づけば引き返す
 */
export interface Visits {
  /** 次の鯉が来るまでに、食べたエサの数 */
  progress: number
  /** 最後に鯉がエサを食べてからの秒数 */
  idle: number
  /** 最後に鯉が来てから・帰りはじめてからの秒数。続けて来たり帰ったりしないように */
  sinceArrival: number
  sinceLeave: number
}

/** 池にいられる鯉の数（はじめからいる鯉を含む）。スマホでもなめらかに動く数にしておく */
export const MAX_KOI = 10
/** 次の鯉が来るのに要るエサの数。来ている鯉が多いほど増える */
export function mealsForNext(visitors: number): number {
  return 4 + visitors * 2
}
/** 続けて来ないよう、前の鯉が来てからあける秒数 */
const ARRIVAL_GAP = 12
/** 誰もエサを食べないまま、この秒数がたつと1匹目が帰りはじめる。そのあとは LEAVE_GAP ごとに1匹ずつ */
export const LEAVE_AFTER = 240
export const LEAVE_GAP = 90

export function createVisits(): Visits {
  return { progress: 0, idle: 0, sinceArrival: Infinity, sinceLeave: Infinity }
}

/** 池にいる、あとから来た鯉。帰っていく途中の鯉は数えない */
function stayingVisitors(fish: Fish[]): Fish[] {
  return fish.filter((one) => !one.resident && one.travel?.kind !== 'leaving')
}

/** 鯉がエサを食べたときに呼ぶ */
export function noteMeal(visits: Visits): void {
  visits.progress += 1
  visits.idle = 0
}

/** 池の大きさ */
interface Area {
  width: number
  height: number
}

/**
 * 1ステップぶん、来る・帰るを進める。入ってくる鯉を作ったらそれを返す（池に足すのは呼ぶ側）。
 * 岸の外まで帰りきった鯉は、fish から取り除く
 */
export function stepVisits(
  visits: Visits,
  fish: Fish[],
  area: Area,
  length: number,
  nextId: () => number,
  random: Random,
  seconds: number,
): { arrived: Fish | null; fish: Fish[] } {
  visits.idle += seconds
  visits.sinceArrival += seconds
  visits.sinceLeave += seconds

  const staying = stayingVisitors(fish)
  // 池がいっぱいのあいだは、食べたぶんを先へためこまない（あとで続けざまに来ないように）
  visits.progress = Math.min(visits.progress, mealsForNext(staying.length))
  let arrived: Fish | null = null
  const arriving = fish.some((one) => one.travel?.kind === 'arriving')
  if (
    visits.progress >= mealsForNext(staying.length) &&
    fish.length < MAX_KOI &&
    !arriving &&
    visits.sinceArrival >= ARRIVAL_GAP
  ) {
    visits.progress -= mealsForNext(staying.length)
    visits.sinceArrival = 0
    arrived = arrive(area, length, nextId(), random)
  }

  // 放っておかれると、あとから来た鯉が帰っていく。いちばんエサを食べていない鯉から（なじみの薄い鯉から）
  if (visits.idle >= LEAVE_AFTER && visits.sinceLeave >= LEAVE_GAP && staying.length > 0) {
    const leaver = staying.reduce((least, one) => (one.eaten < least.eaten || (one.eaten === least.eaten && one.id > least.id) ? one : least))
    leaver.travel = { kind: 'leaving', ...exitFrom(leaver, area) }
    visits.sinceLeave = 0
    // 次の鯉を呼ぶには、また初めからエサをやる
    visits.progress = 0
  }

  const remaining = fish.filter((one) => !(one.travel?.kind === 'leaving' && isGone(one, area)))
  return { arrived, fish: remaining }
}

/** 池の外の、岸のどこかから入ってくる鯉を作る。池の内側のどこかを目指して泳いでくる */
function arrive(area: Area, length: number, id: number, random: Random): Fish {
  const outside = length * 1.4
  const side = Math.floor(random() * 4)
  const along = between(random, 0.15, 0.85)
  const start =
    side === 0
      ? { x: area.width * along, y: -outside }
      : side === 1
        ? { x: area.width + outside, y: area.height * along }
        : side === 2
          ? { x: area.width * along, y: area.height + outside }
          : { x: -outside, y: area.height * along }
  const goal = { x: area.width * between(random, 0.3, 0.7), y: area.height * between(random, 0.3, 0.7) }
  const koi = createFish(id, start, Math.atan2(goal.y - start.y, goal.x - start.x), length * between(random, 0.8, 1.05), createKoiPattern(random), random)
  koi.resident = false
  koi.travel = { kind: 'arriving', ...goal }
  // 池の外の深いところから、少しずつ浮かんでくる
  koi.depth = 0.85
  return koi
}

/** いちばん近い岸の、その外側の点。帰る鯉はそこを目指す */
function exitFrom(fish: Fish, area: Area): { x: number; y: number } {
  const outside = fish.length * 3
  const gaps = [fish.y, area.width - fish.x, area.height - fish.y, fish.x]
  const side = gaps.indexOf(Math.min(...gaps))
  if (side === 0) return { x: fish.x, y: -outside }
  if (side === 1) return { x: area.width + outside, y: fish.y }
  if (side === 2) return { x: fish.x, y: area.height + outside }
  return { x: -outside, y: fish.y }
}

/** 尾びれの先まで、岸の外へ出きったか */
function isGone(fish: Fish, area: Area): boolean {
  const out = fish.length * 1.6
  return fish.x < -out || fish.x > area.width + out || fish.y < -out || fish.y > area.height + out
}
