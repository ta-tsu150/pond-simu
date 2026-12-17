<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from 'vue'

/**
 * 右上のメニューボタンから開く、画面中央のメニュー。音の切り替え・遊び方・Playground へ戻る。
 * 開くとき・閉じるときはフェードする。開いているあいだは、後ろの池にエサが落ちない（覆いがタップを受ける）
 */
const props = defineProps<{ open: boolean; muted: boolean }>()
const emit = defineEmits<{ close: []; 'update:muted': [muted: boolean] }>()

/**
 * 作者のほかの作品を並べたページ（ポートフォリオの Playground）。TerraClue と同じく、
 * 同じ ta-tsu150.github.io の中にあるので、パスだけで書く。「前のページへ戻る」にしないのは、
 * 共有リンクから直接来た人には戻る先がないから
 */
const PLAYGROUND_HREF = '/playground/'

const panel = useTemplateRef<HTMLElement>('panel')
const showHowTo = ref(false)

// 開いたら、メニューそのものにフォーカスを移す（キーボードや読み上げで使う人が、すぐ中を操作できるように）。
// 中のボタンに移すと、タップで開いたときも × に枠が出てしまう
watch(
  () => props.open,
  async (open) => {
    if (!open) return
    showHowTo.value = false
    await nextTick()
    panel.value?.focus()
  },
)

/** Esc で閉じる。Tab はメニューの中だけを回る */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key !== 'Tab' || !panel.value) return
  const items = [...panel.value.querySelectorAll<HTMLElement>('button, a')]
  const first = items[0]
  const last = items.at(-1)
  if (!first || !last) return
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
</script>

<template>
  <Transition name="menu">
    <div
      v-if="open"
      class="overlay"
      @click.self="emit('close')"
      @keydown="onKeydown"
    >
      <section
        ref="panel"
        class="panel"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        aria-label="メニュー"
      >
        <header class="head">
          <!-- 水面に落ちたエサと、広がる波紋のしるし -->
          <svg
            class="mark"
            viewBox="0 0 40 40"
            aria-hidden="true"
          >
            <circle
              cx="20"
              cy="20"
              r="17"
              class="ring ring-outer"
            />
            <circle
              cx="20"
              cy="20"
              r="11"
              class="ring"
            />
            <circle
              cx="20"
              cy="20"
              r="4"
              class="pellet"
            />
          </svg>
          <div class="brand">
            <p class="title">
              pond-simu
            </p>
            <p class="tagline">
              コイにエサやるだけ
            </p>
          </div>
          <button
            type="button"
            class="close"
            aria-label="メニューを閉じる"
            @click="emit('close')"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M7 7l10 10M17 7L7 17" />
            </svg>
          </button>
        </header>

        <!-- 見出しと中身のあいだの、ゆるいさざなみ -->
        <svg
          class="wave"
          viewBox="0 0 240 8"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 4 Q 10 0 20 4 T 40 4 T 60 4 T 80 4 T 100 4 T 120 4 T 140 4 T 160 4 T 180 4 T 200 4 T 220 4 T 240 4" />
        </svg>

        <div class="list">
          <button
            type="button"
            class="row"
            role="switch"
            :aria-checked="!muted"
            @click="emit('update:muted', !muted)"
          >
            <span
              class="badge"
              :class="{ 'is-lit': !muted }"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"
                  class="fill"
                />
                <template v-if="muted">
                  <path d="M16 9.5l5 5M21 9.5l-5 5" />
                </template>
                <template v-else>
                  <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
                  <path d="M18 6.5a7.8 7.8 0 0 1 0 11" />
                </template>
              </svg>
            </span>
            <span class="row-text">
              <span class="row-label">サウンド</span>
              <span class="row-note">{{ muted ? '音を消しています' : '水の音と、エサの音' }}</span>
            </span>
            <span
              class="switch"
              :class="{ 'is-on': !muted }"
              aria-hidden="true"
            >
              <span class="switch-text">{{ muted ? 'OFF' : 'ON' }}</span>
              <span class="knob" />
            </span>
          </button>

          <button
            type="button"
            class="row"
            :aria-expanded="showHowTo"
            aria-controls="menu-howto"
            @click="showHowTo = !showHowTo"
          >
            <span class="badge">
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="8.5"
                />
                <path d="M9.8 9.6a2.3 2.3 0 1 1 3.2 2.1c-.7.3-1 .8-1 1.5v.4" />
                <circle
                  cx="12"
                  cy="16.6"
                  r="0.6"
                  class="fill"
                />
              </svg>
            </span>
            <span class="row-text">
              <span class="row-label">遊び方</span>
            </span>
            <svg
              class="chevron"
              :class="{ 'is-open': showHowTo }"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M8 10l4 4 4-4" />
            </svg>
          </button>
          <!-- 高さを 0 から中身ぶんまで、ふわっと開く。閉じているあいだは inert で、読み上げやフォーカスに入らない -->
          <div
            id="menu-howto"
            class="howto"
            :class="{ 'is-open': showHowTo }"
            :inert="!showHowTo"
          >
            <div class="howto-inner">
              <ul>
                <li>
                  <span class="touch-only">水面をタップすると</span><span class="mouse-only">水面をクリックすると</span>エサが落ちて、鯉が食べに来ます。
                </li>
                <li>睡蓮の葉に乗ったエサは、鯉が下からつついて落とすまで食べられません。</li>
                <li>食べられなかったエサは、しばらくすると沈んでいきます。</li>
                <li>時間がたつと光が移り変わり、ときどき雨や風も来ます。のんびり眺めてください。</li>
                <li class="mouse-only">
                  キーボードでは、池を選んで Enter キーかスペースキーでエサをあげられます。
                </li>
              </ul>
            </div>
          </div>

          <a
            class="row"
            :href="PLAYGROUND_HREF"
          >
            <span class="badge">
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <rect
                  x="4.5"
                  y="4.5"
                  width="6"
                  height="6"
                  rx="1.6"
                />
                <rect
                  x="13.5"
                  y="4.5"
                  width="6"
                  height="6"
                  rx="1.6"
                />
                <rect
                  x="4.5"
                  y="13.5"
                  width="6"
                  height="6"
                  rx="1.6"
                />
                <rect
                  x="13.5"
                  y="13.5"
                  width="6"
                  height="6"
                  rx="1.6"
                />
              </svg>
            </span>
            <span class="row-text">
              <span class="row-label">Playground へ戻る</span>
              <span class="row-note">ほかの作品も見る</span>
            </span>
            <svg
              class="chevron"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M10 8l4 4-4 4" />
            </svg>
          </a>
        </div>
      </section>
    </div>
  </Transition>
</template>

<style scoped>
/* 池を少しだけ暗くする覆い。ここをタップすると閉じる（エサは落ちない） */
.overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  padding: calc(1rem + env(safe-area-inset-top)) calc(1rem + env(safe-area-inset-right)) calc(1rem + env(safe-area-inset-bottom))
    calc(1rem + env(safe-area-inset-left));
  background: radial-gradient(ellipse at center, rgba(4, 18, 22, 0.12), rgba(4, 18, 22, 0.34));
  touch-action: none;
}

/*
 * 水になじむ半透明。上が少し明るく下が深い、池の水と同じ向きのグラデーションにし、
 * 縁の上側にだけ光を受けたような細い線を入れる。後ろの池はぼかして、文字を読みやすくする
 */
.panel {
  position: relative;
  width: min(22rem, 100%);
  max-height: 100%;
  overflow: hidden auto;
  padding: 1rem 0.85rem 0.85rem;
  border: 1px solid rgba(220, 245, 240, 0.12);
  border-radius: 1.5rem;
  background: linear-gradient(165deg, rgba(26, 74, 82, 0.5), rgba(6, 28, 34, 0.56) 70%);
  -webkit-backdrop-filter: blur(14px) saturate(1.15);
  backdrop-filter: blur(14px) saturate(1.15);
  box-shadow:
    inset 0 1px 0 rgba(230, 250, 245, 0.18),
    0 18px 50px rgba(0, 10, 14, 0.35);
  touch-action: pan-y;
  outline: none;
}

/* 右上の隅に、水面に広がる波紋の飾り */
.panel::before {
  content: '';
  position: absolute;
  top: -5.5rem;
  right: -5.5rem;
  width: 12rem;
  height: 12rem;
  border-radius: 50%;
  background: repeating-radial-gradient(circle, transparent 0 1.1rem, rgba(220, 245, 240, 0.07) 1.1rem 1.2rem);
  mask-image: radial-gradient(circle, #000 30%, transparent 70%);
  pointer-events: none;
}

.head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0 0 0 0.35rem;
}

.mark {
  flex: none;
  width: 2.4rem;
  height: 2.4rem;
}

.mark .ring {
  fill: none;
  stroke: rgba(220, 245, 240, 0.55);
  stroke-width: 1.4;
}

.mark .ring-outer {
  stroke: rgba(220, 245, 240, 0.25);
}

.mark .pellet {
  fill: #e0a458;
}

.brand {
  flex: 1;
  min-width: 0;
}

.title {
  margin: 0;
  font-family: var(--font-hand);
  font-size: 1.35rem;
  font-weight: 400;
  font-synthesis: none;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.tagline {
  margin: 0.1rem 0 0;
  color: var(--text-muted);
  font-family: var(--font-hand);
  font-size: 0.85rem;
  font-synthesis: none;
  letter-spacing: 0.08em;
}

.close {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(220, 245, 240, 0.08);
  color: var(--text);
  cursor: pointer;
  transition: background-color 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}

.close svg,
.row svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.close svg {
  width: 1.15rem;
  height: 1.15rem;
}

.wave {
  display: block;
  width: 100%;
  height: 0.5rem;
  margin: 0.8rem 0 0.75rem;
  fill: none;
  stroke: rgba(220, 245, 240, 0.18);
  stroke-width: 1;
}

/* 項目をひとまとめにした、少し明るい水の板 */
.list {
  position: relative;
  border-radius: 1.1rem;
  background: rgba(220, 245, 240, 0.05);
  overflow: hidden;
}

.row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.8rem;
  width: 100%;
  min-height: 3.6rem;
  padding: 0.6rem 0.85rem 0.6rem 0.7rem;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}

/* 項目のあいだの細い線。アイコンの右から引く */
.row + .row::before,
.howto + .row::before {
  content: '';
  position: absolute;
  top: 0;
  right: 0.85rem;
  left: 3.75rem;
  height: 1px;
  background: rgba(220, 245, 240, 0.09);
}

.row:active {
  background: rgba(220, 245, 240, 0.08);
}

@media (hover: hover) and (pointer: fine) {
  .row:hover {
    background: rgba(220, 245, 240, 0.07);
  }

  .close:hover {
    background: rgba(220, 245, 240, 0.16);
  }
}

/* アイコンを載せる、水底の小石のような丸 */
.badge {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 999px;
  background: radial-gradient(circle at 35% 30%, rgba(220, 245, 240, 0.2), rgba(220, 245, 240, 0.06));
  box-shadow: inset 0 0 0 1px rgba(220, 245, 240, 0.1);
  transition:
    background 0.3s ease,
    color 0.3s ease;
}

.badge.is-lit {
  background: radial-gradient(circle at 35% 30%, rgba(140, 220, 200, 0.55), rgba(70, 160, 145, 0.25));
}

.badge svg {
  width: 1.2rem;
  height: 1.2rem;
}

.row svg .fill {
  fill: currentColor;
  stroke: none;
}

.row-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.row-label {
  font-size: 0.95rem;
  font-weight: 600;
}

.row-note {
  color: var(--text-muted);
  font-size: 0.72rem;
  line-height: 1.4;
}

.chevron {
  flex: none;
  width: 1.2rem;
  height: 1.2rem;
  color: var(--text-muted);
  transition: transform 0.35s ease;
}

.chevron.is-open {
  transform: rotate(180deg);
}

.switch {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  width: 3.5rem;
  height: 1.75rem;
  padding: 0 0.5rem;
  border-radius: 999px;
  background: rgba(220, 245, 240, 0.16);
  transition:
    background-color 0.25s ease,
    box-shadow 0.25s ease;
}

.switch.is-on {
  justify-content: flex-start;
  background: rgba(102, 196, 176, 0.8);
  box-shadow: 0 0 14px rgba(120, 220, 196, 0.35);
}

.switch:not(.is-on) {
  justify-content: flex-end;
}

.switch-text {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.knob {
  position: absolute;
  top: 0.2rem;
  left: 0.2rem;
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 999px;
  background: #f4fbf9;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  transition: transform 0.25s ease;
}

.switch.is-on .knob {
  transform: translateX(1.75rem);
}

/* 遊び方。高さを 0fr から 1fr へ動かして、ふわっと開く */
.howto {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows 0.4s ease,
    opacity 0.3s ease;
}

.howto.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
  transition:
    grid-template-rows 0.4s ease,
    opacity 0.35s ease 0.08s;
}

.howto-inner {
  min-height: 0;
  overflow: hidden;
}

.howto ul {
  margin: 0;
  padding: 0.1rem 1rem 0.85rem 3.75rem;
  color: var(--text-muted);
  font-size: 0.84rem;
  line-height: 1.7;
}

.howto li + li {
  margin-top: 0.35rem;
}

.howto li::marker {
  color: #e0a458;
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

  li.mouse-only {
    display: list-item;
  }
}

.close:focus-visible,
.row:focus-visible {
  outline: 2px solid rgba(220, 245, 240, 0.9);
  outline-offset: -2px;
}

.close:focus-visible {
  outline-offset: 2px;
}

/* 開くとき・閉じるときのフェード。メニューは少し下から浮かび上がる */
.menu-enter-active,
.menu-leave-active {
  transition: opacity 0.3s ease;
}

.menu-enter-active .panel,
.menu-leave-active .panel {
  transition: transform 0.3s ease;
}

.menu-enter-from,
.menu-leave-to {
  opacity: 0;
}

.menu-enter-from .panel,
.menu-leave-to .panel {
  transform: translateY(0.6rem) scale(0.97);
}
</style>
