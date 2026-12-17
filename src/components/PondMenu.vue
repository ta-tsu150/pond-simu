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
        aria-labelledby="menu-title"
      >
        <header class="head">
          <h2
            id="menu-title"
            class="title"
          >
            メニュー
          </h2>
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
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <button
          type="button"
          class="row"
          role="switch"
          :aria-checked="!muted"
          @click="emit('update:muted', !muted)"
        >
          <svg
            class="row-icon"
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
          <span class="row-label">サウンド</span>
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
          <svg
            class="row-icon"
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
          <span class="row-label">遊び方</span>
          <svg
            class="chevron"
            :class="{ 'is-open': showHowTo }"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M8 10l4 4 4-4" />
          </svg>
        </button>
        <div
          v-show="showHowTo"
          id="menu-howto"
          class="howto"
        >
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

        <a
          class="row"
          :href="PLAYGROUND_HREF"
        >
          <svg
            class="row-icon"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <rect
              x="4"
              y="4"
              width="6.5"
              height="6.5"
              rx="1.5"
            />
            <rect
              x="13.5"
              y="4"
              width="6.5"
              height="6.5"
              rx="1.5"
            />
            <rect
              x="4"
              y="13.5"
              width="6.5"
              height="6.5"
              rx="1.5"
            />
            <rect
              x="13.5"
              y="13.5"
              width="6.5"
              height="6.5"
              rx="1.5"
            />
          </svg>
          <span class="row-label">Playground へ戻る</span>
          <svg
            class="chevron chevron-side"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M10 8l4 4-4 4" />
          </svg>
        </a>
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
  background: rgba(4, 18, 22, 0.28);
  touch-action: none;
}

/* 右上のボタンと同じ、水に溶ける半透明の色。後ろの池をぼかして、文字を読みやすくする */
.panel {
  width: min(22rem, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 0.75rem;
  border: 1px solid rgba(220, 245, 240, 0.14);
  border-radius: 1.25rem;
  background: rgba(8, 30, 36, 0.62);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
  touch-action: pan-y;
  outline: none;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0 0.5rem 0.5rem;
}

.title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.close {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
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
  width: 1.3rem;
  height: 1.3rem;
}

.row svg .fill {
  fill: currentColor;
  stroke: none;
}

.row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  min-height: 3.25rem;
  padding: 0.5rem 0.75rem;
  border: 0;
  border-radius: 0.85rem;
  background: rgba(220, 245, 240, 0.06);
  color: var(--text);
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.row + .row,
.howto + .row {
  margin-top: 0.5rem;
}

.row:active {
  background: rgba(220, 245, 240, 0.12);
}

@media (hover: hover) and (pointer: fine) {
  .row:hover,
  .close:hover {
    background: rgba(220, 245, 240, 0.12);
  }
}

.row-icon {
  flex: none;
  width: 1.4rem;
  height: 1.4rem;
}

.row-label {
  flex: 1;
}

.chevron {
  flex: none;
  width: 1.2rem;
  height: 1.2rem;
  color: var(--text-muted);
  transition: transform 0.2s ease;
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
  transition: background-color 0.2s ease;
}

.switch.is-on {
  justify-content: flex-start;
  background: rgba(102, 196, 176, 0.75);
}

.switch:not(.is-on) {
  justify-content: flex-end;
}

.switch-text {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.knob {
  position: absolute;
  top: 0.2rem;
  left: 0.2rem;
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 999px;
  background: #f4fbf9;
  transition: transform 0.2s ease;
}

.switch.is-on .knob {
  transform: translateX(1.75rem);
}

.howto {
  margin-top: 0.25rem;
  padding: 0.25rem 0.75rem 0.25rem 0.5rem;
  color: var(--text-muted);
  font-size: 0.875rem;
  line-height: 1.7;
}

.howto ul {
  margin: 0;
  padding-left: 1.25rem;
}

.howto li + li {
  margin-top: 0.35rem;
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
  outline-offset: 2px;
}

/* 開くとき・閉じるときのフェード。メニューは少しだけ大きさも変える */
.menu-enter-active,
.menu-leave-active {
  transition: opacity 0.25s ease;
}

.menu-enter-active .panel,
.menu-leave-active .panel {
  transition: transform 0.25s ease;
}

.menu-enter-from,
.menu-leave-to {
  opacity: 0;
}

.menu-enter-from .panel,
.menu-leave-to .panel {
  transform: scale(0.96);
}
</style>
