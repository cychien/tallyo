import { useActionMutation } from "@parlor/client/react";

import type { LinkSummary } from "../../../actions/links.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { toast } from "../../components/ui/toast.js";
import { messages } from "../../i18n/index.js";
import { readableUrl } from "./copy.js";

const m = messages({
  "zh-TW": {
    shortTitle: "刪除短連結「{name}」？",
    shortBody: "{url} 會立刻停止轉址，已經分享或印出去的地方都會打不開；它在 UTM 產生器的紀錄也會一起刪除。它帶來的造訪與訂單仍留在報表裡。刪除後無法復原。",
    urlTitle: "刪除這個儲存的網址？",
    urlBody: "它會從 UTM 產生器的清單移除，網址本身已經分享出去的地方不受影響。它帶來的造訪仍留在報表裡。刪除後無法復原。",
    confirm: "刪除",
    deleted: "已刪除",
  },
  "zh-CN": {
    shortTitle: "删除短链接“{name}”？",
    shortBody: "{url} 会立即停止跳转，已经分享或印出去的地方都将无法打开；它在 UTM 生成器中的记录也会一并删除。它带来的访问和订单仍保留在报表中。删除后无法恢复。",
    urlTitle: "删除这个保存的网址？",
    urlBody: "它会从 UTM 生成器的列表中移除，已经分享出去的网址本身不受影响。它带来的访问仍保留在报表中。删除后无法恢复。",
    confirm: "删除",
    deleted: "已删除",
  },
  en: {
    shortTitle: "Delete the short link “{name}”?",
    shortBody: "{url} stops redirecting right away, so wherever it was shared or printed it will no longer open, and its entry in the UTM builder goes with it. The visits and orders it brought stay in your reports. This can't be undone.",
    urlTitle: "Delete this saved URL?",
    urlBody: "It leaves the UTM builder's list; the URL itself keeps working wherever it was shared. The visits it brought stay in your reports. This can't be undone.",
    confirm: "Delete",
    deleted: "Deleted",
  },
});

/** Asks before deleting a link for good, saying what stops working: a short link's redirect, or only a saved URL's place in the list. */
export function DeleteLinkDialog({ siteId, link, onClose }: { readonly siteId: string; readonly link: LinkSummary | null; readonly onClose: () => void }) {
  const remove = useActionMutation("deleteLink");
  const short = link?.shortUrl ?? null;
  return (
    <ConfirmDialog
      open={link !== null}
      onOpenChange={(open) => {
        if (open) return;
        onClose();
        remove.reset();
      }}
      title={short ? m("shortTitle", { name: link?.name ?? "" }) : m("urlTitle")}
      description={short ? m("shortBody", { url: readableUrl(short) }) : m("urlBody")}
      confirmLabel={m("confirm")}
      busy={remove.isPending}
      error={remove.error}
      onConfirm={() => {
        if (!link) return;
        void remove.mutateAsync({ siteId, linkId: link.id }).then(
          () => {
            onClose();
            toast({ title: m("deleted") });
          },
          () => {},
        );
      }}
    />
  );
}
