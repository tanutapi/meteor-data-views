/** Library themes: `auto` follows the operating system. */
export type UinTheme = 'light' | 'dark' | 'auto';

export const THEME_STORAGE_KEY = 'uin-theme';
const THEMES: readonly UinTheme[] = ['light', 'dark', 'auto'];

export interface SetThemeOptions {
  /** Element to theme. Default: `<html>`, i.e. the whole page. */
  target?: HTMLElement;
  /** Also save the choice in localStorage, so `restoreTheme()` applies it next time. */
  remember?: boolean;
}

/** Switches the library's light / dark theme, e.g. `setTheme('dark')`. */
export function setTheme(theme: UinTheme, { target = document.documentElement, remember = false }: SetThemeOptions = {}) {
  if (!THEMES.includes(theme)) throw new Error(`ui-next: unknown theme "${theme}"`);
  target.setAttribute('data-uin-theme', theme);
  if (remember) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* storage unavailable (private mode) */
    }
  }
}

/** The theme currently set on `target` (default `<html>`); `light` when none is set. */
export function getTheme(target: HTMLElement = document.documentElement): UinTheme {
  const t = target.getAttribute('data-uin-theme') as UinTheme | null;
  return t && THEMES.includes(t) ? t : 'light';
}

/** Applies the theme saved by `setTheme(..., { remember: true })`, or `fallback`. */
export function restoreTheme(fallback: UinTheme = 'light', target: HTMLElement = document.documentElement): UinTheme {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  const theme = saved && THEMES.includes(saved as UinTheme) ? (saved as UinTheme) : fallback;
  setTheme(theme, { target });
  return theme;
}
