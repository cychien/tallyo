import { useActionMutation } from "@parlor/client/react";
import { ArrowUpRight03Icon, Copy01Icon, QrCodeIcon, Unlink04Icon } from "@hugeicons/core-free-icons";
import { type ReactNode, useEffect, useId, useState } from "react";

import type { LinkList } from "../../../actions/links.js";
import { bareDomain, destinationUrl, UTM_FIELDS, type UtmField, utmUrl } from "../../../links/utm.js";
import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/choice.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { Tooltip } from "../../components/ui/overlay.js";
import { TagsInput } from "../../components/ui/tags-input.js";
import { toast } from "../../components/ui/toast.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { randomCode, shortPrefix, useCodeCheck } from "../links/code.js";
import { decoded, readableUrl } from "../links/copy.js";
import { downloadQr, LinkQr } from "../links/qr.js";
import { UtmInput } from "./utm-input.js";

const m = messages({
  "zh-TW": {
    destination: "點下去會到哪",
    clear: "清空",
    source: "來源",
    medium: "媒介",
    campaign: "活動",
    content: "內容",
    term: "關鍵字",
    tags: "標籤",
    optional: "選填",
    required: "必填",
    sourcePlaceholder: "例如 instagram",
    mediumPlaceholder: "例如 social",
    campaignPlaceholder: "例如 winter_sale",
    contentPlaceholder: "例如 mia_story",
    termPlaceholder: "例如 linen_apron",
    tagsPlaceholder: "網紅、雙 11",
    output: "要產生的連結",
    long: "長網址",
    short: "短連結",
    badDestination: "目的地要是網站上的路徑，或 http(s) 開頭的網址",
    copyAndSave: "複製並儲存",
    copy: "複製",
    saved: "已複製並儲存",
    savedAgain: "已複製，這組網址之前存過",
    copied: "已複製",
    copyFailed: "無法複製，請手動選取網址",
    shortUrl: "短網址",
    codeInvalid: "只能用小寫英文、數字和 -，頭尾不能是 -",
    codeTaken: "這個短網址已經有連結了",
    available: "可以使用",
    name: "名稱",
    namePlaceholder: "Mia 冬季特賣限動",
    nameMissing: "請輸入名稱",
    goesTo: "轉到 {url}",
    create: "儲存並建立短連結",
    created: "短連結已建立並複製",
    createdNotCopied: "短連結已建立",
  },
  "zh-CN": {
    destination: "点击后跳转到哪里",
    clear: "清空",
    source: "来源",
    medium: "媒介",
    campaign: "活动",
    content: "内容",
    term: "关键词",
    tags: "标签",
    optional: "选填",
    required: "必填",
    sourcePlaceholder: "例如 xiaohongshu",
    mediumPlaceholder: "例如 social",
    campaignPlaceholder: "例如 winter_sale",
    contentPlaceholder: "例如 xiaoya_note",
    termPlaceholder: "例如 linen_apron",
    tagsPlaceholder: "达人、双 11",
    output: "要生成的链接",
    long: "长网址",
    short: "短链接",
    badDestination: "目标地址须为网站上的路径，或以 http(s) 开头的网址",
    copyAndSave: "复制并保存",
    copy: "复制",
    saved: "已复制并保存",
    savedAgain: "已复制，该网址之前已保存过",
    copied: "已复制",
    copyFailed: "无法复制，请手动选择网址",
    shortUrl: "短网址",
    codeInvalid: "只能使用小写字母、数字和 -，且不能以 - 开头或结尾",
    codeTaken: "该短网址已被占用",
    available: "可以使用",
    name: "名称",
    namePlaceholder: "小雅冬季特卖笔记",
    nameMissing: "请输入名称",
    goesTo: "跳转到 {url}",
    create: "保存并创建短链接",
    created: "短链接已创建并复制",
    createdNotCopied: "短链接已创建",
  },
  en: {
    destination: "Where it goes",
    clear: "Clear",
    source: "Source",
    medium: "Medium",
    campaign: "Campaign",
    content: "Content",
    term: "Term",
    tags: "Tags",
    optional: "Optional",
    required: "Required",
    sourcePlaceholder: "e.g. instagram",
    mediumPlaceholder: "e.g. social",
    campaignPlaceholder: "e.g. winter_sale",
    contentPlaceholder: "e.g. mia_story",
    termPlaceholder: "e.g. linen_apron",
    tagsPlaceholder: "influencer, Black Friday",
    output: "Link to create",
    long: "Long URL",
    short: "Short link",
    badDestination: "The destination must be a path on the site or a URL starting with http(s)",
    copyAndSave: "Copy and save",
    copy: "Copy",
    saved: "Copied and saved",
    savedAgain: "Copied; this URL was already saved",
    copied: "Copied",
    copyFailed: "Couldn't copy; select the URL instead",
    shortUrl: "Short link",
    codeInvalid: "Use only lowercase letters, numbers and -, not starting or ending with -",
    codeTaken: "This short link is already taken",
    available: "Available",
    name: "Name",
    namePlaceholder: "Mia's winter sale story",
    nameMissing: "Enter a name",
    goesTo: "Goes to {url}",
    create: "Save and create short link",
    created: "Short link created and copied",
    createdNotCopied: "Short link created",
  },
});

export interface UtmDraft {
  readonly destination: string;
  readonly utm: { readonly [K in UtmField]: string };
  readonly tags: readonly string[];
}

export const EMPTY_DRAFT: UtmDraft = { destination: "", utm: { source: "", medium: "", campaign: "", content: "", term: "" }, tags: [] };

const REQUIRED: readonly UtmField[] = ["source", "medium", "campaign"];
const PLACEHOLDER = {
  source: "sourcePlaceholder",
  medium: "mediumPlaceholder",
  campaign: "campaignPlaceholder",
  content: "contentPlaceholder",
  term: "termPlaceholder",
} as const satisfies Record<UtmField, string>;

export type UtmOutput = "long" | "short";

function draftUrl(draft: UtmDraft, siteDomain: string): URL | undefined {
  const destination = destinationUrl(draft.destination || "/", siteDomain);
  return destination ? utmUrl(destination, draft.utm, { exact: true }) : undefined;
}

function isEmpty(draft: UtmDraft): boolean {
  return draft.destination.trim() === "" && draft.tags.length === 0 && UTM_FIELDS.every((field) => draft.utm[field] === "");
}

function missingFields(draft: UtmDraft): readonly UtmField[] {
  return REQUIRED.filter((field) => draft.utm[field].trim() === "");
}

async function copyText(text: string): Promise<boolean> {
  return navigator.clipboard.writeText(text).then(
    () => true,
    () => false,
  );
}

/** Where a click lands and the five UTM fields, each offering the values the site's links already use, then the tags. */
export function UtmForm({
  draft,
  onChange,
  onClear,
  list,
  siteDomain,
  showErrors,
}: {
  readonly draft: UtmDraft;
  readonly onChange: (draft: UtmDraft) => void;
  /** Empties every field, for the next URL. */
  readonly onClear: () => void;
  readonly list: LinkList;
  readonly siteDomain: string;
  readonly showErrors: boolean;
}) {
  const formId = useId();
  const full = /^https?:\/\//i.test(draft.destination.trim());
  const missing = showErrors ? missingFields(draft) : [];
  const badDestination = draft.destination.trim() !== "" && !destinationUrl(draft.destination, siteDomain);
  const setUtm = (field: UtmField, value: string) => onChange({ ...draft, utm: { ...draft.utm, [field]: value } });

  return (
    <Card className="px-6 pt-5 pb-2">
      <Field
        label={m("destination")}
        htmlFor={`${formId}-destination`}
        error={badDestination ? m("badDestination") : null}
        aside={
          isEmpty(draft) ? null : (
            <button type="button" onClick={onClear} className="rounded-sm text-12.5 text-mute-2 outline-none hover:text-ink focus-visible:shadow-focus">
              {m("clear")}
            </button>
          )
        }
        className="border-b border-line pb-5"
      >
        <Input
          id={`${formId}-destination`}
          size="lg"
          className="max-w-[564px]"
          prefix={full ? undefined : `${bareDomain(siteDomain)}/`}
          value={full ? draft.destination : draft.destination.replace(/^\/+/, "")}
          onChange={(event) => onChange({ ...draft, destination: event.target.value })}
          placeholder={full ? undefined : "collections/sale"}
          aria-invalid={badDestination}
        />
      </Field>
      {UTM_FIELDS.map((field) => {
        const optional = !REQUIRED.includes(field);
        const invalid = missing.includes(field);
        return (
          <FormRow key={field} htmlFor={`${formId}-${field}`} label={m(field)} detail={`utm_${field}`} optional={optional ? m("optional") : undefined}>
            <UtmInput id={`${formId}-${field}`} value={draft.utm[field]} onChange={(value) => setUtm(field, value)} values={list.utmValues[field]} label={`utm_${field}`} placeholder={m(PLACEHOLDER[field])} invalid={invalid} />
            {invalid ? <p className="mt-1.5 text-12 text-danger">{m("required")}</p> : null}
          </FormRow>
        );
      })}
      <FormRow htmlFor={`${formId}-tags`} label={m("tags")} optional={m("optional")} last>
        <TagsInput id={`${formId}-tags`} value={draft.tags} onChange={(tags) => onChange({ ...draft, tags })} options={list.tags} label={m("tags")} placeholder={m("tagsPlaceholder")} />
      </FormRow>
    </Card>
  );
}

function FormRow({
  label,
  detail,
  optional,
  htmlFor,
  last = false,
  children,
}: {
  readonly label: string;
  readonly detail?: string | undefined;
  readonly optional?: string | undefined;
  readonly htmlFor: string;
  readonly last?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className={cx("grid grid-cols-[148px_minmax(0,1fr)] gap-4 py-3.5", !last && "border-b border-line-2")}>
      <label htmlFor={htmlFor} className="grid content-start gap-0.5 pt-[7px]">
        <span className="flex items-baseline gap-1.5 text-13 font-medium text-ink-2">
          {label}
          {optional ? <span className="text-12 font-normal text-faint">{optional}</span> : null}
        </span>
        {detail ? <span className="text-12 text-faint">{detail}</span> : null}
      </label>
      <div className="min-w-0 max-w-[400px]">{children}</div>
    </div>
  );
}

/** The draft's URL as it will be shared, its UTM values as badges; it wraps between parameters, not inside one. */
function UrlPreview({ url }: { readonly url: URL }) {
  const params = [...url.searchParams];
  return (
    <p className="rounded-[10px] bg-sunk px-3.5 py-3 text-13 leading-[22px] break-all text-ink shadow-[inset_0_0_0_1px_var(--color-line)]">
      <span className="text-mute">{url.origin}</span>
      {decoded(url.pathname)}
      {params.map(([key, value], index) => (
        <span key={key} className="inline-block max-w-full">
          <span className="text-mute">
            {index === 0 ? "?" : "&"}
            {key}=
          </span>
          <span className="rounded-[5px] bg-brand-soft px-1 py-0.5 font-medium text-brand-ink shadow-[inset_0_0_0_1px_var(--color-brand-line)] [box-decoration-break:clone]">{value}</span>
        </span>
      ))}
      {url.hash}
    </p>
  );
}

/**
 * What the draft makes: the long URL, copied with or without saving it, or a short link to it.
 * Saving needs the source, medium and campaign; `onInvalid` shows which are missing.
 */
export function UtmResult({
  siteId,
  siteDomain,
  list,
  draft,
  output,
  onOutput,
  canAdmin,
  onInvalid,
}: {
  readonly siteId: string;
  readonly siteDomain: string;
  readonly list: LinkList;
  readonly draft: UtmDraft;
  readonly output: UtmOutput;
  readonly onOutput: (output: UtmOutput) => void;
  readonly canAdmin: boolean;
  readonly onInvalid: () => void;
}) {
  const url = draftUrl(draft, siteDomain);
  const shown = canAdmin ? output : "long";
  return (
    <Card className="grid gap-3.5 p-5 lg:sticky lg:top-5">
      {canAdmin ? (
        <Segmented
          label={m("output")}
          value={output}
          onChange={onOutput}
          options={[
            { value: "long", label: m("long") },
            { value: "short", label: <span className="flex items-center gap-1.5"><Icon icon={Unlink04Icon} size={15} />{m("short")}</span> },
          ]}
          className="w-full [&>*]:flex-1"
        />
      ) : null}
      {!url ? (
        <p className="text-13 text-danger">{m("badDestination")}</p>
      ) : shown === "long" ? (
        <LongResult siteId={siteId} draft={draft} url={url} canAdmin={canAdmin} onInvalid={onInvalid} />
      ) : (
        <ShortResult siteId={siteId} draft={draft} url={url} list={list} onInvalid={onInvalid} />
      )}
    </Card>
  );
}

function LongResult({ siteId, draft, url, canAdmin, onInvalid }: { readonly siteId: string; readonly draft: UtmDraft; readonly url: URL; readonly canAdmin: boolean; readonly onInvalid: () => void }) {
  const save = useActionMutation("saveUtmLink");
  const text = url.toString();
  const [done, setDone] = useState<{ readonly button: "save" | "copy"; readonly message: string } | null>(null);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), 1600);
    return () => clearTimeout(timer);
  }, [done]);

  const copyAndSave = async () => {
    if (missingFields(draft).length > 0) return onInvalid();
    const copied = await copyText(text);
    const saved = await save.mutateAsync({ siteId, destination: draft.destination || "/", utm: draft.utm, tags: [...draft.tags] });
    const again = saved.savedAt !== saved.createdAt;
    setDone({ button: "save", message: !copied ? m("copyFailed") : again ? m("savedAgain") : m("saved") });
  };
  const copy = async () => {
    const copied = await copyText(text);
    setDone({ button: "copy", message: copied ? m("copied") : m("copyFailed") });
  };

  return (
    <>
      <UrlPreview url={url} />
      <div className="flex flex-wrap gap-2">
        {canAdmin ? (
          <Tooltip content={done?.message} open={done?.button === "save"}>
            <Button variant="primary" icon={Copy01Icon} loading={save.isPending} onClick={() => void copyAndSave().catch(() => {})}>
              {m("copyAndSave")}
            </Button>
          </Tooltip>
        ) : null}
        <Tooltip content={done?.message} open={done?.button === "copy"}>
          <Button variant="secondary" icon={canAdmin ? undefined : Copy01Icon} onClick={() => void copy()}>
            {m("copy")}
          </Button>
        </Tooltip>
        <Button variant="secondary" icon={QrCodeIcon} onClick={() => void downloadQr(text, `${draft.utm.campaign || "utm"}.png`)}>
          QR code
        </Button>
      </div>
      <FormError error={save.error} />
    </>
  );
}

function ShortResult({ siteId, draft, url, list, onInvalid }: { readonly siteId: string; readonly draft: UtmDraft; readonly url: URL; readonly list: LinkList; readonly onInvalid: () => void }) {
  const formId = useId();
  const [code, setCode] = useState(randomCode);
  const [name, setName] = useState("");
  const [attempted, setAttempted] = useState(false);
  const check = useCodeCheck(siteId, code);
  const create = useActionMutation("createLink");

  const preview = `${list.shortBase}/${code}`;
  const codeError = !check.valid ? m("codeInvalid") : check.available === false ? m("codeTaken") : null;
  const nameError = name.trim() ? null : m("nameMissing");

  const submit = async () => {
    setAttempted(true);
    if (missingFields(draft).length > 0) return onInvalid();
    if (codeError || nameError) return;
    const created = await create.mutateAsync({ siteId, name: name.trim(), destination: draft.destination || "/", tags: [...draft.tags], code, utm: draft.utm });
    const copied = created.shortUrl ? await copyText(created.shortUrl) : false;
    toast({ title: copied ? m("created") : m("createdNotCopied"), description: created.shortUrl ?? undefined });
    setCode(randomCode());
    setName("");
    setAttempted(false);
  };

  return (
    <>
      <div className="flex items-center gap-3.5">
        <LinkQr value={preview} className="size-[76px] shrink-0 rounded-lg p-1 shadow-[inset_0_0_0_1px_var(--color-line-3)]" />
        <Field
          label={m("shortUrl")}
          htmlFor={`${formId}-code`}
          aside={check.valid && check.available ? <span className="text-brand-ink">{m("available")}</span> : null}
          error={attempted || check.available === false ? codeError : null}
          className="min-w-0 flex-1"
        >
          <Input
            id={`${formId}-code`}
            prefix={shortPrefix(list.shortBase)}
            value={code}
            onChange={(event) => setCode(event.target.value.toLowerCase())}
            aria-invalid={Boolean((attempted || check.available === false) && codeError)}
            maxLength={64}
          />
        </Field>
      </div>
      <Field label={m("name")} htmlFor={`${formId}-name`} error={attempted ? nameError : null}>
        <Input id={`${formId}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder={m("namePlaceholder")} aria-invalid={Boolean(attempted && nameError)} maxLength={120} />
      </Field>
      <p className="flex min-w-0 items-center gap-1.5 text-12 text-mute-2">
        <Icon icon={ArrowUpRight03Icon} size={12} className="shrink-0 text-faint" />
        <span className="truncate" title={url.toString()}>
          {m("goesTo", { url: readableUrl(url.toString()) })}
        </span>
      </p>
      <div>
        <Button variant="primary" loading={create.isPending} onClick={() => void submit().catch(() => {})}>
          {m("create")}
        </Button>
      </div>
      <FormError error={create.error} />
    </>
  );
}
