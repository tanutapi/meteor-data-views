/** Library themes: `auto` follows the operating system. */
export type MdvTheme = 'light' | 'dark' | 'auto';

export const THEME_STORAGE_KEY = 'mdv-theme';
const THEMES: readonly MdvTheme[] = ['light', 'dark', 'auto'];

export interface SetThemeOptions {
  /** Element to theme. Default: `<html>`, i.e. the whole page. */
  target?: HTMLElement;
  /** Also save the choice in localStorage, so `restoreTheme()` applies it next time. */
  remember?: boolean;
}

/** Switches the library's light / dark theme, e.g. `setTheme('dark')`. */
export function setTheme(theme: MdvTheme, { target = document.documentElement, remember = false }: SetThemeOptions = {}) {
  if (!THEMES.includes(theme)) throw new Error(`meteor-data-views: unknown theme "${theme}"`);
  target.setAttribute('data-mdv-theme', theme);
  if (remember) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* storage unavailable (private mode) */
    }
  }
}

/** The theme currently set on `target` (default `<html>`); `light` when none is set. */
export function getTheme(target: HTMLElement = document.documentElement): MdvTheme {
  const t = target.getAttribute('data-mdv-theme') as MdvTheme | null;
  return t && THEMES.includes(t) ? t : 'light';
}

/** Applies the theme saved by `setTheme(..., { remember: true })`, or `fallback`. */
export function restoreTheme(fallback: MdvTheme = 'light', target: HTMLElement = document.documentElement): MdvTheme {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  const theme = saved && THEMES.includes(saved as MdvTheme) ? (saved as MdvTheme) : fallback;
  setTheme(theme, { target });
  return theme;
}
