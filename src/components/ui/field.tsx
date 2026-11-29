import { forwardRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, useId, useState } from "react";
import { ViewIcon, ViewOffIcon } from "@hugeicons/core-free-icons";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { errorMessage } from "../../lib/format.js";
import { Icon } from "../icon.js";

const m = messages({ "zh-TW": { hide: "隱藏密碼", show: "顯示密碼" }, "zh-CN": { hide: "隐藏密码", show: "显示密码" }, en: { hide: "Hide password", show: "Show password" } });

const CONTROL =
  "flex min-w-0 items-center rounded-field bg-white py-px text-13.5 text-ink shadow-field transition-shadow focus-within:shadow-focus has-[input:autofill]:bg-brand-tint has-[:disabled]:bg-sunk has-[:disabled]:text-mute has-[[aria-invalid=true]]:shadow-[inset_0_0_0_1px_var(--color-danger)]";

export function Field({
  label,
  hint,
  error,
  optional,
  aside,
  htmlFor,
  children,
  className,
}: {
  readonly label?: ReactNode;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  readonly optional?: ReactNode;
  readonly aside?: ReactNode;
  readonly htmlFor?: string | undefined;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}) {
  return (
    <div className={cx("grid min-w-0 content-start gap-1.5", className)}>
      {label ? (
        <div className="flex items-baseline gap-2">
          <label htmlFor={htmlFor} className="text-13 font-medium text-ink-2">
            {label}
            {optional ? <span className="ml-2 font-normal text-faint">{optional}</span> : null}
          </label>
          {aside ? <span className="ml-auto text-12.5">{aside}</span> : null}
        </div>
      ) : null}
      {children}
      {error ? (
        <p role="alert" className="mt-px text-12 leading-normal text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-px text-12 leading-[18px] text-mute-2">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "prefix"> & {
  readonly prefix?: ReactNode;
  readonly suffix?: ReactNode;
  readonly size?: "md" | "lg";
  readonly controlClassName?: string | undefined;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { prefix, suffix, size = "md", className, controlClassName, ...props },
  ref,
) {
  return (
    <div className={cx(CONTROL, size === "lg" ? "h-10 px-[13px] text-14" : "h-9 px-3", className)}>
      {prefix ? <span className="mr-0.5 shrink-0 text-faint">{prefix}</span> : null}
      <input
        ref={ref}
        className={cx("h-full min-w-0 flex-1 bg-transparent tracking-[0.02em] outline-none placeholder:text-faint autofill:shadow-[inset_0_0_0_100vmax_var(--color-brand-tint)] autofill:[-webkit-text-fill-color:var(--color-ink)]", controlClassName)}
        {...props}
      />
      {suffix ? <span className="ml-2 shrink-0 text-12.5 text-mute-2">{suffix}</span> : null}
    </div>
  );
});

/* Geist's bullet is small and tight; Verdana's reads like the system password mask. */
const PASSWORD_MASK = "[&[type=password]:not(:placeholder-shown)]:font-[family-name:Verdana,system-ui] [&[type=password]:not(:placeholder-shown)]:tracking-[0.12em]";

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, "type" | "suffix">>(function PasswordInput({ controlClassName, ...props }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      ref={ref}
      {...props}
      controlClassName={cx(PASSWORD_MASK, controlClassName)}
      type={visible ? "text" : "password"}
      suffix={
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? m("hide") : m("show")}
          className="-mr-1 grid size-7 place-items-center rounded-md text-mute-2 hover:text-ink"
        >
          <Icon icon={visible ? ViewOffIcon : ViewIcon} size={16} />
        </button>
      }
    />
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={cx(
        "block w-full resize-y rounded-field bg-white px-3 py-[9px] text-13.5 leading-relaxed tracking-[0.02em] text-ink shadow-field outline-none transition-shadow placeholder:text-faint focus:shadow-focus",
        className,
      )}
      {...props}
    />
  );
});

export function useFieldId(): string {
  return useId();
}

export function FormError({ error }: { readonly error: unknown }) {
  if (!error) return null;
  const message = errorMessage(error);
  return (
    <p role="alert" className="text-12.5 text-danger">
      {message}
    </p>
  );
}
