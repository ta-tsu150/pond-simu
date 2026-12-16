/**
 * 遊ぶ人の設定。localStorage に版番号つきで保存する。形を変えたら版を上げ、古い版の読み替えを書く
 */
export interface Settings {
  muted: boolean
}

const KEY = 'pond-simu:settings'
const VERSION = 1

const DEFAULTS: Settings = { muted: false }

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULTS }
    const saved: unknown = JSON.parse(raw)
    if (typeof saved !== 'object' || saved === null) return { ...DEFAULTS }
    const { version, muted } = saved as { version?: unknown; muted?: unknown }
    if (version !== VERSION) return { ...DEFAULTS }
    return { muted: typeof muted === 'boolean' ? muted : DEFAULTS.muted }
  } catch {
    // 保存できない設定（プライベートブラウズなど）でも遊べるように
    return { ...DEFAULTS }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ version: VERSION, ...settings }))
  } catch {
    // 保存できなくても、その場では設定どおりに動く
  }
}
