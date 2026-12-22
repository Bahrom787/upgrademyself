import { useEffect, useRef } from 'react';
import { useSettings } from '@/data/queries';

const CELL = 48;
const RADIUS = 190;
const FADE_MS = 900;

/**
 * The backdrop grid lights up around the pointer. Nothing is drawn while the pointer is
 * still: the loop starts on movement and stops once the glow has faded. Off for touch
 * screens, reduced motion and when the person turned it off.
 */
export function HoloBackdrop() {
  const settings = useSettings();
  const canvas = useRef<HTMLCanvasElement>(null);
  const enabled = settings.appearance.backdrop === 'interactive' && settings.motion === 'full';

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!enabled || !element || !context) return;
    const fine = window.matchMedia('(pointer: fine)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    let frame = 0;
    let lastMove = 0;
    let x = 0;
    let y = 0;
    let color = '';

    const resize = (): void => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      element.width = Math.round(window.innerWidth * ratio);
      element.height = Math.round(window.innerHeight * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const draw = (now: number): void => {
      const energy = 1 - (now - lastMove) / FADE_MS;
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (energy <= 0) {
        frame = 0;
        return;
      }
      context.fillStyle = color;
      context.strokeStyle = color;
      const left = Math.floor((x - RADIUS) / CELL) * CELL;
      const top = Math.floor((y - RADIUS) / CELL) * CELL;
      for (let gx = left; gx <= x + RADIUS; gx += CELL) {
        for (let gy = top; gy <= y + RADIUS; gy += CELL) {
          const near = 1 - Math.hypot(gx - x, gy - y) / RADIUS;
          if (near <= 0) continue;
          const strength = near * near * energy;
          // A small cross at every grid crossing, brighter close to the pointer.
          context.globalAlpha = strength * 0.9;
          const arm = 2 + near * 5;
          context.lineWidth = 1;
          context.beginPath();
          context.moveTo(gx - arm, gy + 0.5);
          context.lineTo(gx + arm, gy + 0.5);
          context.moveTo(gx + 0.5, gy - arm);
          context.lineTo(gx + 0.5, gy + arm);
          context.stroke();
          context.globalAlpha = strength * 0.5;
          context.fillRect(gx - 1, gy - 1, 3, 3);
        }
      }
      context.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };

    const onMove = (event: PointerEvent): void => {
      if (!fine.matches || calm.matches || event.pointerType !== 'mouse') return;
      x = event.clientX;
      y = event.clientY;
      lastMove = performance.now();
      if (frame === 0) {
        // Read once per burst of movement, so a theme change is picked up.
        color = getComputedStyle(document.documentElement).getPropertyValue('--sys-primary').trim();
        frame = requestAnimationFrame(draw);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      if (frame !== 0) cancelAnimationFrame(frame);
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <canvas ref={canvas} className="app-holo" aria-hidden="true" data-testid="holo-backdrop" />
  );
}
