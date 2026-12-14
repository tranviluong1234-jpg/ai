import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { computeSliderStepValue, detectDisplayRefreshRate } from '../../core/ui/displayRefresh';
import type { ThemeColorId } from '../../types/domain';

export interface ThemePalette {
  id: ThemeColorId;
  label: string;
  swatch: string;
  accent: string;
  accent2: string;
  accentSoft: string;
  accentGlow: string;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
}

export const THEME_PALETTES: ThemePalette[] = [
  {
    id: 'white',
    label: 'Trắng',
    swatch: '#f8fafc',
    accent: '#1e293b',
    accent2: '#475569',
    accentSoft: 'rgba(30, 41, 59, 0.14)',
    accentGlow: 'rgba(30, 41, 59, 0.28)',
    bgStart: '#ffffff',
    bgMid: '#f1f5f9',
    bgEnd: '#e2e8f0',
  },
  {
    id: 'blue',
    label: 'Xanh dương',
    swatch: '#2563eb',
    accent: '#2563eb',
    accent2: '#0ea5e9',
    accentSoft: 'rgba(37, 99, 235, 0.16)',
    accentGlow: 'rgba(37, 99, 235, 0.42)',
    bgStart: '#e8f2ff',
    bgMid: '#cfe4ff',
    bgEnd: '#f3f7ff',
  },
  {
    id: 'teal',
    label: 'Xanh ngọc',
    swatch: '#0d9488',
    accent: '#0d9488',
    accent2: '#14b8a6',
    accentSoft: 'rgba(13, 148, 136, 0.16)',
    accentGlow: 'rgba(13, 148, 136, 0.4)',
    bgStart: '#f0fdfa',
    bgMid: '#ccfbf1',
    bgEnd: '#f8fafc',
  },
  {
    id: 'purple',
    label: 'Tím',
    swatch: '#7c3aed',
    accent: '#7c3aed',
    accent2: '#a855f7',
    accentSoft: 'rgba(124, 58, 237, 0.16)',
    accentGlow: 'rgba(124, 58, 237, 0.4)',
    bgStart: '#f5f3ff',
    bgMid: '#ede9fe',
    bgEnd: '#faf5ff',
  },
  {
    id: 'indigo',
    label: 'Lam tím',
    swatch: '#4338ca',
    accent: '#4338ca',
    accent2: '#6366f1',
    accentSoft: 'rgba(67, 56, 202, 0.16)',
    accentGlow: 'rgba(67, 56, 202, 0.4)',
    bgStart: '#eef2ff',
    bgMid: '#e0e7ff',
    bgEnd: '#f8fafc',
  },
  {
    id: 'sky',
    label: 'Xanh da trời',
    swatch: '#0284c7',
    accent: '#0284c7',
    accent2: '#38bdf8',
    accentSoft: 'rgba(2, 132, 199, 0.16)',
    accentGlow: 'rgba(2, 132, 199, 0.4)',
    bgStart: '#f0f9ff',
    bgMid: '#e0f2fe',
    bgEnd: '#f8fafc',
  },
  {
    id: 'gray',
    label: 'Xám',
    swatch: '#475569',
    accent: '#334155',
    accent2: '#64748b',
    accentSoft: 'rgba(71, 85, 105, 0.16)',
    accentGlow: 'rgba(71, 85, 105, 0.36)',
    bgStart: '#f8fafc',
    bgMid: '#e2e8f0',
    bgEnd: '#f1f5f9',
  },
  {
    id: 'pearl',
    label: 'Trắng ngọc trai',
    swatch: '#fdf2f8',
    accent: '#0f766e',
    accent2: '#3b82f6',
    accentSoft: 'rgba(15, 118, 110, 0.14)',
    accentGlow: 'rgba(59, 130, 246, 0.34)',
    bgStart: '#fdfcfb',
    bgMid: '#f3f0ec',
    bgEnd: '#eef4f8',
  },
];

export function useApplyLiquidTheme(
  themeColor: ThemeColorId,
  glassOpacity: number,
  reduceMotion: boolean
) {
  useEffect(() => {
    const palette = THEME_PALETTES.find((p) => p.id === themeColor) ?? THEME_PALETTES[1];
    const root = document.documentElement;
    root.style.setProperty('--glass-accent', palette.accent);
    root.style.setProperty('--glass-accent-2', palette.accent2);
    root.style.setProperty('--glass-accent-soft', palette.accentSoft);
    root.style.setProperty('--glass-accent-glow', palette.accentGlow);
    root.style.setProperty('--glass-bg-start', palette.bgStart);
    root.style.setProperty('--glass-bg-mid', palette.bgMid);
    root.style.setProperty('--glass-bg-end', palette.bgEnd);
    root.style.setProperty('--glass-opacity', String(Math.min(0.95, Math.max(0.35, glassOpacity))));

    if (reduceMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
      void detectDisplayRefreshRate();
    }

    const syncViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        root.style.setProperty('--vv-height', `${Math.round(vv.height)}px`);
        root.style.setProperty('--vv-offset-top', `${Math.round(vv.offsetTop)}px`);
      } else {
        root.style.setProperty('--vv-height', '100dvh');
        root.style.setProperty('--vv-offset-top', '0px');
      }
    };
    syncViewport();
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [themeColor, glassOpacity, reduceMotion]);
}

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  selected = false,
  size = 'md',
  className = '',
  children,
  ...props
}) => {
  const sizeCls =
    size === 'sm'
      ? 'min-h-[40px] px-3 py-1.5 text-xs rounded-2xl'
      : size === 'lg'
        ? 'min-h-[48px] px-5 py-2.5 text-sm rounded-2xl'
        : 'min-h-[44px] px-4 py-2 text-sm rounded-2xl';

  return (
    <button
      type={props.type ?? 'button'}
      {...props}
      className={`${
        selected ? 'liquid-glass-active' : 'liquid-glass-idle'
      } ${sizeCls} inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.96] disabled:opacity-50 disabled:pointer-events-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
    >
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  );
};

interface GlassToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  ariaLabel?: string;
}

export const GlassToggle: React.FC<GlassToggleProps> = ({
  checked,
  onChange,
  label,
  ariaLabel,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label || 'Bật tắt'}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 rounded-full group"
    >
      <span
        className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full p-1 transition-all duration-200 ${
          checked
            ? 'liquid-glass-active'
            : 'liquid-glass-idle !bg-slate-200/65'
        }`}
      >
        <span
          className={`relative z-10 inline-flex items-center justify-center h-7 w-7 rounded-full transition-transform duration-200 border border-white/95 backdrop-blur-md ${
            checked ? 'translate-x-7' : 'translate-x-0'
          }`}
          style={{
            background:
              'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.68) 60%, rgba(226,232,240,0.8) 100%)',
            boxShadow:
              '0 4px 12px rgba(15,23,42,0.28), inset 0 2px 2px rgba(255,255,255,1), inset 0 -2px 3px rgba(15,23,42,0.14)',
          }}
        >
          <span
            className={`w-2 h-2 rounded-full transition-colors ${
              checked ? 'bg-blue-500 shadow-[0_0_6px_rgba(37,99,235,0.75)]' : 'bg-slate-400/70'
            }`}
          />
        </span>
      </span>
      {label && <span className="text-sm font-medium text-slate-800">{label}</span>}
    </button>
  );
};

interface GlassVolumeSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  valueText?: string;
  onChange: (next: number) => void;
  onCommit?: (finalValue: number) => void;
}

export const GlassVolumeSlider: React.FC<GlassVolumeSliderProps> = ({
  value,
  min = 0,
  max = 1,
  step = 0.05,
  label,
  valueText,
  onChange,
  onCommit,
}) => {
  const [dragging, setDragging] = React.useState(false);
  const [draftValue, setDraftValue] = React.useState<number | null>(null);
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const rectRef = React.useRef<{ left: number; width: number } | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const pendingXRef = React.useRef<number | null>(null);
  const latestDraftRef = React.useRef<number>(value);

  React.useEffect(() => {
    if (!dragging) {
      latestDraftRef.current = value;
    }
  }, [dragging, value]);

  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const activeValue = dragging && draftValue !== null ? draftValue : value;
  const span = max - min || 1;
  const ratio = Math.min(1, Math.max(0, (activeValue - min) / span));
  const pct = ratio * 100;

  const snapValue = React.useCallback(
    (clientX: number): number => {
      const cached = rectRef.current;
      const box = cached && cached.width > 0 ? cached : trackRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0) return latestDraftRef.current;
      rectRef.current = { left: box.left, width: box.width };
      return computeSliderStepValue((clientX - box.left) / box.width, min, max, step);
    },
    [max, min, step]
  );

  const commitIfNeeded = React.useCallback(
    (finalVal: number) => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      pendingXRef.current = null;
      rectRef.current = null;
      latestDraftRef.current = finalVal;
      setDragging(false);
      setDraftValue(null);
      onChange(finalVal);
      onCommit?.(finalVal);
    },
    [onChange, onCommit]
  );

  const displayText = React.useMemo(() => {
    if (valueText && !dragging) return valueText;
    if (step >= 0.05 && max <= 3 && min >= 0.5 && valueText?.includes('x')) {
      return `${activeValue.toFixed(2)}x`;
    }
    if (valueText?.includes('%')) {
      return `${Math.round(activeValue)}%`;
    }
    if (valueText?.includes('/')) return valueText;
    return `${Math.round(pct)}%`;
  }, [activeValue, dragging, max, min, pct, step, valueText]);

  const trackWidth = rectRef.current?.width ?? trackRef.current?.clientWidth ?? 0;

  return (
    <div
      className="w-full space-y-1.5 no-swipe select-none"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {(label || valueText) && (
        <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>{label}</span>
          <span className="font-mono-num px-2 py-0.5 rounded-full liquid-glass-idle text-slate-900">
            {displayText}
          </span>
        </div>
      )}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label || 'Thanh điều chỉnh'}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={activeValue}
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          e.stopPropagation();
          const box = e.currentTarget.getBoundingClientRect();
          rectRef.current = { left: box.left, width: box.width };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          const next = snapValue(e.clientX);
          latestDraftRef.current = next;
          setDragging(true);
          setDraftValue(next);
          onChange(next);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          e.stopPropagation();
          pendingXRef.current = e.clientX;
          if (rafRef.current !== null) return;
          rafRef.current = window.requestAnimationFrame(() => {
            rafRef.current = null;
            if (pendingXRef.current === null) return;
            const next = snapValue(pendingXRef.current);
            pendingXRef.current = null;
            if (next !== latestDraftRef.current) {
              latestDraftRef.current = next;
              setDraftValue(next);
              onChange(next);
            }
          });
        }}
        onPointerUp={(e) => {
          if (!dragging) return;
          e.stopPropagation();
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // ignore
          }
          const next = snapValue(e.clientX);
          commitIfNeeded(next);
        }}
        onPointerCancel={(e) => {
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // ignore
          }
          if (dragging) {
            commitIfNeeded(latestDraftRef.current);
          }
        }}
        onLostPointerCapture={() => {
          if (dragging) {
            commitIfNeeded(latestDraftRef.current);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = Math.min(max, Number((activeValue + step).toFixed(4)));
            onChange(next);
            onCommit?.(next);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            const next = Math.max(min, Number((activeValue - step).toFixed(4)));
            onChange(next);
            onCommit?.(next);
          }
        }}
        className="relative flex items-center h-12 cursor-pointer"
      >
        <div className="liquid-slider-track w-full pointer-events-none">
          <div
            className="liquid-slider-fill"
            style={{
              width: '100%',
              transformOrigin: 'left center',
              transform: `scaleX(${ratio}) translateZ(0)`,
            }}
          />
          <div
            className="liquid-slider-thumb"
            style={{
              left: trackWidth > 0 ? 0 : `${pct}%`,
              transform:
                trackWidth > 0
                  ? `translate3d(${ratio * trackWidth}px, -50%, 0) translateX(-50%) scale(${dragging ? 1.12 : 1})`
                  : `translate(-50%, -50%) scale(${dragging ? 1.12 : 1})`,
              boxShadow: dragging
                ? '0 0 0 8px var(--glass-accent-soft), 0 10px 22px var(--glass-accent-glow), inset 0 3px 4px rgba(255,255,255,1)'
                : undefined,
            }}
          />
        </div>
      </div>
    </div>
  );
};

interface GlassModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
  align?: 'center' | 'top';
}

export const GlassModal: React.FC<GlassModalProps> = ({
  open,
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-2xl',
  align = 'center',
}) => {
  if (!open) return null;

  return (
    <div
      className={`fixed inset-x-0 z-50 flex justify-center px-3 sm:px-6 py-2.5 bg-slate-950/45 backdrop-blur-md ${
        align === 'top' ? 'items-start' : 'items-center'
      }`}
      style={{
        top: 'var(--vv-offset-top, 0px)',
        height: 'var(--vv-height, 100dvh)',
      }}
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`liquid-glass-card w-full ${maxWidthClass} rounded-3xl flex flex-col overflow-hidden`}
        style={{
          maxHeight: 'calc(var(--vv-height, 100dvh) - 20px)',
        }}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/70 bg-white/45 backdrop-blur-xl shrink-0">
          <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="liquid-glass-idle min-h-[40px] min-w-[40px] rounded-2xl inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5 relative z-10" />
          </button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
};

export function formatMoneyDots(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseMoneyDots(raw: string): number {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

interface MoneyInputProps {
  value: number;
  onValueChange: (next: number) => void;
  onBlurValidate?: (current: number) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  ariaLabel?: string;
  required?: boolean;
}

export const MoneyInput: React.FC<MoneyInputProps> = ({
  value,
  onValueChange,
  onBlurValidate,
  placeholder = '0',
  className = '',
  id,
  ariaLabel,
  required,
}) => {
  const formatted = formatMoneyDots(value);

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      required={required}
      placeholder={placeholder}
      value={formatted}
      onChange={(e) => {
        const nextVal = parseMoneyDots(e.target.value);
        onValueChange(nextVal);
      }}
      onBlur={() => {
        if (onBlurValidate) {
          onBlurValidate(value);
        }
      }}
      className={`w-full rounded-2xl bg-white/95 border border-white px-3 py-2 text-sm font-mono-num font-semibold shadow-inner ${className}`}
    />
  );
};
