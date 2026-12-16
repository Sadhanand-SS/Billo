'use client';

import * as React from 'react';
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
  useReducedMotion,
} from 'motion/react';

export function BilloMotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/**
 * §9.7 Tab & page change: cross-fade (120 ms, opacity only).
 */
export function BilloPageFade({
  children,
  keyId,
}: {
  children: React.ReactNode;
  keyId?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <m.div
      key={keyId}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: prefersReduced ? 0.08 : 0.12, ease: 'easeOut' }}
    >
      {children}
    </m.div>
  );
}

/**
 * §9.7 List insert / remove: fade + 8 px slide (180 ms, transform & opacity only).
 */
export function BilloListRowMotion({
  children,
  itemKey,
}: {
  children: React.ReactNode;
  itemKey: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <m.div
      key={itemKey}
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
      transition={{ duration: prefersReduced ? 0.08 : 0.18, ease: 'easeOut' }}
    >
      {children}
    </m.div>
  );
}

/**
 * §9.7 Settle-up success check-mark draw (300 ms SVG pathLength).
 */
export function BilloSuccessCheckmark({ size = 28 }: { size?: number }) {
  const prefersReduced = useReducedMotion();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <m.circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="2"
        initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: prefersReduced ? 0 : 0.22, ease: 'easeOut' }}
      />
      <m.path
        d="M7.5 12.5L10.5 15.5L16.5 9"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{
          duration: prefersReduced ? 0 : 0.3,
          delay: prefersReduced ? 0 : 0.08,
          ease: 'easeOut',
        }}
      />
    </svg>
  );
}

/**
 * §9.7 Balance amount count-up (<= 400 ms; disabled under reduced motion).
 */
export function BilloCountUpINR({
  paise,
  format,
}: {
  paise: number;
  format: (valuePaise: number) => string;
}) {
  const prefersReduced = useReducedMotion();
  const [displayPaise, setDisplayPaise] = React.useState(paise);
  const prevRef = React.useRef(paise);

  React.useEffect(() => {
    const from = prevRef.current;
    const to = paise;
    prevRef.current = to;

    if (prefersReduced || from === to) {
      setDisplayPaise(to);
      return;
    }

    const duration = 360;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayPaise(Math.round(from + (to - from) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [paise, prefersReduced]);

  return <>{format(displayPaise)}</>;
}

export { AnimatePresence };
