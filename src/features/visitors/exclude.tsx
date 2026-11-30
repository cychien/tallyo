import { useActionMutation } from "@parlor/client/react";

import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { messages } from "../../i18n/index.js";
import { type VisitorIdentity, visitorName } from "./parts.js";

const m = messages({
  "zh-TW": {
    exclude: "排除訪客",
    title: "排除 {name}？",
    body: "{name} 的所有造訪、事件與訂單都會從報表、訪客列表與嵌入小工具消失，之後的新活動也一樣。資料不會刪除，可以在「網站設定 → 排除訪客」還原。",
  },
  "zh-CN": {
    exclude: "排除访客",
    title: "排除 {name}？",
    body: "{name} 的所有访问、事件和订单都会从报表、访客列表和嵌入小组件中消失，之后的新活动也一样。数据不会删除，可以在“网站设置 → 排除访客”中恢复。",
  },
  en: {
    exclude: "Exclude visitor",
    title: "Exclude {name}?",
    body: "All of {name}'s visits, events and orders leave the reports, the visitor list and embedded widgets, and so will anything they do from now on. Nothing is deleted: restore them in Site settings → Excluded visitors.",
  },
});

export const EXCLUDE_LABEL = m("exclude");

/** Asks before taking a visitor out of the site's numbers; `onExcluded` runs once they are out. */
export function ExcludeVisitorDialog({
  siteId,
  visitor,
  onClose,
  onExcluded,
}: {
  readonly siteId: string;
  readonly visitor: VisitorIdentity | null;
  readonly onClose: () => void;
  readonly onExcluded?: (() => void) | undefined;
}) {
  const exclude = useActionMutation("excludeVisitor");
  const name = visitor ? visitorName(visitor) : "";
  return (
    <ConfirmDialog
      open={visitor !== null}
      onOpenChange={(open) => {
        if (!open) {
          exclude.reset();
          onClose();
        }
      }}
      title={m("title", { name })}
      description={m("body", { name })}
      confirmLabel={m("exclude")}
      busy={exclude.isPending}
      error={exclude.error}
      onConfirm={() => {
        if (!visitor) return;
        exclude.mutate(
          { siteId, visitorId: visitor.id },
          {
            onSuccess: () => {
              onClose();
              onExcluded?.();
            },
          },
        );
      }}
    />
  );
}
