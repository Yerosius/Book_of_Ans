import { useEffect, useState } from 'react';

const PORTRAIT_PHONE_QUERY = '(max-width: 767px) and (orientation: portrait)';

/**
 * Tracks whether the viewport matches a narrow portrait phone so the
 * half-page camera-pan rig and one-time landscape hint engage only there.
 */
export function useIsPortraitPhone(): boolean {
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(PORTRAIT_PHONE_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(PORTRAIT_PHONE_QUERY);
    const update = () => setIsPortrait(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  return isPortrait;
}
