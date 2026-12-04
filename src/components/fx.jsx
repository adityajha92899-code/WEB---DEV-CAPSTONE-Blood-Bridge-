import { useEffect, useRef, useState } from 'react';

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Card that leans toward the pointer (mouse only, off with reduced motion)
export function Tilt({ children, className = '', max = 7 }) {
  const ref = useRef(null);
  const move = (e) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return;
    const el = ref.current;
    const b = el.getBoundingClientRect();
    const px = (e.clientX - b.left) / b.width;
    const py = (e.clientY - b.top) / b.height;
    el.style.setProperty('--ry', ((px - 0.5) * max * 2).toFixed(2) + 'deg');
    el.style.setProperty('--rx', ((0.5 - py) * max * 2).toFixed(2) + 'deg');
    el.style.setProperty('--gx', (px * 100).toFixed(0) + '%');
    el.style.setProperty('--gy', (py * 100).toFixed(0) + '%');
  };
  const leave = () => { ref.current.style.setProperty('--rx', '0deg'); ref.current.style.setProperty('--ry', '0deg'); };
  return <div ref={ref} className={'tilt ' + className} onPointerMove={move} onPointerLeave={leave}>{children}</div>;
}

export function CountUp({ value, ms = 1200 }) {
  const [n, setN] = useState(reducedMotion() ? value : 0);
  useEffect(() => {
    if (reducedMotion()) { setN(value); return undefined; }
    let raf;
    let t0;
    const step = (t) => {
      if (t0 === undefined) t0 = t;
      const k = Math.min(1, (t - t0) / ms);
      setN(Math.round(value * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{n}</>;
}
