import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { useState } from "react";

/**
 * The few plain building blocks every page shares (D30: a plain UI), so spacing, borders and
 * focus states stay identical across pages.
 */
export function cx(...classes: readonly (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed disabled:opacity-50";

const BUTTON_TONES = {
  primary: "bg-zinc-900 text-white enabled:hover:bg-zinc-700",
  secondary: "border border-zinc-300 bg-white text-zinc-800 enabled:hover:bg-zinc-50",
  danger: "border border-red-300 bg-white text-red-700 enabled:hover:bg-red-50",
  ghost: "text-zinc-600 enabled:hover:bg-zinc-100",
  quietDanger: "text-red-700 enabled:hover:bg-red-50",
} as const;

export function Button({
  tone = "secondary",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { readonly tone?: keyof typeof BUTTON_TONES }) {
  return <button type={type} className={cx(BUTTON_BASE, BUTTON_TONES[tone], className)} {...props} />;
}

const FIELD =
  "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 disabled:bg-zinc-50";

/** Fields fill their container unless the caller sizes them (`w-auto`, `w-40`...). */
function sized(className: string | undefined): string {
  return className && /(^|\s)(min-)?w-/.test(className) ? className : cx("w-full", className);
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(FIELD, sized(className))} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(FIELD, "pr-8", sized(className))} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(FIELD, "font-mono", sized(className))} {...props} />;
}

export function Field({ label, hint, children }: { readonly label: string; readonly hint?: ReactNode; readonly children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-zinc-700">{label}</span>
      {children}
      {hint ? <span className="block text-xs leading-relaxed text-zinc-500">{hint}</span> : null}
    </label>
  );
}

export function Card({ title, actions, children, className }: { readonly title?: ReactNode; readonly actions?: ReactNode; readonly children: ReactNode; readonly className?: string }) {
  return (
    <section className={cx("rounded-lg border border-zinc-200 bg-white", className)}>
      {title || actions ? (
        <header className="flex items-center justify-between gap-4 border-b border-zinc-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageTitle({ children, actions }: { readonly children: ReactNode; readonly actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{children}</h1>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function ErrorText({ error }: { readonly error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <p role="alert" className="text-sm text-red-600">
      {message}
    </p>
  );
}

export function Notice({ tone = "info", children }: { readonly tone?: "info" | "warning"; readonly children: ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-md border px-3 py-2 text-sm",
        tone === "warning" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-zinc-200 bg-zinc-50 text-zinc-700",
      )}
    >
      {children}
    </div>
  );
}

export function CopyBlock({ value, label }: { readonly value: string; readonly label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-zinc-700">{label}</span>
        <Button
          tone="ghost"
          className="px-2 py-1 text-xs"
          onClick={() => {
            void navigator.clipboard.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "已複製" : "複製"}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs leading-relaxed text-zinc-800">
        {value}
      </pre>
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { readonly children: ReactNode; readonly tone?: "neutral" | "green" | "amber" | "red" }) {
  const tones = {
    neutral: "bg-zinc-100 text-zinc-700",
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-800",
    red: "bg-red-50 text-red-700",
  };
  return <span className={cx("inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

const numberFormat = new Intl.NumberFormat("zh-TW");

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? "–" : numberFormat.format(value);
}

export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? "–" : `${(value * 100).toFixed(1)}%`;
}

const WHOLE_UNIT_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

/** NT$ for TWD (zh-TW renders a bare $), the zh-TW form (US$, ￥...) for the rest. */
export function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return "–";
  const digits = WHOLE_UNIT_CURRENCIES.has(currency) ? 0 : 2;
  if (currency === "TWD") return `NT$${new Intl.NumberFormat("zh-TW", { maximumFractionDigits: digits }).format(value)}`;
  return new Intl.NumberFormat("zh-TW", { style: "currency", currency, maximumFractionDigits: digits }).format(value);
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** "error.message" from Parlor's ActionError, in the plain words actions already return. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "發生錯誤，請再試一次。";
}
