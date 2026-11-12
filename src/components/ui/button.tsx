import { LoaderIcon } from "@hugeicons/core-free-icons";
import { createLink, type LinkComponent } from "@tanstack/react-router";
import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, forwardRef, type ReactNode } from "react";

import { cx } from "../../lib/cx.js";
import { Icon, type IconData } from "../icon.js";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "quiet-danger" | "link";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-[7px] whitespace-nowrap font-medium transition-[background,box-shadow,color,opacity,filter,scale] select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "btn-primary-fill text-white shadow-button-primary hover:brightness-[1.04] active:brightness-95",
  secondary: "btn-secondary-fill text-ink [&_svg]:text-mute",
  ghost: "font-medium text-mute hover:bg-ink/[0.04] hover:text-ink",
  danger: "bg-white text-danger shadow-[inset_0_0_0_1px_#e8c9c4,0_1px_2px_rgb(28_27_25/0.04)] hover:bg-danger-tint",
  "quiet-danger": "font-medium text-danger hover:bg-danger-soft",
  link: "font-medium text-brand hover:underline underline-offset-2",
};

const SIZES: Record<ButtonSize, string> = {
  xs: "h-[26px] rounded-[7px] px-[9px] text-12 [&_svg]:size-[13px] [&_svg]:pixel-center",
  sm: "h-8 rounded-md px-3 text-13 [&_svg]:size-[14px]",
  md: "h-9 rounded-field px-3.5 text-13 [&_svg]:size-[15px] [&_svg]:pixel-center",
  lg: "h-10 rounded-lg px-4 text-14 [&_svg]:size-[15px] [&_svg]:pixel-center",
};

/** Text only: a link sits in a line of text, so it keeps the size's type but none of its box. */
const LINK_SIZES: Record<ButtonSize, string> = {
  xs: "text-12 [&_svg]:size-[13px] [&_svg]:pixel-center",
  sm: "text-13 [&_svg]:size-[14px]",
  md: "text-13 [&_svg]:size-[15px] [&_svg]:pixel-center",
  lg: "text-14 [&_svg]:size-[15px] [&_svg]:pixel-center",
};

export function buttonClass({ variant = "secondary", size = "sm", className }: { readonly variant?: ButtonVariant | undefined; readonly size?: ButtonSize | undefined; readonly className?: string | undefined } = {}): string {
  return cx(BASE, VARIANTS[variant], variant === "link" ? LINK_SIZES[size] : SIZES[size], className);
}

interface OwnProps {
  readonly variant?: ButtonVariant | undefined;
  readonly size?: ButtonSize | undefined;
  readonly icon?: IconData | undefined;
  readonly iconEnd?: IconData | undefined;
  readonly children?: ReactNode;
}

/** `loading` keeps the label, swaps the leading icon for a spinner, and disables the button meanwhile. */
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & OwnProps & { readonly loading?: boolean | undefined }>(function Button(
  { variant, size, icon, iconEnd, loading = false, disabled, className, type = "button", children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, className })}
      {...props}
    >
      {loading ? <Icon icon={LoaderIcon} className="animate-spin" /> : icon ? <Icon icon={icon} /> : null}
      {children}
      {iconEnd ? <Icon icon={iconEnd} /> : null}
    </button>
  );
});

const Anchor = forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement> & OwnProps>(function Anchor(
  { variant, size, icon, iconEnd, className, children, ...props },
  ref,
) {
  return (
    <a ref={ref} className={buttonClass({ variant, size, className })} {...props}>
      {icon ? <Icon icon={icon} /> : null}
      {children}
      {iconEnd ? <Icon icon={iconEnd} /> : null}
    </a>
  );
});

/** A router link that looks like a button. */
export const ButtonLink: LinkComponent<typeof Anchor> = createLink(Anchor);

/** A square button holding one icon; `label` is its accessible name and tooltip. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { readonly icon: IconData; readonly label: string; readonly size?: "sm" | "md"; readonly iconSize?: number }
>(function IconButton({ icon, label, size = "md", iconSize, className, type = "button", ...props }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        "grid shrink-0 place-items-center rounded-md text-mute transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:pointer-events-none disabled:opacity-40 aria-expanded:bg-well aria-expanded:text-ink data-[popup-open]:bg-well data-[popup-open]:text-ink",
        size === "sm" ? "size-[26px]" : "size-8",
        className,
      )}
      {...props}
    >
      <Icon icon={icon} size={iconSize ?? (size === "sm" ? 14 : 16)} />
    </button>
  );
});
