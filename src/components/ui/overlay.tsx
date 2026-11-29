import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { PreviewCard as BasePreviewCard } from "@base-ui/react/preview-card";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { ArrowRight01Icon, Cancel01Icon, CheckIcon } from "@hugeicons/core-free-icons";
import type { ReactElement, ReactNode } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon, type IconData } from "../icon.js";

const m = messages({ "zh-TW": { close: "關閉" }, "zh-CN": { close: "关闭" }, en: { close: "Close" } });

const POPUP_MOTION =
  "origin-[var(--transform-origin)] transition-[opacity,scale] duration-100 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0";

// ---------------------------------------------------------------------------------------------
// Dialog

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  width = 520,
  children,
  footer,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly width?: number;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop forceRender data-sheet-shade="" className="fixed inset-0 z-50 bg-ink/32 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDialog.Viewport className="fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)] place-items-start overflow-y-auto px-3 py-6 max-sm:place-items-end max-sm:overflow-clip max-sm:px-0 max-sm:pt-12 max-sm:pb-0 sm:pt-16">
          <BaseDialog.Popup
            data-sheet="dialog"
            style={{ maxWidth: width }}
            className={cx("relative mx-auto flex w-full flex-col rounded-dialog bg-white shadow-dialog outline-none", POPUP_MOTION)}
          >
            <div className="flex shrink-0 items-start gap-3 px-5 pt-4 pb-1.5 max-sm:pt-6">
              <div className="min-w-0">
                <BaseDialog.Title className="text-13.5 font-medium text-ink sm:text-16">{title}</BaseDialog.Title>
                {description ? <BaseDialog.Description className="mt-1 text-13 leading-relaxed text-mute">{description}</BaseDialog.Description> : null}
              </div>
              <BaseDialog.Close aria-label={m("close")} className="-mt-0.5 -mr-1.5 ml-auto grid size-8 shrink-0 place-items-center rounded-md text-mute-2 hover:bg-well hover:text-ink">
                <Icon icon={Cancel01Icon} size={16} />
              </BaseDialog.Close>
            </div>
            {children ? (
              <div data-sheet-body="" className="px-5 pt-3 pb-2">
                {children}
              </div>
            ) : null}
            {footer ? <div className="mt-3 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line-2 px-5 pt-3.5 pb-[18px] max-sm:mt-0">{footer}</div> : null}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export const DialogClose = BaseDialog.Close;

// ---------------------------------------------------------------------------------------------
// Menu

export function Menu({
  trigger,
  children,
  align = "start",
  side = "bottom",
  width,
  className,
  triggerClassName,
  label,
}: {
  readonly trigger: ReactElement | ReactNode;
  readonly children: ReactNode;
  readonly align?: "start" | "center" | "end";
  readonly side?: "top" | "bottom" | "left" | "right";
  readonly width?: number;
  readonly className?: string | undefined;
  readonly triggerClassName?: string | undefined;
  readonly label?: string | undefined;
}) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger aria-label={label} className={triggerClassName}>
        {trigger}
      </BaseMenu.Trigger>
      <BaseMenu.Portal>
        <BaseMenu.Backdrop data-sheet-backdrop="" />
        <BaseMenu.Positioner data-sheet-positioner="" sideOffset={6} align={align} side={side} className="z-50 outline-none">
          <BaseMenu.Popup
            data-sheet=""
            style={width ? { width } : undefined}
            className={cx("max-h-[var(--available-height)] min-w-[188px] overflow-y-auto rounded-xl bg-white p-1.5 shadow-pop outline-none", POPUP_MOTION, className)}
          >
            {children}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

const ITEM =
  "flex min-h-[30px] w-full items-center gap-[9px] rounded-[7px] px-2 text-left text-13 text-ink-2 outline-none select-none data-disabled:opacity-40 data-highlighted:bg-well [&>svg]:pixel-center [&>svg]:text-mute-2";

export function MenuItem({
  icon,
  children,
  onSelect,
  tone = "default",
  hint,
  disabled,
  closeOnClick = true,
}: {
  readonly icon?: IconData | undefined;
  readonly children: ReactNode;
  readonly onSelect?: () => void;
  readonly tone?: "default" | "danger";
  readonly hint?: ReactNode;
  readonly disabled?: boolean;
  readonly closeOnClick?: boolean;
}) {
  return (
    <BaseMenu.Item
      onClick={onSelect}
      disabled={disabled}
      closeOnClick={closeOnClick}
      className={cx(ITEM, tone === "danger" && "!text-danger [&>svg]:!text-danger")}
    >
      {icon ? <Icon icon={icon} size={15} /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint ? <span className="text-12 text-faint">{hint}</span> : null}
    </BaseMenu.Item>
  );
}

/** A menu entry that navigates; `render` is a router <Link>. */
export function MenuLink({ icon, children, render }: { readonly icon?: IconData | undefined; readonly children: ReactNode; readonly render: ReactElement }) {
  return (
    <BaseMenu.Item render={render} className={ITEM}>
      {icon ? <Icon icon={icon} size={15} /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </BaseMenu.Item>
  );
}

export function MenuCheckItem({ checked, children, onSelect, leading }: { readonly checked: boolean; readonly children: ReactNode; readonly onSelect: () => void; readonly leading?: ReactNode }) {
  return (
    <BaseMenu.Item onClick={onSelect} className={cx(ITEM, checked && "font-medium text-ink")}>
      {leading}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {checked ? <Icon icon={CheckIcon} size={13} className="!text-brand" /> : null}
    </BaseMenu.Item>
  );
}

/** A toggle in a menu that stays open, drawn as a checkbox (欄位 pickers). */
export function MenuCheckboxItem({ checked, onChange, children, disabled }: { readonly checked: boolean; readonly onChange: (checked: boolean) => void; readonly children: ReactNode; readonly disabled?: boolean | undefined }) {
  return (
    <BaseMenu.CheckboxItem checked={checked} onCheckedChange={onChange} disabled={disabled} className={cx(ITEM, "group")}>
      <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-white text-white shadow-[inset_0_0_0_1.5px_#cfcac0] group-data-checked:bg-brand group-data-checked:shadow-none">
        <BaseMenu.CheckboxItemIndicator className="grid">
          <Icon icon={CheckIcon} size={11} strokeWidth={2.6} className="pixel-center" />
        </BaseMenu.CheckboxItemIndicator>
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </BaseMenu.CheckboxItem>
  );
}

/** An entry that opens its own list beside the menu (a sheet on top of it on phones). */
export function MenuSubmenu({ icon, label, hint, children, width }: { readonly icon?: IconData | undefined; readonly label: ReactNode; readonly hint?: ReactNode; readonly children: ReactNode; readonly width?: number }) {
  return (
    <BaseMenu.SubmenuRoot>
      <BaseMenu.SubmenuTrigger className={cx(ITEM, "data-popup-open:bg-well")}>
        {icon ? <Icon icon={icon} size={15} /> : null}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {hint ? <span className="text-12 text-faint">{hint}</span> : null}
        <Icon icon={ArrowRight01Icon} size={13} />
      </BaseMenu.SubmenuTrigger>
      <BaseMenu.Portal>
        <BaseMenu.Backdrop data-sheet-backdrop="" />
        <BaseMenu.Positioner data-sheet-positioner="" sideOffset={4} alignOffset={-6} className="z-50 outline-none">
          <BaseMenu.Popup data-sheet="" style={width ? { width } : undefined} className={cx("max-h-[var(--available-height)] min-w-[168px] overflow-y-auto rounded-xl bg-white p-1.5 shadow-pop outline-none", POPUP_MOTION)}>
            {children}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.SubmenuRoot>
  );
}

export function MenuLabel({ children }: { readonly children: ReactNode }) {
  return <div className="px-2 pt-1.5 pb-1 text-12 text-faint">{children}</div>;
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="mx-0.5 my-[5px] h-px bg-line-2" />;
}

// ---------------------------------------------------------------------------------------------
// Popover

export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  align = "start",
  bare = false,
  className,
  triggerClassName,
  label,
}: {
  readonly trigger: ReactNode;
  readonly children: ReactNode;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly align?: "start" | "center" | "end";
  /** Without the panel's padding, for content that lays out its own. */
  readonly bare?: boolean;
  readonly className?: string | undefined;
  readonly triggerClassName?: string | undefined;
  readonly label?: string | undefined;
}) {
  return (
    <BasePopover.Root {...(open === undefined ? {} : { open })} onOpenChange={onOpenChange}>
      <BasePopover.Trigger aria-label={label} className={triggerClassName}>
        {trigger}
      </BasePopover.Trigger>
      <BasePopover.Portal>
        <BasePopover.Backdrop data-sheet-backdrop="" />
        <BasePopover.Positioner data-sheet-positioner="" sideOffset={6} align={align} className="z-50 outline-none">
          <BasePopover.Popup data-sheet="panel" className={cx("max-h-[var(--available-height)] overflow-y-auto rounded-xl bg-white shadow-pop outline-none", !bare && "p-3", POPUP_MOTION, className)}>
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}

export const PopoverClose = BasePopover.Close;

// ---------------------------------------------------------------------------------------------
// Tooltip

export const TooltipProvider = BaseTooltip.Provider;

/** A hint on hover; with `open` it shows only while that is true, to confirm what a click did (已複製). */
export function Tooltip({
  content,
  children,
  side = "top",
  open,
}: {
  readonly content: ReactNode;
  readonly children: ReactElement;
  readonly side?: "top" | "bottom" | "left" | "right";
  readonly open?: boolean | undefined;
}) {
  return (
    <BaseTooltip.Root {...(open === undefined ? {} : { open })}>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner sideOffset={6} side={side} className="z-50">
          <BaseTooltip.Popup className={cx("max-w-64 rounded-lg bg-ink px-2.5 py-1.5 text-12 leading-normal text-[#f7f4ee] shadow-pop", POPUP_MOTION)}>
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}

// ---------------------------------------------------------------------------------------------
// LinkPreview

/** A link to another site that previews it on hover, the way a shared link unfurls; it opens in a new tab. */
export function LinkPreview({ href, preview, children, className }: { readonly href: string; readonly preview: ReactNode; readonly children: ReactNode; readonly className?: string | undefined }) {
  return (
    <BasePreviewCard.Root>
      <BasePreviewCard.Trigger href={href} target="_blank" rel="noreferrer" delay={150} className={className}>
        {children}
      </BasePreviewCard.Trigger>
      <BasePreviewCard.Portal>
        <BasePreviewCard.Positioner sideOffset={8} className="z-50">
          <BasePreviewCard.Popup className={cx("w-72 overflow-hidden rounded-xl bg-white shadow-pop", POPUP_MOTION)}>{preview}</BasePreviewCard.Popup>
        </BasePreviewCard.Positioner>
      </BasePreviewCard.Portal>
    </BasePreviewCard.Root>
  );
}
