<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'

/**
 * 開いたときに池の手前に出すタイトル。池は後ろで動いていて、暗い水の底から少しずつ見えてくる。
 * タップ（クリック・Enter・スペース）ではじめると、ふわっと消えて池に入る。
 * ブラウザは人が触れるまで音を出させないので、このタップで音も鳴りはじめる（ユーザーの希望）
 */
defineProps<{ open: boolean }>()
const emit = defineEmits<{ start: [point: { x: number; y: number } | null] }>()

const button = useTemplateRef<HTMLButtonElement>('button')

// キーボードで使う人が、そのまま Enter やスペースではじめられるように。
// 画面全体が1つのボタンなので、フォーカスの枠は出さない（開いたときにスマホでも枠が出てしまう）
onMounted(() => button.value?.focus({ preventScroll: true }))

/** キーボードで押したとき（座標が 0,0）は、池の真ん中に触れる */
function onClick(event: MouseEvent): void {
  const fromPointer = event.detail > 0
  emit('start', fromPointer ? { x: event.clientX, y: event.clientY } : null)
}
</script>

<template>
  <Transition name="intro">
    <button
      v-if="open"
      ref="button"
      type="button"
      class="intro"
      @click="onClick"
    >
      <span class="content">
        <!-- 水面に落ちたエサと、ゆっくり広がる波紋 -->
        <svg
          class="mark"
          viewBox="0 0 80 80"
          aria-hidden="true"
        >
          <circle
            cx="40"
            cy="40"
            r="12"
            class="wave wave-1"
          />
          <circle
            cx="40"
            cy="40"
            r="12"
            class="wave wave-2"
          />
          <circle
            cx="40"
            cy="40"
            r="12"
            class="wave wave-3"
          />
          <circle
            cx="40"
            cy="40"
            r="5"
            class="pellet"
          />
        </svg>
        <span class="title">pond-simu</span>
        <span class="tagline">コイにエサやるだけ</span>
        <span class="prompt">
          <span class="touch-only">タップしてはじめる</span><span class="mouse-only">クリックしてはじめる</span>
        </span>
      </span>
    </button>
  </Transition>
</template>

<style scoped>
/*
 * 池全体を覆うボタン。はじめは深い水の底のように暗く、2.5 秒かけて池が透けて見えてくる。
 * 真ん中は明るく、外側ほど暗いので、タイトルが水面に浮かんでいるように見える
 */
.intro {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  width: 100%;
  padding: calc(1.5rem + env(safe-area-inset-top)) 1.5rem calc(1.5rem + env(safe-area-inset-bottom));
  border: 0;
  background: radial-gradient(ellipse 120% 80% at 50% 45%, rgba(6, 24, 30, 0.3), rgba(3, 14, 18, 0.62));
  color: var(--text);
  font: inherit;
  cursor: pointer;
  touch-action: none;
  outline: none;
  -webkit-tap-highlight-color: transparent;
  animation: surface 2.5s ease-out both;
}

/* 水の底から浮かび上がる。はじめは池がほとんど見えない */
@keyframes surface {
  from {
    background-color: rgba(3, 14, 18, 0.92);
  }

  to {
    background-color: rgba(3, 14, 18, 0);
  }
}

.content {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

/* 一つずつ、少し下からふわっと浮かんでくる */
/*
 * 浮かび終わったら、動きの指定を残さない（backwards）。終わったあとも残しておくと、スマホの Safari では
 * 文字が別の層のまま描かれ続け、しばらくしてぼやけることがあった（「コイにエサやるだけ」で起きた）
 */
.mark,
.title,
.tagline,
.prompt {
  animation: rise 1.4s ease-out backwards;
}

.mark {
  animation-delay: 0.4s;
}

.title {
  animation-delay: 0.8s;
}

.tagline {
  animation: rise-clear 1.4s ease-out 1.2s backwards;
}

.prompt {
  animation:
    rise-clear 1.4s ease-out 2s backwards,
    breathe 3.2s ease-in-out 3.4s infinite;
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(0.75rem);
    filter: blur(6px);
  }

  to {
    opacity: 1;
    transform: none;
    filter: blur(0);
  }
}

/* 細い字は、ぼかしから戻すとにじみが残りやすいので、ぼかさずに浮かべる */
@keyframes rise-clear {
  from {
    opacity: 0;
    transform: translateY(0.75rem);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* タップを待つあいだ、案内がゆっくり呼吸する */
@keyframes breathe {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.45;
  }
}

.mark {
  width: 5rem;
  height: 5rem;
  margin-bottom: 0.75rem;
  overflow: visible;
}

.mark .pellet {
  fill: #e0a458;
}

/* 波紋は、エサのまわりから3つずれて、ずっとゆっくり広がり続ける */
.mark .wave {
  fill: none;
  stroke: rgba(220, 245, 240, 0.8);
  stroke-width: 1.2;
  transform-origin: 40px 40px;
  animation: spread 4.5s ease-out infinite;
}

.mark .wave-2 {
  animation-delay: 1.5s;
}

.mark .wave-3 {
  animation-delay: 3s;
}

@keyframes spread {
  from {
    opacity: 0.9;
    transform: scale(0.6);
  }

  to {
    opacity: 0;
    transform: scale(3.2);
  }
}

.title {
  font-family: var(--font-hand);
  font-size: clamp(3.25rem, 14vw, 5.5rem);
  font-weight: 400;
  font-synthesis: none;
  line-height: 1.1;
  letter-spacing: 0.02em;
  text-shadow: 0 2px 24px rgba(0, 20, 26, 0.45);
}

.tagline {
  margin-top: 0.6rem;
  color: rgba(232, 243, 241, 0.86);
  font-family: var(--font-hand);
  font-size: clamp(1.1rem, 4.8vw, 1.45rem);
  font-weight: 400;
  font-synthesis: none;
  letter-spacing: 0.2em;
  /* 字間を空けたぶん、右に寄って見えないよう、最後の字のうしろの空きを打ち消す */
  margin-right: -0.2em;
  text-shadow: 0 1px 4px rgba(0, 20, 26, 0.55);
}

.prompt {
  margin-top: clamp(3rem, 14vh, 6rem);
  padding: 0.55rem 1.4rem;
  border: 1px solid rgba(220, 245, 240, 0.28);
  border-radius: 999px;
  /*
   * 後ろをぼかす効果（backdrop-filter）は付けない。明滅する枠に付けると、スマホの Safari で
   * まわりの文字までにじむことがある。そのぶん、枠の色を少し濃くする
   */
  background: rgba(8, 30, 36, 0.5);
  font-family: var(--font-hand);
  font-size: 1rem;
  font-synthesis: none;
  letter-spacing: 0.18em;
}

.mouse-only {
  display: none;
}

@media (hover: hover) and (pointer: fine) {
  .touch-only {
    display: none;
  }

  .mouse-only {
    display: inline;
  }
}

/* はじめるとき：全体がふわっと薄れ、文字は少し大きくなりながら水に溶けるように消える */
.intro-leave-active {
  /* 消えていくあいだのタップは、後ろの池に届ける（もう一度はじめない） */
  pointer-events: none;
  transition: opacity 1.2s ease;
}

.intro-leave-active .content {
  transition:
    transform 1.2s ease,
    filter 1.2s ease;
}

.intro-leave-to {
  opacity: 0;
}

.intro-leave-to .content {
  transform: scale(1.06);
  filter: blur(8px);
}

/* 動きを控える設定では、浮かぶ・呼吸する・広がる動きを止めて、はじめから見せる */
@media (prefers-reduced-motion: reduce) {
  .intro,
  .mark,
  .title,
  .tagline,
  .prompt,
  .mark .wave {
    animation: none;
  }

  .mark .wave-2,
  .mark .wave-3 {
    display: none;
  }

  .mark .wave-1 {
    transform: scale(1.8);
    opacity: 0.6;
  }
}
</style>
