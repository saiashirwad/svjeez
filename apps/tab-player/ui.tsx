import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

const tidy = (value: number) => Number(value.toFixed(4));

export const IconButton = ({
  label,
  children,
  active,
  disabled,
  onClick,
}: {
  label: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className="ib"
    title={label}
    aria-label={label}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </button>
);

/** A button that opens a panel under it; an outside click or Escape closes it. */
export const Popover = ({
  trigger,
  children,
  width,
  align = "end",
}: {
  trigger: (open: boolean, toggle: () => void) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  width?: number;
  align?: "start" | "end";
}) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const away = (event: globalThis.PointerEvent) => {
      if (box.current && !event.composedPath().includes(box.current)) {
        setOpen(false);
      }
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);

    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="popover" ref={box}>
      {trigger(open, () => setOpen(!open))}
      {open && (
        <div className={`panel ${align}`} style={width ? { width } : undefined}>
          {typeof children === "function" ? children(() => setOpen(false)) : children}
        </div>
      )}
    </div>
  );
};

/** Steps a value from the arrow keys, ten at a time with Shift. Returns whether the key was one of them. */
export const stepKey = (
  event: KeyboardEvent,
  value: number,
  step: number,
  set: (value: number) => void,
) => {
  const dir =
    event.key === "ArrowRight" || event.key === "ArrowUp"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowDown"
        ? -1
        : 0;

  if (dir !== 0) {
    event.preventDefault();
    // The window's own arrow keys (beat stepping) must not also hear this.
    event.stopPropagation();
    set(value + dir * step * (event.shiftKey ? 10 : 1));
  }
};

/**
 * A number with a unit: drag sideways on it to change it, arrow keys step it, and a double click types it in.
 */
export const ValueChip = ({
  label,
  unit,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const drag = useRef<{ x: number; from: number } | undefined>(undefined);
  const field = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  const set = (next: number) => {
    const snapped = clamp(Math.round(next / step) * step, min, max);

    if (snapped !== value) {
      onChange(snapped);
    }
  };

  useEffect(() => {
    if (editing) {
      field.current?.select();
    }
  }, [editing]);

  if (editing) {
    return (
      <input
        ref={field}
        className="chip edit"
        type="number"
        aria-label={label}
        min={min}
        max={max}
        defaultValue={value}
        onBlur={(event) => {
          if (!cancelled.current && event.target.value !== "") {
            set(Number(event.target.value));
          }
          cancelled.current = false;
          setEditing(false);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();

          if (event.key === "Enter") {
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }}
      />
    );
  }

  return (
    <div
      className="chip value"
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      title={`${label}: drag or double-click to edit`}
      onDoubleClick={() => setEditing(true)}
      onKeyDown={(event) => stepKey(event, value, step, set)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, from: value };
      }}
      onPointerMove={(event) => {
        if (drag.current) {
          set(drag.current.from + ((event.clientX - drag.current.x) * (max - min)) / 220);
        }
      }}
      onPointerUp={() => {
        drag.current = undefined;
      }}
      onPointerCancel={() => {
        drag.current = undefined;
      }}
    >
      <span className="num">{value}</span>
      <span className="unit">{unit}</span>
    </div>
  );
};

/** A thin slider: a 2px track and a 12px accent thumb. */
export const Slider = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) => {
  const dragging = useRef(false);
  const share = (value - min) / (max - min);
  const at = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    const raw = min + clamp((event.clientX - box.left) / box.width, 0, 1) * (max - min);
    onChange(tidy(clamp(Math.round(raw / step) * step, min, max)));
  };

  return (
    <div
      className="slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onKeyDown={(event) =>
        stepKey(event, value, step, (next) => onChange(tidy(clamp(next, min, max))))
      }
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = true;
        at(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current) {
          at(event);
        }
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
    >
      <div className="rail">
        <div className="fill" style={{ width: `${share * 100}%` }} />
      </div>
      <div className="thumb" style={{ left: `${share * 100}%` }} />
    </div>
  );
};
