import { useActionMutation } from "@parlor/client/react";
import { Delete02Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import type { LinkOwnerSummary } from "../../../actions/links.js";
import { Button, IconButton } from "../../components/ui/button.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { FormError, Input } from "../../components/ui/field.js";
import { Dialog } from "../../components/ui/overlay.js";

/** 管理對象: rename or delete the people and channels links are made for. A deleted owner's links stay, without an owner. */
export function OwnersDialog({
  siteId,
  owners,
  open,
  onOpenChange,
}: {
  readonly siteId: string;
  readonly owners: readonly LinkOwnerSummary[];
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const [editing, setEditing] = useState<{ readonly id: string; readonly name: string } | null>(null);
  const [deleting, setDeleting] = useState<LinkOwnerSummary | null>(null);
  const rename = useActionMutation("renameLinkOwner");
  const remove = useActionMutation("deleteLinkOwner");

  const save = async () => {
    if (!editing || !editing.name.trim()) return;
    await rename.mutateAsync({ siteId, ownerId: editing.id, name: editing.name.trim() });
    setEditing(null);
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title="管理對象"
        description="對象是在建立連結時順手新增的。改名後，報表裡的歷史數據會跟著新名字。"
        width={480}
      >
        {owners.length === 0 ? (
          <p className="pb-3 text-13 text-mute">還沒有對象。建立連結時在「對象」輸入名字就會新增。</p>
        ) : (
          <ul className="-mx-1 grid pb-2">
            {owners.map((owner) => (
              <li key={owner.id} className="flex min-h-11 items-center gap-2 rounded-md px-1">
                {editing?.id === owner.id ? (
                  <form
                    className="flex flex-1 items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save().catch(() => {});
                    }}
                  >
                    <Input autoFocus value={editing.name} onChange={(event) => setEditing({ id: owner.id, name: event.target.value })} maxLength={80} className="flex-1" />
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      取消
                    </Button>
                    <Button size="sm" variant="primary" type="submit" loading={rename.isPending}>
                      儲存
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-13.5 text-ink">{owner.name}</span>
                    <span className="text-12 text-mute-2">{owner.links} 條連結</span>
                    <IconButton icon={PencilEdit02Icon} label={`把 ${owner.name} 改名`} onClick={() => setEditing({ id: owner.id, name: owner.name })} />
                    <IconButton icon={Delete02Icon} label={`刪除 ${owner.name}`} onClick={() => setDeleting(owner)} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <FormError error={rename.error} />
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title={`刪除對象「${deleting?.name ?? ""}」？`}
        description="它的連結會留著、繼續轉址，只是不再屬於任何對象，報表也不再把它們算在這個對象下。"
        confirmLabel="刪除"
        tone="danger"
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (!deleting) return;
          void remove.mutateAsync({ siteId, ownerId: deleting.id }).then(() => setDeleting(null), () => {});
        }}
      />
    </>
  );
}
