import React, { useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { SafeImage } from './CharacterAvatar';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel: string;
  afterLabel: string;
  alt: string;
}

export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel,
  afterLabel,
  alt,
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(50);
  const [dragging, setDragging] = useState(false);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setPercent(Math.max(4, Math.min(96, Math.round(raw))));
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-[3/4] max-h-[540px] rounded-2xl overflow-hidden bg-zinc-900 select-none touch-none cursor-ew-resize"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging) updateFromClientX(e.clientX);
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
    >
      {/* After image (full frame) */}
      <SafeImage
        src={afterUrl}
        alt={`${alt} — ${afterLabel}`}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
      />

      {/* Before image clipped to left percent */}
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
      >
        <SafeImage
          src={beforeUrl}
          alt={`${alt} — ${beforeLabel}`}
          className="absolute inset-0 w-full h-full object-cover"
        />
      </div>

      {/* Subtle scrim labels */}
      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 text-white text-xs font-medium backdrop-blur-xs pointer-events-none">
        {beforeLabel}
      </span>
      <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-violet-600/85 text-white text-xs font-medium backdrop-blur-xs pointer-events-none">
        {afterLabel}
      </span>

      {/* Divider line and accessible slider thumb */}
      <div
        className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
        style={{ left: `${percent}%` }}
      />
      <button
        type="button"
        role="slider"
        aria-label="Before and after comparison slider"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setPercent((p) => Math.max(4, p - 5));
          if (e.key === 'ArrowRight') setPercent((p) => Math.min(96, p + 5));
        }}
        style={{ left: `${percent}%` }}
        className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white text-zinc-900 shadow-lg border border-zinc-200 flex items-center justify-center focus-visible:outline-2 focus-visible:outline-violet-500"
      >
        <MoveHorizontal className="w-5 h-5" />
      </button>
    </div>
  );
}
