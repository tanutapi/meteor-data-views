import { useEffect, useState } from 'react';

/** Width below which components switch to their phone layout (matches styles.css). */
export const SMALL_SCREEN_QUERY = '(max-width: 767.98px)';

/** True on phone-sized screens; updates when the window is resized. */
export function useIsSmall(query: string = SMALL_SCREEN_QUERY): boolean {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches;
  const [small, setSmall] = useState(get);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia(query);
    const onChange = () => setSmall(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return small;
}
