import { useActionMutation } from "@parlor/client/react";
import { ArrowDown03Icon, Tag01Icon } from "@hugeicons/core-free-icons";
import { type FormEvent, useId, useState } from "react";

import type { LinkList, LinkSummary } from "../../../actions/links.js";
import { bareDomain, UTM_FIELDS } from "../../../links/utm.js";
import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Disclosure } from "../../components/ui/disclosure.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { Dialog } from "../../components/ui/overlay.js";
import { TagsInput } from "../../components/ui/tags-input.js";
import { toast } from "../../components/ui/toast.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { UtmInput } from "../utm/utm-input.js";
import { baseOf, randomCode, shortPrefix, useCodeCheck } from "./code.js";
import { downloadQr, LinkQr } from "./qr.js";

const m = messages({
  "zh-TW": {
    nameMissing: "請輸入名稱",
    codeInvalid: "只能用小寫英文、數字和 -，頭尾不能是 -",
    codeTaken: "這個短網址已經有連結了",
    saved: "已儲存",
    savedHint: "已經分享出去的短網址會跟著更新。",
    createdCopied: "連結已建立並複製",
    created: "連結已建立",
    edit: "編輯短連結",
    create: "建立短連結",
    cancel: "取消",
    save: "儲存",
    createCopy: "建立並複製連結",
    destination: "點下去會到哪",
    name: "名稱",
    namePlaceholder: "Mia 雙 11 限動",
    optional: "選填",
    tags: "標籤",
    utm: "UTM 參數",
    shared: "分享出去的連結",
    available: "· 可以使用",
    shortUrl: "短網址",
    download: "下載",
    tagsPlaceholder: "Mia、雙 11",
  },
  "zh-CN": {
    nameMissing: "请输入名称",
    codeInvalid: "只能使用小写字母、数字和 -，且不能以 - 开头或结尾",
    codeTaken: "该短网址已被占用",
    saved: "已保存",
    savedHint: "已分享出去的短网址会同步更新。",
    createdCopied: "链接已创建并复制",
    created: "链接已创建",
    edit: "编辑短链接",
    create: "创建短链接",
    cancel: "取消",
    save: "保存",
    createCopy: "创建并复制链接",
    destination: "点击后跳转到哪里",
    name: "名称",
    namePlaceholder: "小雅双 11 笔记",
    optional: "选填",
    tags: "标签",
    utm: "UTM 参数",
    shared: "用于分享的链接",
    available: "· 可以使用",
    shortUrl: "短网址",
    download: "下载",
    tagsPlaceholder: "小雅、双 11",
  },
  en: {
    nameMissing: "Enter a name",
    codeInvalid: "Use only lowercase letters, numbers and -, not starting or ending with -",
    codeTaken: "This short link is already taken",
    saved: "Saved",
    savedHint: "Short links already shared update along with it.",
    createdCopied: "Link created and copied",
    created: "Link created",
    edit: "Edit short link",
    create: "Create short link",
    cancel: "Cancel",
    save: "Save",
    createCopy: "Create and copy link",
    destination: "Where it goes",
    name: "Name",
    namePlaceholder: "Mia's Black Friday story",
    optional: "Optional",
    tags: "Tags",
    utm: "UTM parameters",
    shared: "The link you share",
    available: "· Available",
    shortUrl: "Short link",
    download: "Download",
    tagsPlaceholder: "Mia, Black Friday",
  },
});

interface LinkDialogProps {
  readonly siteId: string;
  readonly siteDomain: string;
  readonly list: LinkList;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The link to change instead of creating one. */
  readonly editing?: LinkSummary | undefined;
}

/** 建立短連結 or 編輯短連結: where a click lands, a name, tags, optional UTM, and the short link with its QR code. */
export function LinkDialog(props: LinkDialogProps) {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession((n) => n + 1);
  }
  return <LinkForm key={session} {...props} />;
}

function LinkForm({ siteId, siteDomain, list, open, onOpenChange, editing }: LinkDialogProps) {
  const formId = useId();
  const [destination, setDestination] = useState(editing?.destination ?? "");
  const [name, setName] = useState(editing?.name ?? "");
  const [tags, setTags] = useState<readonly string[]>(editing?.tags ?? []);
  const [utm, setUtm] = useState<Record<(typeof UTM_FIELDS)[number], string>>({
    source: editing?.utm.source ?? "",
    medium: editing?.utm.medium ?? "",
    campaign: editing?.utm.campaign ?? "",
    content: editing?.utm.content ?? "",
    term: editing?.utm.term ?? "",
  });
  const [code, setCode] = useState(editing?.code ?? randomCode());
  const [attempted, setAttempted] = useState(false);

  const create = useActionMutation("createLink");
  const update = useActionMutation("updateLink");
  const busy = create.isPending || update.isPending;

  const check = useCodeCheck(siteId, code, !editing);

  const shortUrl = editing?.shortUrl ?? `${list.shortBase}/${code}`;
  const full = /^https?:\/\//i.test(destination.trim());
  const domain = bareDomain(siteDomain);

  const nameError = name.trim() ? null : m("nameMissing");
  const codeError = editing ? null : !check.valid ? m("codeInvalid") : check.available === false ? m("codeTaken") : null;
  const shown = (error: string | null) => (attempted ? error : null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (nameError || codeError) return;
    const common = {
      siteId,
      name: name.trim(),
      destination: destination.trim() || "/",
      tags: [...tags],
      utm: Object.fromEntries(UTM_FIELDS.flatMap((field) => (utm[field].trim() ? [[field, utm[field].trim()]] : []))),
    };
    if (editing) {
      await update.mutateAsync({ ...common, linkId: editing.id });
      toast({ title: m("saved"), description: m("savedHint") });
      onOpenChange(false);
      return;
    }
    const created = await create.mutateAsync({ ...common, code });
    const copied = created.shortUrl ? await navigator.clipboard.writeText(created.shortUrl).then(() => true, () => false) : false;
    toast({ title: copied ? m("createdCopied") : m("created"), description: created.shortUrl ?? undefined });
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? m("edit") : m("create")}
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m("cancel")}
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={busy}>
            {editing ? m("save") : m("createCopy")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event).catch(() => {})} className="grid gap-[18px]">
        <Field label={m("destination")} htmlFor={`${formId}-destination`}>
          <Input
            id={`${formId}-destination`}
            size="lg"
            autoFocus={!editing}
            prefix={full ? undefined : `${domain}/`}
            value={full ? destination : destination.replace(/^\/+/, "")}
            onChange={(event) => setDestination(event.target.value)}
            placeholder={full ? undefined : "collections/sale"}
          />
        </Field>
        <Field label={m("name")} htmlFor={`${formId}-name`} error={shown(nameError)}>
          <Input id={`${formId}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder={m("namePlaceholder")} aria-invalid={Boolean(shown(nameError))} maxLength={120} />
        </Field>
        <Field label={m("tags")} optional={m("optional")} htmlFor={`${formId}-tags`}>
          <TagsInput id={`${formId}-tags`} value={tags} onChange={setTags} options={list.tags} label={m("tags")} placeholder={m("tagsPlaceholder")} />
        </Field>
        <Disclosure icon={Tag01Icon} title={m("utm")} optional={m("optional")} defaultOpen={UTM_FIELDS.some((field) => utm[field] !== "")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {UTM_FIELDS.map((field) => (
              <Field key={field} label={`utm_${field}`} htmlFor={`${formId}-utm-${field}`}>
                <UtmInput id={`${formId}-utm-${field}`} value={utm[field]} onChange={(value) => setUtm((current) => ({ ...current, [field]: value }))} values={list.utmValues[field]} label={`utm_${field}`} />
              </Field>
            ))}
          </div>
        </Disclosure>
        <div className="flex items-center gap-4 rounded-xl bg-sunk p-3 shadow-[inset_0_0_0_1px_var(--color-line)]">
          <LinkQr value={shortUrl} className="size-[76px] shrink-0 rounded-lg p-1 shadow-[inset_0_0_0_1px_var(--color-line-3)]" />
          <div className="grid min-w-0 flex-1 gap-1">
            <span className="flex items-center gap-2 text-12 text-mute-2">
              {m("shared")}
              {!editing && check.valid && check.available ? <span className="text-brand-ink">{m("available")}</span> : null}
            </span>
            <span className="flex min-w-0 items-center text-13.5">
              <span className="shrink-0 text-mute-2">{shortPrefix(editing?.shortUrl ? baseOf(editing.shortUrl) : list.shortBase)}</span>
              {editing ? (
                <span className="truncate font-medium text-ink">{editing.code}</span>
              ) : (
                <input
                  aria-label={m("shortUrl")}
                  value={code}
                  onChange={(event) => setCode(event.target.value.toLowerCase())}
                  className={cx("ml-0.5 h-7 min-w-0 flex-1 rounded-md bg-white px-1.5 font-medium text-ink shadow-field outline-none focus:shadow-focus", shown(codeError) && "shadow-[inset_0_0_0_1px_var(--color-danger)]")}
                />
              )}
            </span>
            {shown(codeError) ? <span className="text-12 text-danger">{codeError}</span> : null}
            <div>
              <button type="button" onClick={() => void downloadQr(shortUrl, `${editing?.code ?? code}.png`)} className="inline-flex items-center gap-1 rounded-sm text-12 text-mute-2 outline-none hover:text-ink focus-visible:shadow-focus">
                <Icon icon={ArrowDown03Icon} size={12} />
                {m("download")}
              </button>
            </div>
          </div>
        </div>
        <FormError error={create.error ?? update.error} />
      </form>
    </Dialog>
  );
}
