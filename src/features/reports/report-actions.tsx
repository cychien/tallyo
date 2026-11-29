import { actionQueryOptions, callAndRefresh, useActionClient, useActionMutation } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { Delete02Icon, MoreHorizontalIcon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";

import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Field, FormError, Input, Textarea } from "../../components/ui/field.js";
import { PinButton } from "../../components/ui/pin-button.js";
import { Dialog, Menu, MenuItem, MenuSeparator } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { chooseLatest, useIntent } from "../../lib/latest-intent.js";
import type { SavedReport } from "./describe.js";

const m = messages({
  "zh-TW": {
    unpin: "取消釘選",
    pin: "釘選到側欄",
    more: "{name} 的更多動作",
    rename: "重新命名",
    delete: "刪除",
    renameTitle: "重新命名報表",
    cancel: "取消",
    save: "儲存",
    name: "名稱",
    description: "說明",
    optional: "選填",
    descriptionPlaceholder: "這份報表用來看什麼",
    deleteTitle: "刪除報表？",
    deleteConfirm: "刪除報表",
    deleteBody: "「{name}」會從已存報表移除，無法復原。資料本身不受影響。",
    deleteBodyPinned: "「{name}」會從已存報表和每個人的側欄移除，無法復原。資料本身不受影響。",
  },
  "zh-CN": {
    unpin: "取消置顶",
    pin: "置顶到侧边栏",
    more: "{name} 的更多动作",
    rename: "重命名",
    delete: "删除",
    renameTitle: "重命名报表",
    cancel: "取消",
    save: "保存",
    name: "名称",
    description: "说明",
    optional: "选填",
    descriptionPlaceholder: "这份报表用来看什么",
    deleteTitle: "删除报表？",
    deleteConfirm: "删除报表",
    deleteBody: "“{name}”会从已保存报表中移除，无法恢复。数据本身不受影响。",
    deleteBodyPinned: "“{name}”会从已保存报表和每个人的侧边栏中移除，无法恢复。数据本身不受影响。",
  },
  en: {
    unpin: "Unpin",
    pin: "Pin to sidebar",
    more: "More actions for {name}",
    rename: "Rename",
    delete: "Delete",
    renameTitle: "Rename report",
    cancel: "Cancel",
    save: "Save",
    name: "Name",
    description: "Description",
    optional: "Optional",
    descriptionPlaceholder: "What this report is for",
    deleteTitle: "Delete report?",
    deleteConfirm: "Delete report",
    deleteBody: "“{name}” is removed from saved reports and can't be recovered. The data itself isn't affected.",
    deleteBodyPinned: "“{name}” is removed from saved reports and everyone's sidebar, and can't be recovered. The data itself isn't affected.",
  },
});

export function reportPinKey(reportId: string): string {
  return `report-pin:${reportId}`;
}

/** The pin toggle: pinned reports appear in everyone's sidebar. It flips at once; only the last of quick clicks is saved. */
export function PinToggle({ siteId, report, size = "sm", className }: { readonly siteId: string; readonly report: SavedReport; readonly size?: "sm" | "md"; readonly className?: string | undefined }) {
  const client = useActionClient();
  const queryClient = useQueryClient();
  const key = reportPinKey(report.id);
  const pinned = useIntent<boolean>(key) ?? report.pinned;
  const toggle = () => {
    const { queryKey } = actionQueryOptions({ client, queryClient }, "listReports", { siteId });
    chooseLatest(
      key,
      !pinned,
      async (next: boolean) => {
        const saved = queryClient.getQueryData<readonly SavedReport[]>(queryKey)?.find((candidate) => candidate.id === report.id);
        if (saved?.pinned !== next) await callAndRefresh({ client, queryClient }, "pinReport", { siteId, reportId: report.id, pinned: next });
      },
      () => void queryClient.invalidateQueries({ queryKey }),
    );
  };
  const label = pinned ? m("unpin") : m("pin");
  return <PinButton pinned={pinned} aria-label={label} title={label} iconSize={size === "sm" ? 14 : 16} onClick={toggle} className={cx(size === "sm" ? "h-[26px] w-5" : "h-8 w-6", className)} />;
}

/** ⋯ on a report: 重新命名 and 刪除, each confirmed in a dialog. */
export function ReportMenu({
  siteId,
  report,
  onDeleted,
  size = "sm",
  triggerClassName,
}: {
  readonly siteId: string;
  readonly report: SavedReport;
  readonly onDeleted?: (() => void) | undefined;
  readonly size?: "sm" | "md";
  readonly triggerClassName?: string | undefined;
}) {
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  return (
    <>
      <Menu
        label={m("more", { name: report.name })}
        align="end"
        triggerClassName={cx(
          "grid shrink-0 place-items-center text-ghost transition-colors outline-none hover:bg-well hover:text-ink-2 focus-visible:shadow-focus data-[popup-open]:bg-well data-[popup-open]:text-ink-2",
          size === "sm" ? "size-[26px] rounded-[7px]" : "size-8 rounded-md text-mute",
          triggerClassName,
        )}
        trigger={<Icon icon={MoreHorizontalIcon} size={size === "sm" ? 14 : 16} />}
      >
        <MenuItem icon={PencilEdit02Icon} onSelect={() => setDialog("rename")}>
          {m("rename")}
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={Delete02Icon} tone="danger" onSelect={() => setDialog("delete")}>
          {m("delete")}
        </MenuItem>
      </Menu>
      <RenameDialog siteId={siteId} report={report} open={dialog === "rename"} onOpenChange={(open) => setDialog(open ? "rename" : null)} />
      <DeleteDialog siteId={siteId} report={report} open={dialog === "delete"} onOpenChange={(open) => setDialog(open ? "delete" : null)} onDeleted={onDeleted} />
    </>
  );
}

function RenameDialog({ siteId, report, open, onOpenChange }: { readonly siteId: string; readonly report: SavedReport; readonly open: boolean; readonly onOpenChange: (open: boolean) => void }) {
  const update = useActionMutation("updateReport");
  const [name, setName] = useState(report.name);
  const [description, setDescription] = useState(report.description ?? "");

  useEffect(() => {
    if (!open) return;
    setName(report.name);
    setDescription(report.description ?? "");
    update.reset();
    // Reset only when the dialog opens.
  }, [open]);

  const trimmed = name.trim();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m("renameTitle")}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m("cancel")}
          </Button>
          <Button type="submit" form={`rename-${report.id}`} variant="primary" disabled={!trimmed} loading={update.isPending}>
            {m("save")}
          </Button>
        </>
      }
    >
      <form
        id={`rename-${report.id}`}
        className="grid gap-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed) return;
          update.mutate({ siteId, reportId: report.id, name: trimmed, description: description.trim() || null }, { onSuccess: () => onOpenChange(false) });
        }}
      >
        <Field label={m("name")} htmlFor={`rename-${report.id}-name`}>
          <Input id={`rename-${report.id}-name`} autoFocus maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label={m("description")} optional={m("optional")} htmlFor={`rename-${report.id}-description`}>
          <Textarea
            id={`rename-${report.id}-description`}
            rows={3}
            maxLength={500}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={m("descriptionPlaceholder")}
          />
        </Field>
        <FormError error={update.error} />
      </form>
    </Dialog>
  );
}

function DeleteDialog({
  siteId,
  report,
  open,
  onOpenChange,
  onDeleted,
}: {
  readonly siteId: string;
  readonly report: SavedReport;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDeleted?: (() => void) | undefined;
}) {
  // Hook-level: the page showing this report unmounts as soon as the list refreshes without it.
  const remove = useActionMutation("deleteReport", {
    onSuccess: () => {
      onOpenChange(false);
      onDeleted?.();
    },
  });
  useEffect(() => {
    if (open) remove.reset();
  }, [open]);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m("deleteTitle")}
      width={440}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m("cancel")}
          </Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate({ siteId, reportId: report.id })}>
            {m("deleteConfirm")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <p className="text-13 leading-relaxed text-mute">
          {m(report.pinned ? "deleteBodyPinned" : "deleteBody", { name: report.name })}
        </p>
        <FormError error={remove.error} />
      </div>
    </Dialog>
  );
}
