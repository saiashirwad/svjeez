import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import type { Action } from "./actions.ts";
import { ChevronRightIcon } from "./icons.tsx";

interface Level {
  readonly items: ReadonlyArray<Action>;
  readonly active: number;
  /** The row this level opened from; undefined for the first level. */
  readonly from: DOMRect | undefined;
}

const enabled = (action: Action) => action.disabled !== true;

/** Every runnable entry of the tree as one list, with its path in the label: "Invert Up". */
const flatten = (actions: ReadonlyArray<Action>): ReadonlyArray<Action> =>
  actions.flatMap((action) =>
    action.children
      ? action.children.map((child) => ({ ...child, label: `${action.label} ${child.label}` }))
      : [action],
  );

const matching = (actions: ReadonlyArray<Action>, query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  return flatten(actions).filter(
    (a) =>
      enabled(a) &&
      a.field === undefined &&
      words.every((word) => a.label.toLowerCase().includes(word)),
  );
};

const tagOf = (target: EventTarget | null): string | undefined =>
  target && "tagName" in target && typeof target.tagName === "string" ? target.tagName : undefined;

/** The next enabled row from `from` in a direction, wrapping around. */
const move = (items: ReadonlyArray<Action>, from: number, step: 1 | -1) => {
  for (let i = 1; i <= items.length; i++) {
    const at = (from + step * i + items.length * 2) % items.length;

    if (items[at] && enabled(items[at])) {
      return at;
    }
  }

  return from;
};

const Panel = ({
  at,
  from,
  size,
  onEnter,
  children,
}: {
  at: { x: number; y: number };
  from: DOMRect | undefined;
  size: number;
  onEnter: () => void;
  children: ReactNode;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; flip: boolean }>();

  useLayoutEffect(() => {
    const el = box.current;

    if (!el) {
      return;
    }
    const { width, height } = el.getBoundingClientRect();
    const edge = 8;
    let left = from ? from.right + 2 : at.x;
    let flip = false;

    if (left + width > window.innerWidth - edge) {
      left = from ? from.left - width - 2 : at.x - width;
      flip = true;
    }
    const wanted = from ? from.top - 5 : at.y;
    const top = Math.max(edge, Math.min(wanted, window.innerHeight - height - edge));
    setPlace({ left: Math.max(edge, left), top, flip });
  }, [at.x, at.y, from, size]);

  return (
    <div
      ref={box}
      className="cm"
      role="menu"
      style={{
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        visibility: place ? "visible" : "hidden",
        transformOrigin: place?.flip ? "top right" : "top left",
      }}
      onMouseEnter={onEnter}
    >
      {children}
    </div>
  );
};

/**
 * A context menu in the style of a command palette: rows with icons and shortcut chips, submenus that open on hover or
 * the right arrow, and type-to-filter over the whole tree.
 */
export const ContextMenu = ({
  actions,
  header,
  at,
  onClose,
}: {
  actions: ReadonlyArray<Action>;
  header: string;
  at: { x: number; y: number };
  onClose: () => void;
}) => {
  const root = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [stack, setStack] = useState<ReadonlyArray<Level>>([
    { items: actions, active: actions.findIndex(enabled), from: undefined },
  ]);
  const [query, setQuery] = useState<string>();
  const [hit, setHit] = useState(0);

  const filtering = query !== undefined;
  const found = filtering ? matching(actions, query) : [];
  const levels: ReadonlyArray<Level> = filtering
    ? [{ items: found, active: Math.min(hit, found.length - 1), from: undefined }]
    : stack;
  const top = levels.at(-1);

  useEffect(() => {
    root.current?.focus();

    const away = (event: PointerEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);

    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  const setActive = (depth: number, active: number) =>
    filtering
      ? setHit(active)
      : setStack((now) => now.map((l, i) => (i === depth ? { ...l, active } : l)));

  const open = (depth: number, index: number, key: string) => {
    const action = stack[depth]?.items[index];
    const row = rows.current.get(key);

    if (action?.children && row) {
      setStack((now) => [
        ...now.slice(0, depth + 1).map((l, i) => (i === depth ? { ...l, active: index } : l)),
        {
          items: action.children ?? [],
          active: (action.children ?? []).findIndex(enabled),
          from: row.getBoundingClientRect(),
        },
      ]);
    }
  };

  const run = (depth: number, index: number) => {
    const action = levels[depth]?.items[index];

    if (!action || !enabled(action) || action.field) {
      return;
    }
    if (action.children) {
      open(depth, index, `${depth}:${index}`);

      return;
    }
    onClose();
    action.run?.();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const typingInField = tagOf(event.target) === "INPUT";
    const depth = levels.length - 1;
    const here = top?.active ?? 0;
    const stop = () => {
      event.preventDefault();
      event.stopPropagation();
    };

    if (typingInField) {
      const field = top?.items[here]?.field;

      if (event.key === "Enter" && field && "value" in event.target) {
        stop();
        const value = String(event.target.value).trim();

        if (value !== "") {
          onClose();
          field.submit(value);
        }
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        stop();
        setActive(
          depth,
          move(levels[depth]?.items ?? [], here, event.key === "ArrowDown" ? 1 : -1),
        );
        root.current?.focus();
      } else if (event.key === "Escape") {
        stop();
        root.current?.focus();
      } else {
        event.stopPropagation();
      }

      return;
    }
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        stop();
        setActive(depth, move(top?.items ?? [], here, event.key === "ArrowDown" ? 1 : -1));
        break;
      case "ArrowRight":
        stop();

        if (!filtering && top?.items[here]?.children) {
          open(depth, here, `${depth}:${here}`);
        }
        break;
      case "ArrowLeft":
        stop();

        if (!filtering && stack.length > 1) {
          setStack((now) => now.slice(0, -1));
        }
        break;
      case "Enter":
        stop();
        run(depth, here);
        break;
      case "Escape":
        stop();

        if (filtering) {
          setQuery(undefined);
        } else if (stack.length > 1) {
          setStack((now) => now.slice(0, -1));
        } else {
          onClose();
        }
        break;
      case "Backspace":
        stop();

        if (filtering) {
          setQuery(query.slice(0, -1));
          setHit(0);
        }
        break;
      case "Tab":
        stop();
        onClose();
        break;
      default:
        if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
          stop();
          setQuery((query ?? "") + event.key);
          setHit(0);
        }
    }
  };

  /** Hover: the row under the pointer is active, and a group opens after a beat; leaving for a sibling closes it later. */
  const hover = (depth: number, index: number, key: string) => {
    clearTimeout(timer.current);
    setActive(depth, index);

    if (filtering) {
      return;
    }
    const action = stack[depth]?.items[index];
    timer.current = setTimeout(
      () => {
        if (action?.children && enabled(action)) {
          open(depth, index, key);
        } else {
          setStack((now) => now.slice(0, depth + 1));
        }
      },
      action?.children ? 120 : 260,
    );
  };

  const keep = () => clearTimeout(timer.current);

  return (
    <div
      ref={root}
      className="cm-root"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {levels.map((level, depth) => (
        <Panel
          key={depth}
          at={at}
          from={level.from}
          size={level.items.length + (filtering || depth === 0 ? 1 : 0)}
          onEnter={depth === 0 ? () => {} : keep}
        >
          {depth === 0 && !filtering && <div className="cm-head">{header}</div>}
          {filtering && (
            <input
              className="cm-filter"
              readOnly
              tabIndex={-1}
              placeholder="Edit…"
              value={query}
              aria-label="Filter"
            />
          )}
          {level.items.length === 0 && <div className="cm-empty">No matches</div>}
          {level.items.map((action, index) => {
            const iconless = !level.items.some((a) => a.icon);
            const key = `${depth}:${index}`;
            const Icon = action.icon;
            const before = level.items[index - 1];

            return (
              <div key={action.id}>
                {before && before.group !== action.group && !filtering && (
                  <div className="cm-sep" />
                )}
                {action.field ? (
                  <div
                    className="cm-item"
                    role="menuitem"
                    data-active={index === level.active}
                    onMouseEnter={() => hover(depth, index, key)}
                  >
                    <span className="cm-icon">{Icon && <Icon />}</span>
                    <FieldInput
                      placeholder={action.field.placeholder}
                      active={index === level.active}
                    />
                  </div>
                ) : (
                  <div
                    className="cm-item"
                    role="menuitem"
                    aria-disabled={!enabled(action)}
                    data-active={index === level.active}
                    ref={(el) => {
                      if (el) {
                        rows.current.set(key, el);
                      }
                    }}
                    onMouseEnter={() => hover(depth, index, key)}
                    onClick={() => run(depth, index)}
                  >
                    {!iconless && <span className="cm-icon">{Icon && <Icon />}</span>}
                    <span className="cm-label">{action.label}</span>
                    {action.shortcut && <kbd className="cm-kbd">{action.shortcut}</kbd>}
                    {action.children && (
                      <span className="cm-chev">
                        <ChevronRightIcon />
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </Panel>
      ))}
    </div>
  );
};

/** The ask row's field: focused when its row becomes active. */
const FieldInput = ({ placeholder, active }: { placeholder: string; active: boolean }) => {
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (active) {
      field.current?.focus();
    } else if (document.activeElement === field.current) {
      field.current?.closest<HTMLElement>(".cm-root")?.focus();
    }
  }, [active]);

  return <input ref={field} className="cm-ask" placeholder={placeholder} spellCheck={false} />;
};
