import { useEffect, useRef } from "react";

const MAX_NOISE_DPR = 1.5;

/**
 * Renders a static tileable film-grain canvas once on mount and on resize.
 * Avoids continuous requestAnimationFrame loops that starve mobile CPUs and delay taps.
 */
function Noise({
  patternSize = 180,
  patternScaleX = 1,
  patternScaleY = 1,
  patternAlpha = 15,
}: {
  patternSize?: number;
  patternScaleX?: number;
  patternScaleY?: number;
  patternRefreshInterval?: number;
  patternAlpha?: number;
}) {
  const grainRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = grainRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const patternCanvas = document.createElement("canvas");
    patternCanvas.width = patternSize;
    patternCanvas.height = patternSize;
    const patternCtx = patternCanvas.getContext("2d");
    if (!patternCtx) return;

    const patternData = patternCtx.createImageData(patternSize, patternSize);
    const totalBytes = patternSize * patternSize * 4;
    for (let i = 0; i < totalBytes; i += 4) {
      const value = Math.floor(Math.random() * 255);
      patternData.data[i] = value;
      patternData.data[i + 1] = value;
      patternData.data[i + 2] = value;
      patternData.data[i + 3] = patternAlpha;
    }
    patternCtx.putImageData(patternData, 0, 0);

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_NOISE_DPR);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      ctx.setTransform(patternScaleX, 0, 0, patternScaleY, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const pattern = ctx.createPattern(patternCanvas, "repeat");
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    };

    const onResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(draw, 120);
    };

    draw();
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      if (resizeTimer) clearTimeout(resizeTimer);
    };
  }, [patternSize, patternScaleX, patternScaleY, patternAlpha]);

  return <canvas className="absolute inset-0 h-full w-full" ref={grainRef} />;
}

export { Noise };
