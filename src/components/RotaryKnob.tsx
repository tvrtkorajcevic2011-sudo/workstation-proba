import React, { useCallback, useRef } from 'react';

interface RotaryKnobProps {
  label: string;
  value: number; // normalized 0..1
  displayValue?: string;
  onChange: (next: number) => void;
  defaultValue?: number;
  size?: 'sm' | 'md' | 'lg';
  accentColor?: string;
  bipolar?: boolean;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  displayValue,
  onChange,
  defaultValue = 0.5,
  size = 'md',
  accentColor = '#F59E0B',
  bipolar = false,
}) => {
  const dragState = useRef<{ startY: number; startVal: number } | null>(null);

  const clamped = Math.max(0, Math.min(1, value));
  const dims = size === 'lg' ? 84 : size === 'sm' ? 40 : 52;
  const strokeWidth = size === 'lg' ? 4.5 : 3;
  const r = dims / 2 - strokeWidth - 2;
  const cx = dims / 2;
  const cy = dims / 2;

  // Sweep from -135 deg to +135 deg (270 degrees total)
  const startAngle = -225; // SVG 0 deg is 3 o'clock, so -225 deg is 7:30 o'clock
  const totalSweep = 270;
  const currentAngle = startAngle + clamped * totalSweep;

  const polarToCartesian = (angleDeg: number, radius: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const describeArc = (a0: number, a1: number, radius: number) => {
    const p0 = polarToCartesian(a0, radius);
    const p1 = polarToCartesian(a1, radius);
    const largeArc = Math.abs(a1 - a0) > 180 ? 1 : 0;
    const sweep = a1 >= a0 ? 1 : 0;
    return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  };

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragState.current = { startY: e.clientY, startVal: clamped };
    },
    [clamped]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragState.current) return;
      const sensitivity = e.shiftKey ? 360 : 140;
      const delta = (dragState.current.startY - e.clientY) / sensitivity;
      const next = Math.max(0, Math.min(1, dragState.current.startVal + delta));
      onChange(next);
    },
    [onChange]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragState.current = null;
    }
  }, []);

  const handleDoubleClick = useCallback(() => {
    onChange(defaultValue);
  }, [defaultValue, onChange]);

  const arcStart = bipolar ? startAngle + totalSweep * 0.5 : startAngle;
  const activeArcPath =
    Math.abs(currentAngle - arcStart) > 0.5
      ? describeArc(Math.min(arcStart, currentAngle), Math.max(arcStart, currentAngle), r)
      : '';

  // Indicator line inside physical cap
  const capRotationDeg = -135 + clamped * 270;

  return (
    <div className="flex flex-col items-center select-none gap-1">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.01 : 0.05;
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(1, clamped + step));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(0, clamped - step));
          }
        }}
        className="relative cursor-ns-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        style={{ width: dims, height: dims }}
        title="Drag vertically to adjust · Shift+Drag for fine · Double-click to reset"
      >
        <svg width={dims} height={dims} viewBox={`0 0 ${dims} ${dims}`}>
          {/* Track Arc */}
          <path
            d={describeArc(startAngle, startAngle + totalSweep, r)}
            fill="none"
            stroke="#222936"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          {/* Illuminated LED Arc */}
          {activeArcPath && (
            <path
              d={activeArcPath}
              fill="none"
              stroke={accentColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
          )}
          {/* Machined Knob Cap */}
          <circle
            cx={cx}
            cy={cy}
            r={r - strokeWidth - 2}
            fill="url(#knobGrad)"
            stroke="#2C3444"
            strokeWidth={1}
          />
          <defs>
            <radialGradient id="knobGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#353D4B" />
              <stop offset="65%" stopColor="#1A1F28" />
              <stop offset="100%" stopColor="#0E1117" />
            </radialGradient>
          </defs>
        </svg>
        {/* Rotating Pointer Notch */}
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          style={{ transform: `rotate(${capRotationDeg}deg)` }}
        >
          <div
            className="rounded-full"
            style={{
              width: size === 'lg' ? 3 : 2,
              height: size === 'lg' ? 14 : size === 'sm' ? 7 : 9,
              backgroundColor: accentColor,
              transform: `translateY(-${size === 'lg' ? 15 : size === 'sm' ? 6 : 9}px)`,
              boxShadow: `0 0 6px ${accentColor}90`,
            }}
          />
        </div>
      </div>
      <div className="text-center leading-tight">
        <div className="text-[10px] font-medium tracking-wide text-slate-400 whitespace-nowrap">
          {label}
        </div>
        {displayValue !== undefined && (
          <div className="font-mono text-[10px] tabular-nums text-slate-200 whitespace-nowrap">
            {displayValue}
          </div>
        )}
      </div>
    </div>
  );
};
