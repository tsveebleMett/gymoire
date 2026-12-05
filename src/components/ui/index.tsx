import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

export function Button({
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`quest-button ${className}`} {...props} />;
}
export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className="quest-input" {...props} />;
}
export function Card({
  title,
  children,
  subtitle,
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="card">
      {title && <h2>{title}</h2>}
      {subtitle && <p className="muted small">{subtitle}</p>}
      {children}
    </section>
  );
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}
export function Spinner() {
  return <span className="spinner" role="status" aria-label="Wird geladen" />;
}
export function Skeleton() {
  return <div className="skeleton" aria-label="Wird geladen" />;
}
export function Checkbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="checkbox">
      <input type="checkbox" checked={checked} onChange={onChange} />
      {children}
    </label>
  );
}
export function Segment<T extends string | number>({
  values,
  value,
  onChange,
}: {
  values: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segment">
      {values.map((item) => (
        <Button
          key={item.value}
          aria-pressed={value === item.value}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </Button>
      ))}
    </div>
  );
}
export function BookIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="book-blue" x2="1" y2="1">
          <stop stopColor="#528bc2" />
          <stop offset="1" stopColor="#123a64" />
        </linearGradient>
      </defs>
      <path
        d="M14 13 43 7l9 8v37l-30 6-10-9Z"
        fill="#19242b"
        stroke="#e5b65b"
        strokeWidth="2"
      />
      <path
        d="m19 16 26-5 5 5v33l-27 6-5-5Z"
        fill="url(#book-blue)"
        stroke="#d1a153"
        strokeWidth="2"
      />
      <path d="m14 13 6 6v35M24 49l22-4" stroke="#f4dc9b" strokeWidth="2" />
      <path
        d="m22 19 6-1-1 6-5 1Zm18-3 6-1v6l-5 1ZM24 43l5-1v6l-5 1Zm17-4 6-1v6l-6 1Z"
        fill="#e0b65b"
      />
      <path d="m33 25 6 5-4 9-6-5Z" fill="#b9dded" stroke="#e9c470" />
    </svg>
  );
}
export function Header({
  title,
  close,
}: {
  title: string;
  close?: () => void;
}) {
  return (
    <header className="book-header">
      <div className="medallion">
        <BookIcon />
      </div>
      <div className="title-bar">
        <span className="brand">GYMOIRE · TRAININGSBUCH</span>
        <h1>{title}</h1>
      </div>
      {close && (
        <button className="close-button" aria-label="Schließen" onClick={close}>
          ×
        </button>
      )}
    </header>
  );
}
export function ScrollArea({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);
  const update = () => {
    const el = ref.current;
    if (el)
      setPosition(
        el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight),
      );
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    update();
    return () => observer.disconnect();
  }, []);
  return (
    <div className="scroll-area">
      <div className="scroll-content" ref={ref} onScroll={update}>
        <div className="page-content">{children}</div>
      </div>
      <div className="scroll-rail">
        <button
          aria-label="Nach oben scrollen"
          onClick={() =>
            ref.current?.scrollBy({ top: -220, behavior: "smooth" })
          }
        >
          ▲
        </button>
        <div
          className="scroll-track"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            const move = (y: number) => {
              const el = ref.current;
              const box = event.currentTarget.getBoundingClientRect();
              if (el)
                el.scrollTop =
                  Math.max(0, Math.min(1, (y - box.top) / box.height)) *
                  (el.scrollHeight - el.clientHeight);
            };
            move(event.clientY);
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const el = ref.current;
            const box = event.currentTarget.getBoundingClientRect();
            if (el)
              el.scrollTop =
                ((event.clientY - box.top) / box.height) *
                (el.scrollHeight - el.clientHeight);
          }}
        >
          <span
            style={{
              top: `calc(${position * 100}% - ${position * 12}px)`,
              height: "12px",
              minHeight: "12px",
            }}
          />
        </div>
        <button
          aria-label="Nach unten scrollen"
          onClick={() =>
            ref.current?.scrollBy({ top: 220, behavior: "smooth" })
          }
        >
          ▼
        </button>
      </div>
    </div>
  );
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab") return;
      const nodes = ref.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input, select, [tabindex="0"]',
      );
      if (!nodes?.length) return;
      const first = nodes[0],
        last = nodes[nodes.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === ref.current)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [close]);
  return (
    <div className="dialog-backdrop">
      <div
        className="dialog book-frame"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <Header title={title} close={close} />
        <div className="dialog-page parchment">
          <ScrollArea>{children}</ScrollArea>
        </div>
      </div>
    </div>
  );
}
export function Toast({
  text,
  undo,
  dismiss,
}: {
  text: string;
  undo?: () => void;
  dismiss: () => void;
}) {
  return (
    <div className="toast" role="status">
      <span>{text}</span>
      {undo && <Button onClick={undo}>Rückgängig</Button>}
      <button
        aria-label="Meldung schließen"
        className="toast-dismiss"
        onClick={dismiss}
      >
        ×
      </button>
    </div>
  );
}
export function Stepper({
  label,
  value,
  step,
  onChange,
  min = 0,
}: {
  label: string;
  value: string;
  step: number;
  onChange: (value: string) => void;
  min?: number;
}) {
  const number = Number(value.replace(",", "."));
  const change = (delta: number) =>
    onChange(
      String(
        Math.max(
          min,
          Math.round(((Number.isFinite(number) ? number : min) + delta) * 100) /
            100,
        ),
      ).replace(".", ","),
    );
  return (
    <label className="stepper-label">
      {label}
      <span className="stepper">
        <Button
          type="button"
          aria-label={`${label} verringern`}
          onClick={() => change(-step)}
        >
          −
        </Button>
        <Input
          inputMode={step < 1 || step === 2.5 ? "decimal" : "numeric"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label}
        />
        <Button
          type="button"
          aria-label={`${label} erhöhen`}
          onClick={() => change(step)}
        >
          +
        </Button>
      </span>
    </label>
  );
}
