import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";
import { type FormEvent, useId, useState } from "react";

import { AvatarUploader } from "../../components/ui/avatar.js";
import { Button } from "../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../components/ui/card.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { Field, Input } from "../../components/ui/field.js";
import { setActiveOrg } from "../../org.js";
import { lastSite } from "../../shell/preferences.js";
import { canAdmin, useCurrentOrg } from "../../lib/active-org.js";
import { useDraft } from "./draft.js";
import { LockedNote, SaveStatus } from "./save-status.js";

export function OrgProfileCard() {
  const org = useCurrentOrg();
  const editable = canAdmin(org.role);
  const [name, setName, dirty] = useDraft(org.name);
  const update = useActionMutation("updateOrg");
  const avatar = useActionMutation("updateOrg");
  const formId = useId();
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ name: name.trim() });
  };
  return (
    <SettingsCard
      title="組織資料"
      footer={
        <>
          <SaveStatus error={update.error ?? avatar.error} saved={update.isSuccess && !dirty} hint={editable ? undefined : "只有管理員和擁有者可以修改組織資料"} />
          {editable ? (
            <FooterEnd>
              <Button type="submit" form={formId} variant="primary" disabled={!dirty || !name.trim()} loading={update.isPending}>
                儲存
              </Button>
            </FooterEnd>
          ) : null}
        </>
      }
    >
      <AvatarUploader
        kind="org"
        name={org.name}
        image={org.avatar}
        hint="PNG、JPG 或 SVG，建議 256 × 256 以上。"
        disabled={!editable}
        busy={avatar.isPending}
        onChange={(image) => avatar.mutate({ avatar: image })}
      />
      <form id={formId} onSubmit={save}>
        <Field label="組織名稱" hint="通常是公司或品牌名稱。" htmlFor={`${formId}-name`} className="max-w-[420px]">
          <Input id={`${formId}-name`} value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} disabled={!editable} />
        </Field>
      </form>
    </SettingsCard>
  );
}

export function DeleteOrgCard() {
  const org = useCurrentOrg();
  const { data: sites } = useActionSuspenseQuery("listSites", {});
  const [open, setOpen] = useState(false);
  const remove = useActionMutation("deleteOrg");
  const isOwner = org.role === "owner";
  const siteCount = sites.length > 0 ? `的 ${sites.length} 個網站、` : "的";
  return (
    <>
      <SettingsCard
        tone="danger"
        title="刪除組織"
        description={`${org.name}${siteCount}目標、報表、金鑰與資料一併刪除，無法復原。`}
        footer={
          <>
            {isOwner ? null : <LockedNote>只有擁有者可以刪除</LockedNote>}
            <FooterEnd>
              <Button variant="danger" icon={Delete02Icon} disabled={!isOwner} onClick={() => setOpen(true)}>
                刪除組織
              </Button>
            </FooterEnd>
          </>
        }
      />
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) remove.reset();
        }}
        title={`刪除${org.name}？`}
        description="組織裡的網站、目標、報表、金鑰與資料一併刪除，所有成員都會失去存取，無法復原。訂閱會立即取消，不再扣款。"
        confirmLabel="永久刪除組織"
        typeToConfirm={org.name}
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          remove.mutate(
            { confirmName: org.name },
            {
              onSuccess: () => {
                setActiveOrg(null);
                lastSite.set(null);
                window.location.assign("/");
              },
            },
          )
        }
      />
    </>
  );
}
