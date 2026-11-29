import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";
import { type FormEvent, useId, useState } from "react";

import { AvatarUploader } from "../../components/ui/avatar.js";
import { Button } from "../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../components/ui/card.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { Field, Input } from "../../components/ui/field.js";
import { messages } from "../../i18n/index.js";
import { setActiveOrg } from "../../org.js";
import { lastSite } from "../../shell/preferences.js";
import { canAdmin, useCurrentOrg } from "../../lib/active-org.js";
import { useDraft } from "./draft.js";
import { LockedNote, SaveStatus } from "./save-status.js";

const m = messages({
  "zh-TW": {
    title: "組織資料",
    adminsOnly: "只有管理員和擁有者可以修改組織資料",
    save: "儲存",
    avatarHint: "PNG、JPG 或 SVG，建議 256 × 256 以上。",
    name: "組織名稱",
    nameHint: "通常是公司或品牌名稱。",
    delete: "刪除組織",
    deleteBody: "{org}的 {n} 個網站、目標、報表、金鑰與資料一併刪除，無法復原。",
    deleteBodyNoSites: "{org}的目標、報表、金鑰與資料一併刪除，無法復原。",
    ownersOnly: "只有擁有者可以刪除",
    deleteTitle: "刪除{org}？",
    deleteConfirmBody: "組織裡的網站、目標、報表、金鑰與資料一併刪除，所有成員都會失去存取，無法復原。訂閱會立即取消，不再扣款。",
    deleteConfirm: "永久刪除組織",
  },
  "zh-CN": {
    title: "组织信息",
    adminsOnly: "只有管理员和所有者可以修改组织信息",
    save: "保存",
    avatarHint: "PNG、JPG 或 SVG，建议 256 × 256 以上。",
    name: "组织名称",
    nameHint: "通常是公司或品牌名称。",
    delete: "删除组织",
    deleteBody: "{org}的 {n} 个网站、目标、报表、密钥与数据将一并删除，且无法恢复。",
    deleteBodyNoSites: "{org}的目标、报表、密钥与数据将一并删除，且无法恢复。",
    ownersOnly: "只有所有者可以删除",
    deleteTitle: "删除{org}？",
    deleteConfirmBody: "组织中的网站、目标、报表、密钥与数据将一并删除，所有成员都会失去访问权限，且无法恢复。订阅会立即取消，不再扣费。",
    deleteConfirm: "永久删除组织",
  },
  en: {
    title: "Organization details",
    adminsOnly: "Only admins and owners can edit the organization's details",
    save: "Save",
    avatarHint: "PNG, JPG or SVG, at least 256 × 256 recommended.",
    name: "Organization name",
    nameHint: "Usually your company or brand name.",
    delete: "Delete organization",
    deleteBody: { one: "{org}'s {n} site, goals, reports, keys and data are deleted with it, and can't be recovered.", other: "{org}'s {n} sites, goals, reports, keys and data are deleted with it, and can't be recovered." },
    deleteBodyNoSites: "{org}'s goals, reports, keys and data are deleted with it, and can't be recovered.",
    ownersOnly: "Only owners can delete it",
    deleteTitle: "Delete {org}?",
    deleteConfirmBody: "The organization's sites, goals, reports, keys and data are deleted, every member loses access, and it can't be recovered. The subscription is canceled immediately, with no further charges.",
    deleteConfirm: "Delete organization permanently",
  },
});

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
      title={m("title")}
      footer={
        <>
          <SaveStatus error={update.error ?? avatar.error} saved={update.isSuccess && !dirty} hint={editable ? undefined : m("adminsOnly")} />
          {editable ? (
            <FooterEnd>
              <Button type="submit" form={formId} variant="primary" disabled={!dirty || !name.trim()} loading={update.isPending}>
                {m("save")}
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
        hint={m("avatarHint")}
        disabled={!editable}
        onChange={(image) => avatar.mutateAsync({ avatar: image })}
      />
      <form id={formId} onSubmit={save}>
        <Field label={m("name")} hint={m("nameHint")} htmlFor={`${formId}-name`} className="max-w-[420px]">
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
  return (
    <>
      <SettingsCard
        tone="danger"
        title={m("delete")}
        description={sites.length > 0 ? m("deleteBody", { org: org.name, n: sites.length }) : m("deleteBodyNoSites", { org: org.name })}
        footer={
          <>
            {isOwner ? null : <LockedNote>{m("ownersOnly")}</LockedNote>}
            <FooterEnd>
              <Button variant="danger" icon={Delete02Icon} disabled={!isOwner} onClick={() => setOpen(true)}>
                {m("delete")}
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
        title={m("deleteTitle", { org: org.name })}
        description={m("deleteConfirmBody")}
        confirmLabel={m("deleteConfirm")}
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
