import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { ArrowDown03Icon, Tag01Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useState } from "react";

import type { LinkList, LinkSummary } from "../../../actions/links.js";
import { Icon } from "../../components/icon.js";
import { Autocomplete } from "../../components/ui/autocomplete.js";
import { Button } from "../../components/ui/button.js";
import { Disclosure } from "../../components/ui/disclosure.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { Dialog } from "../../components/ui/overlay.js";
import { toast } from "../../components/ui/toast.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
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
    edit: "編輯追蹤連結",
    create: "建立追蹤連結",
    cancel: "取消",
    save: "儲存",
    createCopy: "建立並複製連結",
    destination: "點下去會到哪",
    name: "名稱",
    namePlaceholder: "Mia 雙 11 限動",
    owner: "對象",
    optional: "選填",
    ownerLinks: "{n} 條",
    ownerPlaceholder: "網紅、媒體或你的渠道",
    tags: "標籤",
    utm: "UTM 參數",
    shared: "分享出去的連結",
    available: "· 可以使用",
    shortUrl: "短網址",
    removeTag: "移除標籤 {tag}",
    addTag: "新增標籤",
    tagsPlaceholder: "網紅、雙 11",
  },
  en: {
    nameMissing: "Enter a name",
    codeInvalid: "Use only lowercase letters, numbers and -, not starting or ending with -",
    codeTaken: "This short link is already taken",
    saved: "Saved",
    savedHint: "Short links already shared update along with it.",
    createdCopied: "Link created and copied",
    created: "Link created",
    edit: "Edit tracked link",
    create: "Create tracked link",
    cancel: "Cancel",
    save: "Save",
    createCopy: "Create and copy link",
    destination: "Where it goes",
    name: "Name",
    namePlaceholder: "Mia's 11.11 story",
    owner: "Partner",
    optional: "Optional",
    ownerLinks: { one: "{n} link", other: "{n} links" },
    ownerPlaceholder: "An influencer, a publication or your own channel",
    tags: "Tags",
    utm: "UTM parameters",
    shared: "The link you share",
    available: "· Available",
    shortUrl: "Short link",
    removeTag: "Remove tag {tag}",
    addTag: "Add tag",
    tagsPlaceholder: "influencer, 11.11",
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

const UTM_FIELDS = ["source", "medium", "campaign", "content"] as const;
const CODE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/** 建立追蹤連結 or 編輯追蹤連結: where a click lands, a name, who it is for, tags, UTM, and the short link with its QR code. */
export function LinkDialog(props: LinkDialogProps) {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession((n) => n + 1);
  }
  return <LinkForm key={session} {...props} />;
}

function randomCode(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => alphabet[byte % alphabet.length]).join("");
}

function LinkForm({ siteId, siteDomain, list, open, onOpenChange, editing }: LinkDialogProps) {
  const formId = useId();
  const [destination, setDestination] = useState(editing?.destination ?? "");
  const [name, setName] = useState(editing?.name ?? "");
  const [owner, setOwner] = useState(editing?.owner?.name ?? "");
  const [tags, setTags] = useState<readonly string[]>(editing?.tags ?? []);
  const [utm, setUtm] = useState<Record<(typeof UTM_FIELDS)[number], string>>({
    source: editing?.utm.source ?? "",
    medium: editing?.utm.medium ?? "",
    campaign: editing?.utm.campaign ?? "",
    content: editing?.utm.content ?? "",
  });
  const [code, setCode] = useState(editing?.code ?? randomCode());
  const [attempted, setAttempted] = useState(false);

  const create = useActionMutation("createLink");
  const update = useActionMutation("updateLink");
  const busy = create.isPending || update.isPending;

  const [checked, setChecked] = useState(code);
  useEffect(() => {
    const timer = setTimeout(() => setChecked(code), 250);
    return () => clearTimeout(timer);
  }, [code]);
  const codeValid = CODE.test(code);
  const availability = useActionQuery("checkLinkCode", { siteId, code: checked }, { enabled: !editing && codeValid && checked === code, placeholderData: keepPreviousData });

  const siteCode = list.siteCode ?? list.suggestedSiteCode;
  const shortUrl = editing?.shortUrl ?? `https://${list.shortDomain}/${siteCode}/${code}`;
  const full = /^https?:\/\//i.test(destination.trim());
  const domain = siteDomain.replace(/^https?:\/\//i, "").replace(/\/+$/, "");

  const nameError = name.trim() ? null : m("nameMissing");
  const codeError = editing ? null : !codeValid ? m("codeInvalid") : availability.data?.available === false && checked === code ? m("codeTaken") : null;
  const shown = (error: string | null) => (attempted ? error : null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (nameError || codeError) return;
    const common = {
      siteId,
      name: name.trim(),
      destination: destination.trim() || "/",
      owner: owner.trim() ? { name: owner.trim() } : null,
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
        <div className="grid gap-[18px] sm:grid-cols-2">
          <Field label={m("owner")} optional={m("optional")} htmlFor={`${formId}-owner`}>
            <Autocomplete
              id={`${formId}-owner`}
              value={owner}
              onChange={setOwner}
              items={list.owners.map((item) => ({ value: item.name, hint: m("ownerLinks", { n: item.links }) }))}
              placeholder={m("ownerPlaceholder")}
              label={m("owner")}
            />
          </Field>
          <Field label={m("tags")} optional={m("optional")}>
            <TagsInput tags={tags} onChange={setTags} />
          </Field>
        </div>
        <Disclosure icon={Tag01Icon} title={m("utm")} optional={m("optional")} defaultOpen={UTM_FIELDS.some((field) => utm[field] !== "")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {UTM_FIELDS.map((field) => (
              <Field key={field} label={<span className="font-mono text-12">utm_{field}</span>} htmlFor={`${formId}-utm-${field}`}>
                <Input id={`${formId}-utm-${field}`} value={utm[field]} onChange={(event) => setUtm((current) => ({ ...current, [field]: event.target.value }))} maxLength={200} />
              </Field>
            ))}
          </div>
        </Disclosure>
        <div className="flex items-center gap-4 rounded-xl bg-sunk p-3 shadow-[inset_0_0_0_1px_var(--color-line)]">
          <LinkQr value={shortUrl} className="size-[76px] shrink-0 rounded-lg p-1 shadow-[inset_0_0_0_1px_var(--color-line-3)]" />
          <div className="grid min-w-0 flex-1 gap-1">
            <span className="flex items-center gap-2 text-12 text-mute-2">
              {m("shared")}
              {!editing && codeValid && availability.data?.available && checked === code ? <span className="text-brand-ink">{m("available")}</span> : null}
            </span>
            <span className="flex min-w-0 items-center font-mono text-13.5">
              <span className="shrink-0 text-mute-2">
                {list.shortDomain}/{siteCode}/
              </span>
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
                QR code
              </button>
            </div>
          </div>
        </div>
        <FormError error={create.error ?? update.error} />
      </form>
    </Dialog>
  );
}

/** Free tags as chips: Enter or a comma adds what is typed, Backspace on an empty field removes the last. */
function TagsInput({ tags, onChange }: { readonly tags: readonly string[]; readonly onChange: (tags: readonly string[]) => void }) {
  const [text, setText] = useState("");
  const add = (value: string) => {
    const tag = value.trim().replace(/\s+/g, " ");
    if (tag && !tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) onChange([...tags, tag].slice(0, 20));
    setText("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === "Enter" || event.key === "," || event.key === "，") && text.trim()) {
      event.preventDefault();
      add(text);
    } else if (event.key === "Backspace" && text === "" && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  };
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-field bg-white px-2 py-1 shadow-field focus-within:shadow-focus">
        {tags.map((tag) => (
          <span key={tag} className="flex h-6 items-center gap-1 rounded-md bg-well pr-1 pl-2 text-12.5 text-ink-2">
            {tag}
            <button type="button" aria-label={m("removeTag", { tag })} onClick={() => onChange(tags.filter((item) => item !== tag))} className="grid size-4 place-items-center rounded-sm text-faint hover:text-ink">
              ×
            </button>
          </span>
        ))}
        <input
          aria-label={m("addTag")}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => add(text)}
          placeholder={tags.length === 0 ? m("tagsPlaceholder") : ""}
          className="h-7 min-w-16 flex-1 bg-transparent text-13.5 outline-none placeholder:text-faint"
        />
    </div>
  );
}
