import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { CheckIcon, Copy01Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import type { EmbedSettings } from "../../../actions/embeds.js";
import type { WidgetPayload, WidgetSpec } from "../../../embeds/types.js";
import { Button } from "../../components/ui/button.js";
import { Segmented } from "../../components/ui/choice.js";
import { CODE, Notice } from "../../components/ui/feedback.js";
import { Dialog } from "../../components/ui/overlay.js";
import { toast } from "../../components/ui/toast.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { errorMessage } from "../../lib/format.js";
import { PREVIEW, previewOff } from "../../lib/preview.js";
import { widgetName } from "./labels.js";
import { WidgetOptions } from "./options.js";
import { PreviewLoading } from "./preview-loading.js";
import { WidgetPreview } from "./widget-preview.js";

const m = messages({
  "zh-TW": {
    title: "嵌入{name}",
    light: "淺色網站",
    dark: "深色網站",
    preview: "預覽",
    copy: "複製程式碼",
    copied: "已複製程式碼",
    copiedHint: "貼到網站上想放的位置就會出現。",
    once: "下面這行整個網站只要放一次；放過了就只要貼上面的 div",
    adminOnly: "只有管理員可以嵌入元件，因為它會公開網站的數字。",
  },
  "zh-CN": {
    title: "嵌入{name}",
    light: "浅色网站",
    dark: "深色网站",
    preview: "预览",
    copy: "复制代码",
    copied: "已复制代码",
    copiedHint: "粘贴到网站上想展示的位置即可。",
    once: "下面这行代码整个网站只需放一次；放过之后只需粘贴上面的 div",
    adminOnly: "只有管理员可以嵌入组件，因为组件会公开网站的数据。",
  },
  en: {
    title: "Embed {name}",
    light: "Light site",
    dark: "Dark site",
    preview: "Preview",
    copy: "Copy code",
    copied: "Code copied",
    copiedHint: "Paste it where the widget should appear on your site.",
    once: "The line below goes on each site once; with it there, paste only the div above",
    adminOnly: "Only admins can embed widgets, since they publish the site's numbers.",
  },
});

/**
 * The widget as the dialog previews it: an online widget even while nobody is there, so the owner
 * sees what they place, and a feed standing still on its latest three items.
 */
function stillPreview(payload: WidgetPayload): WidgetPayload {
  if (payload.kind === "online") return { ...payload, options: { ...payload.options, hideWhenEmpty: false } };
  if (payload.kind === "feed") return { ...payload, data: { items: payload.data.items.slice(0, 3) } };
  return payload;
}

/** The snippet for an embed: its div, then the script, which a site includes once. */
export function embedSnippet(id: string, scriptUrl: string): string {
  return `<div data-tallyo="${id}"></div>\n<!-- ${m("once")} -->\n<script async src="${scriptUrl}"></script>`;
}

export function EmbedDialog({
  siteId,
  settings,
  initial,
  canAdmin,
  onClose,
}: {
  readonly siteId: string;
  readonly settings: EmbedSettings;
  readonly initial: WidgetSpec;
  readonly canAdmin: boolean;
  readonly onClose: () => void;
}) {
  const [spec, setSpec] = useState<WidgetSpec>(initial);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [created, setCreated] = useState<{ readonly key: string; readonly id: string } | null>(null);
  const key = JSON.stringify(spec);
  const id = created?.key === key ? created.id : null;
  const data = useActionQuery("getWidgetData", { siteId, spec } as never, { placeholderData: keepPreviousData });
  const create = useActionMutation("createEmbed");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      const embed = id ?? (await create.mutateAsync({ siteId, spec } as never)).id;
      setCreated({ key, id: embed });
      await navigator.clipboard.writeText(embedSnippet(embed, settings.scriptUrl));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
      toast({ title: m("copied"), description: m("copiedHint") });
    } catch (error) {
      toast({ title: errorMessage(error) });
    }
  };

  // The snippet shows the real id: an admin's embed is made as the options settle (copying one again reuses it).
  useEffect(() => {
    if (!canAdmin || id) return;
    const timer = window.setTimeout(() => {
      create.mutate({ siteId, spec } as never, { onSuccess: (embed) => setCreated({ key, id: (embed as { id: string }).id }) });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [key, canAdmin, id]);
  const shownId = id ?? "emb_";
  const payload = data.data as WidgetPayload | undefined;
  const preview = payload ? stillPreview(payload) : undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())} title={m("title", { name: widgetName(spec.kind) })} width={600}>
      <div className="-mx-5 -mt-3">
        <div className={cx("relative grid h-[320px] place-items-center overflow-hidden px-5 pt-10", theme === "dark" ? "bg-[repeating-linear-gradient(135deg,#17181b_0_10px,#131416_10px_20px)]" : "bg-[repeating-linear-gradient(135deg,#f6f4ef_0_10px,#f3f1eb_10px_20px)]")}>
          <div className="absolute top-3 left-3.5">
            <Segmented size="sm" label={m("preview")} value={theme} onChange={setTheme} options={[{ value: "light", label: m("light") }, { value: "dark", label: m("dark") }]} />
          </div>
          {preview ? <WidgetPreview payload={preview} theme={theme} /> : <PreviewLoading dark={theme === "dark"} />}
        </div>
      </div>
      <div className="pt-1.5">
        <WidgetOptions spec={spec} onChange={setSpec} variant="embed" />
      </div>
      <div className="-mx-5 mt-2 border-t border-line-2 px-5 pt-4 pb-2">
        {PREVIEW ? <Notice className="mb-3">{previewOff("embed")}</Notice> : null}
        {canAdmin ? null : <Notice className="mb-3">{m("adminOnly")}</Notice>}
        <pre className="overflow-x-auto rounded-lg bg-sunk px-3.5 py-3 font-mono text-12 leading-[20px] whitespace-pre-wrap text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line-3)]">
          <span className={CODE.punct}>&lt;</span>
          <span className={CODE.tag}>div</span> <span className={CODE.attr}>data-tallyo</span>
          <span className={CODE.punct}>=</span>&quot;<span className={cx(id ? "" : "text-faint")}>{shownId}</span>&quot;<span className={CODE.punct}>&gt;&lt;/</span>
          <span className={CODE.tag}>div</span>
          <span className={CODE.punct}>&gt;</span>
          {"\n"}
          <span className={CODE.comment}>&lt;!-- {m("once")} --&gt;</span>
          {"\n"}
          <span className={CODE.punct}>&lt;</span>
          <span className={CODE.tag}>script</span> <span className={CODE.attr}>async src</span>
          <span className={CODE.punct}>=</span>&quot;{settings.scriptUrl}&quot;<span className={CODE.punct}>&gt;&lt;/</span>
          <span className={CODE.tag}>script</span>
          <span className={CODE.punct}>&gt;</span>
        </pre>
        <Button variant="primary" size="md" className="mt-3 w-full" icon={copied ? CheckIcon : Copy01Icon} loading={create.isPending} disabled={!canAdmin} onClick={() => void copy()}>
          {copied ? m("copied") : m("copy")}
        </Button>
      </div>
    </Dialog>
  );
}
