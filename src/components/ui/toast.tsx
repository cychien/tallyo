import { Toast } from "@base-ui/react/toast";
import { Cancel01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { type ReactNode, useEffect } from "react";

import { messages } from "../../i18n/index.js";
import { Icon } from "../icon.js";

const m = messages({ "zh-TW": { close: "關閉", notifications: "通知" }, "zh-CN": { close: "关闭", notifications: "通知" }, en: { close: "Close", notifications: "Notifications" } });

const manager = Toast.createToastManager();

/** Toasts asked for before the Toaster mounted (a page announcing on its first load); shown once it has. */
let mounted = false;
const waiting: (() => void)[] = [];

/** A short confirmation at the top center that leaves on its own, with at most one follow-up action. */
export function toast({
  title,
  description,
  action,
}: {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly action?: { readonly label: string; readonly onClick: () => void };
}): void {
  const show = () => {
    const id: string = manager.add({
      title,
      description,
      ...(action
        ? {
            actionProps: {
              children: action.label,
              onClick: () => {
                manager.close(id);
                action.onClick();
              },
            },
          }
        : {}),
    });
  };
  if (mounted) show();
  else waiting.push(show);
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((item) => (
    <Toast.Root
      key={item.id}
      toast={item}
      swipeDirection="up"
      className="pointer-events-auto flex w-max max-w-full translate-y-[var(--toast-swipe-movement-y)] items-center gap-2.5 rounded-xl bg-white py-2.5 pr-[9px] pl-4 shadow-pop transition-[opacity,translate] duration-200 ease-out select-none data-ending-style:-translate-y-2 data-ending-style:opacity-0 data-starting-style:-translate-y-2 data-starting-style:opacity-0 data-swiping:transition-none"
    >
      <Icon icon={CheckmarkCircle02Icon} size={16} className="shrink-0 text-brand" />
      <Toast.Content className="min-w-0 flex-1">
        <Toast.Title className="text-13.5 leading-[20px] font-medium text-ink" />
        <Toast.Description className="text-13 leading-[20px] [overflow-wrap:anywhere] text-mute" />
      </Toast.Content>
      <div className="flex shrink-0 items-center gap-0.5">
        <Toast.Action className="h-7 cursor-pointer rounded-md px-2 text-13 font-medium text-brand hover:bg-brand-soft" />
        <Toast.Close aria-label={m("close")} className="grid size-7 cursor-pointer place-items-center rounded-md text-mute-2 hover:bg-well hover:text-ink">
          <Icon icon={Cancel01Icon} size={14} />
        </Toast.Close>
      </div>
    </Toast.Root>
  ));
}

export function Toaster() {
  useEffect(() => {
    mounted = true;
    for (const show of waiting.splice(0)) show();
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <Toast.Provider toastManager={manager}>
      <Toast.Portal>
        <Toast.Viewport aria-label={m("notifications")} className="fixed top-4 left-1/2 z-[60] flex w-[min(480px,calc(100vw-24px))] -translate-x-1/2 pointer-events-none flex-col items-center gap-2 outline-none">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
