/**
 * 描くのが端末に重すぎないかの見張り。重すぎるときは、演出を省いて軽くする（view が使う）。
 *
 * フレームの間隔だけを見てはいけない。iPhone の低電力モードや、アプリの中のブラウザ（LINE など）は、
 * 端末に余裕があっても画面の更新を 1/30 秒ごとに抑える。間隔だけを見ると、開いて2秒で軽くしてしまい、
 * 水草などが消えた（スマホでだけ起きた）。そこで、1フレームの計算と描くのにかかった時間も見て、
 * 間隔が長く、かつ、そのあいだ実際に重い仕事をしているときだけ軽くする
 */
export interface Pace {
  /** フレームの間隔（秒）の平均 */
  interval: number
  /** 1フレームの計算と描くのにかかった時間（秒）の平均 */
  work: number
  /** 重い状態が続いている秒数 */
  slowFor: number
  /** 軽くするか。一度軽くしたら戻さない（行ったり来たりすると、演出がちらつく） */
  lite: boolean
}

/** 間隔がこれより長いと、なめらかに見えない */
const SLOW_INTERVAL = 1 / 45
/** 1フレームにこれ以上かかっていたら、描くのが重い。1/30 秒に抑えられた端末でも、ふつうはこの半分もかからない */
const HEAVY_WORK = 1 / 100
/** 重い状態がこの秒数続いたら軽くする */
const SLOW_SECONDS = 2
/** これより長い間隔は、タブを離れていたあいだなどなので数えない */
const IGNORE_GAP = 0.25

export function createPace(): Pace {
  return { interval: 1 / 60, work: 0, slowFor: 0, lite: false }
}

/**
 * 1フレームぶん見張る。gap は前のフレームからの秒数、work はそのフレームの計算と描くのにかかった秒数。
 * 軽くするべきかを返す
 */
export function watchPace(pace: Pace, gap: number, work: number): boolean {
  if (pace.lite || gap <= 0 || gap > IGNORE_GAP) return pace.lite
  pace.interval += (gap - pace.interval) * 0.1
  pace.work += (work - pace.work) * 0.1
  const slow = pace.interval > SLOW_INTERVAL && pace.work > HEAVY_WORK
  pace.slowFor = slow ? pace.slowFor + gap : 0
  if (pace.slowFor > SLOW_SECONDS) pace.lite = true
  return pace.lite
}
