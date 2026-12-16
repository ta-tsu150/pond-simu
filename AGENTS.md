# AGENTS.md

池の魚にエサをやる半放置のブラウザゲーム。Vite + Vue 3 + TypeScript で、GitHub Pages
（https://ta-tsu150.github.io/pond-simu/ ）に配信する。計画と、まだ決まっていないことは `Docs/plan.md`
（gitignore 済みで手元にだけある）。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー。スマホの実機で見るときは `npm run dev -- --host` |
| `npm run build` | 型チェック（vue-tsc）とビルド。`dist/` に出る |
| `npm run preview` | ビルドしたものを手元で確認 |
| `npm run lint` | ESLint。`--fix` 版は `npm run lint:fix` |
| `npm test` | Vitest。`npm run test:watch` で監視 |

CI（`.github/workflows/deploy.yml`）は Lint → テスト → ビルドの順に走り、どれかが落ちるとデプロイしない。
`main` への push で自動デプロイされる。**push はユーザーが行う。** Claude はコミットまで。

この PC の git のグローバル設定・HTTPS の認証・`gh` は勤務先の GitHub アカウントになっている。
このリポジトリはポートフォリオ・TerraClue と同じく、作者をリポジトリ単位で個人（`ta-tsu150`）にし、
remote は個人の鍵の SSH の別名（`git@github-personal:ta-tsu150/pond-simu.git`）にしている。
HTTPS に戻すと勤務先のアカウントで push しようとして 403 になる。`gh` で書き込む操作（再実行など）もしない。

## 構成

池の中（毎フレーム動くもの）と、画面の部品（ときどき変わるもの）を分ける。

- `src/game/`：池の状態と、その更新。**Vue を import しない。** テストはここに対して書く。
  乱数はシード付きにして、テストで同じ結果を出せるようにする
- `src/render/`：Canvas に描くだけ。状態を変えない
- `src/view/`：池と Canvas・ブラウザをつなぐところ（大きさの追従、タップ・キーの入力、ループの開始）。
  Vue は import しない。`src/game` と `src/render` を組み合わせるのはここだけ
- `src/components/`：Vue。池の Canvas を1つ置き、その上にボタンなどを重ねる
- 魚の位置のように毎フレーム変わる値は、Vue のリアクティブ（`ref`・`reactive`）に入れない。
  数十匹×60回/秒の更新を Vue が追いかけて重くなる。Vue に渡すのは、エサの残り数のようにときどき変わる値だけ
- `vite.config.ts` の `base` はリポジトリ名と同じ `/pond-simu/`。変えると公開後に真っ白になる

## 池の動きで決めていること

- 計算は 1/120 秒きざみの固定タイムステップ（`src/game/loop.ts`）。60Hz でも 120Hz でも速さが同じで、120Hz でも滑らか
- 魚の速さ・体長は画面の短い辺から決める（`koiLength`）。スマホでも PC でも同じ見え方にするため
- 背骨の関節が曲がれる角度に上限（`MAX_BEND`）がある。外すと急な方向転換で体が輪のように丸まる。
  テスト（「体は輪のように丸まらない」）が見張っている
- 動きの調整で数値を変えたら、テストを通したうえで、ブラウザで実際にエサをやって見た目を確かめる

## スマホと PC

どちらも主な対象。画面を変えたら 375×812 と 1280×800 の両方で確かめる。
PC の確認だけでは分からないことがある（TerraClue で、実機で初めて分かった不具合があった）ので、
節目ごとにユーザーに実機で触ってもらう。

- 池は画面いっぱい（`100dvh`）で、スクロールしない。ボタンは iPhone のホームバーにかからない（safe-area）
- ホバーしないと出ない操作は作らない。池への入力は Pointer Events で受け、`touch-action: none` で
  スクロールや拡大を止める
- Canvas は `devicePixelRatio`（2まで）に合わせて大きさを決める
- 見ていないとき（タブを離れたとき）はループを止める
- `prefers-reduced-motion` では波紋などの演出を控えめにする

## 素材と外部サービス

- 外部サービス・API キーは使わない。費用が発生する場所を作らない
- 魚・水面・エサは Canvas で描く。画像素材を持ち込まない。音を入れるなら Web Audio で合成する
- 遊んだ記録は localStorage に保存する。保存の形には版番号を付け、形を変えたら読み替えを書く

## 参考にしたゲームとの距離

エサをやるほど仲間が増える仕組みは、既存の鳩のエサやりゲームを参考にしている（`Docs/plan.md` の1章）。
仕組みは借りてよいが、名前・絵・見た目は借りない。画面・README・コミットメッセージで、参考にしたゲームを名指ししない。

## TypeScript

- strict。`any` は使わない。props と emit には型を書く
- 取り違えをビルド時に落とせるもの（生き物の種類など）は union 型にする
