# pond-simu

池の魚にエサをやる、半放置のブラウザゲームです。まだ作りかけで、いまは池に鯉が3匹いて、
水面をタップ（クリック）するとエサをあげられるところまでできています。

https://ta-tsu150.github.io/pond-simu/

## 目指しているもの

- 水面をタップするとエサが落ち、気づいた鯉が寄ってきて食べる
- エサをあげるほど池がにぎやかになり、新しい生き物がやって来る
- 勝ち負けはなく、眺めて落ち着けるゲームにする
- スマホと PC のどちらでも遊べる

## 技術

| | |
| --- | --- |
| ビルド | Vite + TypeScript |
| 画面の部品 | Vue 3 |
| 池の描画 | Canvas 2D。ゲームループと魚の動きは、ゲームエンジンを使わずに書く。鯉の体と模様も画像を使わずに描き、1匹ずつ模様が違う |
| 保存 | ブラウザの localStorage（サーバーなし） |
| 配信 | GitHub Pages（GitHub Actions で自動デプロイ） |

## 開発

```sh
npm install
npm run dev
```

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー（スマホで見るときは `npm run dev -- --host`） |
| `npm run build` | 型チェックとビルド |
| `npm run lint` | ESLint |
| `npm test` | Vitest |

`main` に push すると、Lint・テスト・ビルドを通ったものが GitHub Pages に公開されます。

## クレジット

タイトルまわりの手書きの文字には、てててってさんの[夜すがら手書きフォント](https://booth.pm/ja/items/2801268)を使わせていただいています（使う文字だけを抜き出して配信しています）。

池の水の音・雨・カエルなどの音には、[Pixabay](https://pixabay.com/ja/sound-effects/) の効果音（Pixabay Content License）を、切り分けて並べ替えるなどの加工をして使っています。
