import { useEffect, useRef } from 'react';

/**
 * A crisp canvas of a given CSS size: `draw` gets a context already scaled for the
 * screen's pixel density, plus the CSS width and height.
 */
export function CanvasView({
  width,
  height,
  draw,
  className,
  title,
  onClick,
}: {
  width: number;
  height: number;
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void;
  className?: string;
  title?: string;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    draw(g, width, height);
  });
  return (
    <canvas
      ref={ref}
      className={className}
      style={{ width, height }}
      title={title}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && onClick() : undefined}
    />
  );
}

/** Draws a processed picture centred and contained in the box. */
export function drawContain(g: CanvasRenderingContext2D, src: HTMLCanvasElement, w: number, h: number, pad = 0) {
  const s = Math.min((w - 2 * pad) / src.width, (h - 2 * pad) / src.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, (w - src.width * s) / 2, (h - src.height * s) / 2, src.width * s, src.height * s);
}
