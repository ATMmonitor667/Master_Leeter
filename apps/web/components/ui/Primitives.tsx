"use client";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import s from "./Primitives.module.css";
import { Icon, type IconName } from "./Icon";

/**
 * A button that reports a real pending request.
 *
 * With `busyLabel` the width is fixed to the wider of the two labels, so the
 * button does not jump when the request starts or ends.
 */
export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  busyLabel,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  busyLabel?: ReactNode;
}) {
  return (
    <button
      {...props}
      type={props.type ?? "button"}
      disabled={props.disabled || loading}
      aria-busy={loading}
      data-variant={variant}
      data-size={size}
      className={s.button}
    >
      {busyLabel === undefined ? (
        <>
          {loading && <span className={s.spinner} aria-hidden />}
          {children}
        </>
      ) : (
        <span className={s.stack}>
          <span data-shown={!loading} aria-hidden={loading}>{children}</span>
          <span data-shown={loading} aria-hidden={!loading}>
            <span className={s.spinner} aria-hidden />
            {busyLabel}
          </span>
        </span>
      )}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
}) {
  return (
    <button
      {...props}
      type={props.type ?? "button"}
      className={`${s.button} ${s.iconButton}`}
      aria-label={label}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Skeleton({ height = 20, width }: { height?: number; width?: number | string }) {
  return <span aria-hidden className={s.skeleton} style={{ height, ...(width !== undefined ? { width } : {}) }} />;
}

/**
 * A segmented radio group: native radios in a fieldset, with one backplate
 * that slides to the checked option. Labels never move.
 */
export function Segmented<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
  hideLegend = false,
}: {
  legend: string;
  name: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  hideLegend?: boolean;
}) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  return (
    <fieldset className={s.segmented}>
      <legend className={hideLegend ? "sr-only" : undefined}>{legend}</legend>
      <div className={s.segments} style={{ "--n": options.length, "--i": index } as CSSProperties}>
        <span className={s.plate} aria-hidden />
        {options.map((option) => (
          <label key={String(option.value)} data-checked={option.value === value}>
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Tabs with a roving tab stop and one underline that moves between them.
 * Pair each tab with `<TabPanel>` using the same `idBase`.
 */
export function Tabs<T extends string>({
  idBase,
  label,
  items,
  value,
  onChange,
}: {
  idBase: string;
  label: string;
  items: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // The underline is measured from the selected tab; until then each selected
  // tab draws its own, so there is a correct resting state without script.
  useLayoutEffect(() => {
    const host = list.current;
    if (!host) return;
    const place = () => {
      const selected = host.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!selected) return;
      host.style.setProperty("--tab-x", `${selected.offsetLeft}px`);
      host.style.setProperty("--tab-w", `${selected.offsetWidth}px`);
      host.dataset["measured"] = "";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(host);
    return () => observer.disconnect();
  }, [value, items]);
  return (
    <div ref={list} className={s.tabs} role="tablist" aria-label={label}>
      {items.map((item, index) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`${idBase}-tab-${item.id}`}
          aria-controls={`${idBase}-panel-${item.id}`}
          aria-selected={value === item.id}
          tabIndex={value === item.id ? 0 : -1}
          onClick={() => onChange(item.id)}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const next =
              event.key === "Home" ? 0
                : event.key === "End" ? items.length - 1
                  : (index + (event.key === "ArrowRight" ? 1 : -1) + items.length) % items.length;
            onChange(items[next]!.id);
            (event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[next])?.focus();
          }}
        >
          {item.label}
        </button>
      ))}
      <span className={s.tabLine} aria-hidden />
    </div>
  );
}

/** Stays mounted while hidden, so text and focus inside it survive a tab change. */
export function TabPanel({
  idBase,
  id,
  active,
  className,
  children,
}: {
  idBase: string;
  id: string;
  active: boolean;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idBase}-panel-${id}`}
      aria-labelledby={`${idBase}-tab-${id}`}
      hidden={!active}
      className={className}
    >
      {children}
    </div>
  );
}

/** Native modal dialog: Escape, focus containment and focus restoration come from the platform. */
export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={s.dialogHead}>
        <h2 id={id}>{title}</h2>
        <IconButton icon="close" label="Close dialog" onClick={onClose} />
      </div>
      {children}
    </dialog>
  );
}
