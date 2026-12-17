<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import PondCanvas from './components/PondCanvas.vue'
import PondMenu from './components/PondMenu.vue'
import { loadSettings, saveSettings } from './view/settings'

/** 一度エサをあげたら、案内を消す */
const hasFed = ref(false)

/** 音を消しているか。次に開いたときも同じにする */
const muted = ref(loadSettings().muted)
watch(muted, (value) => saveSettings({ muted: value }))

/** メニューを開いているか。開いているあいだ、後ろの池・ボタンは操作できない（inert） */
const menuOpen = ref(false)
const menuButton = useTemplateRef<HTMLButtonElement>('menuButton')

/** 閉じたら、フォーカスをメニューボタンに戻す（キーボードで使う人が迷わないように） */
async function closeMenu(): Promise<void> {
  menuOpen.value = false
  await nextTick()
  menuButton.value?.focus()
}
</script>

<template>
  <main class="app">
    <h1 class="visually-hidden">
      pond-simu
    </h1>
    <PondCanvas
      :muted="muted"
      :inert="menuOpen"
      @feed="hasFed = true"
    />
    <button
      ref="menuButton"
      type="button"
      class="menu-button"
      aria-label="メニュー"
      aria-haspopup="dialog"
      :aria-expanded="menuOpen"
      :inert="menuOpen"
      @click="menuOpen = true"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M5 7.5h14M5 12h14M5 16.5h14" />
      </svg>
    </button>
    <p
      class="hint"
      :class="{ 'is-hidden': hasFed }"
    >
      <!-- 改行が空白になって「タップして エサ」と間が空かないよう、1行に書く -->
      <span class="hint-touch">水面をタップして</span><span class="hint-mouse">水面をクリックして</span>エサをあげよう
    </p>
    <PondMenu
      v-model:muted="muted"
      :open="menuOpen"
      @close="closeMenu"
    />
  </main>
</template>

<style scoped>
.app {
  position: relative;
  height: 100dvh;
  overflow: hidden;
}

.menu-button {
  position: absolute;
  top: calc(0.75rem + env(safe-area-inset-top));
  right: calc(0.75rem + env(safe-area-inset-right));
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(8, 30, 36, 0.45);
  color: var(--text);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.menu-button svg {
  width: 1.4rem;
  height: 1.4rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.menu-button:focus-visible {
  outline: 2px solid rgba(220, 245, 240, 0.9);
  outline-offset: 2px;
}

.hint {
  position: absolute;
  left: 50%;
  bottom: calc(1.5rem + env(safe-area-inset-bottom));
  margin: 0;
  padding: 0.5rem 1rem;
  border-radius: 999px;
  background: rgba(8, 30, 36, 0.55);
  color: var(--text);
  font-size: 0.9rem;
  white-space: nowrap;
  transform: translateX(-50%);
  /* 案内の上をタップしても、池にエサが落ちるように */
  pointer-events: none;
  transition: opacity 0.6s ease;
}

.hint.is-hidden {
  opacity: 0;
}

.hint-mouse {
  display: none;
}

@media (hover: hover) and (pointer: fine) {
  .hint-touch {
    display: none;
  }

  .hint-mouse {
    display: inline;
  }
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
