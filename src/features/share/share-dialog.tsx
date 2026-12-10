import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { CheckIcon, Download04Icon, Facebook01Icon, InstagramIcon, LineIcon, Link01Icon, NewTwitterIcon, ThreadsIcon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import type { EmbedSettings } from "../../../actions/embeds.js";
import type { WidgetLocale } from "../../../embeds/render.js";
import { shareCardSvg } from "../../../embeds/share-card.js";
import type { WidgetPayload, WidgetSpec } from "../../../embeds/types.js";
import { Icon, type IconData } from "../../components/icon.js";
import { Notice } from "../../components/ui/feedback.js";
import { Dialog } from "../../components/ui/overlay.js";
import { toast } from "../../components/ui/toast.js";
import { locale, messages } from "../../i18n/index.js";
import { PREVIEW, previewOff } from "../../lib/preview.js";
import { errorMessage } from "../../lib/format.js";
import { dataUrlToFile, download, imageDataUrl, markDataUrl, svgToPng } from "./image.js";
import { widgetName } from "./labels.js";
import { WidgetOptions } from "./options.js";
import { PreviewLoading } from "./preview-loading.js";

const m = messages({
  "zh-TW": {
    title: "分享{name}",
    download: "下載",
    copyLink: "複製連結",
    copied: "已複製",
    text: "{site} 的即時數據",
    downloaded: "已下載圖片",
    instagramHint: "打開 Instagram 選這張圖發佈就行。",
    adminOnly: "只有管理員可以分享，因為它會公開網站的數字。",
  },
  "zh-CN": {
    title: "分享{name}",
    download: "下载",
    copyLink: "复制链接",
    copied: "已复制",
    text: "{site} 的实时数据",
    downloaded: "已下载图片",
    instagramHint: "打开 Instagram，选择这张图片发布即可。",
    adminOnly: "只有管理员可以分享，因为分享会公开网站的数据。",
  },
  en: {
    title: "Share {name}",
    download: "Download",
    copyLink: "Copy link",
    copied: "Copied",
    text: "{site}, live",
    downloaded: "Image downloaded",
    instagramHint: "Open Instagram and post this image.",
    adminOnly: "Only admins can share, since it publishes the site's numbers.",
  },
});

type Network = "threads" | "instagram" | "line" | "facebook" | "x";

const NETWORKS: readonly { readonly id: Network; readonly label: string; readonly icon: IconData; readonly style: string }[] = [
  { id: "threads", label: "Threads", icon: ThreadsIcon, style: "bg-black" },
  { id: "instagram", label: "Instagram", icon: InstagramIcon, style: "bg-[radial-gradient(circle_at_30%_110%,#fdcb52_0,#f2563a_40%,#c13584_65%,#5b51d8_100%)]" },
  { id: "line", label: "LINE", icon: LineIcon, style: "bg-[#06c755]" },
  { id: "facebook", label: "Facebook", icon: Facebook01Icon, style: "bg-[#1877f2]" },
  { id: "x", label: "X", icon: NewTwitterIcon, style: "bg-[#111]" },
];

function intent(network: Exclude<Network, "instagram">, url: string, text: string): string {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  switch (network) {
    case "threads":
      return `https://www.threads.net/intent/post?text=${t}%20${u}`;
    case "line":
      return `https://social-plugins.line.me/lineit/share?url=${u}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case "x":
      return `https://x.com/intent/post?text=${t}&url=${u}`;
  }
}

export function ShareDialog({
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
  const key = JSON.stringify(spec);
  const [shares, setShares] = useState<Readonly<Record<string, string>>>({});
  const [mark, setMark] = useState<string | undefined>(undefined);
  const [avatar, setAvatar] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const data = useActionQuery("getWidgetData", { siteId, spec } as never, { placeholderData: keepPreviousData });
  const create = useActionMutation("createShareLink");
  useEffect(() => void markDataUrl().then(setMark), []);
  useEffect(() => {
    let current = true;
    setAvatar(undefined);
    if (settings.avatar) void imageDataUrl(settings.avatar).then((image) => current && setAvatar(image));
    return () => {
      current = false;
    };
  }, [settings.avatar]);

  const payload = data.data as WidgetPayload | undefined;
  const svg = useMemo(() => (payload ? shareCardSvg(payload, { locale: locale as WidgetLocale, now: new Date(), markDataUrl: mark, siteImageDataUrl: avatar }) : null), [payload, mark, avatar]);
  const preview = useMemo(() => (svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null), [svg]);
  const shareId = shares[key];
  const link = shareId ? `${settings.shareOrigin}/s/${shareId}` : null;
  const fileName = `${settings.site.domain}-${spec.kind}.png`;
  const text = m("text", { site: settings.site.name });

  const png = async () => {
    if (!svg) throw new Error("Not ready");
    return svgToPng(svg);
  };

  const ensureLink = async (): Promise<string> => {
    if (link) return link;
    const image = await png();
    const { id } = await create.mutateAsync({ siteId, spec, image } as never);
    setShares((current) => ({ ...current, [key]: id }));
    return `${settings.shareOrigin}/s/${id}`;
  };

  const share = async (network: Network) => {
    try {
      if (network === "instagram") {
        const image = await png();
        const file = dataUrlToFile(image, fileName);
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], text });
          return;
        }
        download(image, fileName);
        toast({ title: m("downloaded"), description: m("instagramHint") });
        return;
      }
      // Opened now, while the click still counts, then pointed at the share page once the link exists.
      const opened = window.open("", "_blank");
      const url = await ensureLink();
      if (opened) opened.location.href = intent(network, url, text);
      else window.location.href = intent(network, url, text);
    } catch (error) {
      if ((error as { name?: string }).name !== "AbortError") toast({ title: errorMessage(error) });
    }
  };

  const copyLink = async () => {
    try {
      const url = await ensureLink();
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
      toast({ title: m("copied"), description: url });
    } catch (error) {
      toast({ title: errorMessage(error) });
    }
  };

  const ready = svg !== null;
  const tile = "grid justify-items-center gap-1 rounded-lg py-1 text-11 text-mute outline-none transition-colors hover:text-ink focus-visible:shadow-focus disabled:opacity-45";
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())} title={m("title", { name: widgetName(spec.kind) })} width={440}>
      <div className="-mx-5 -mt-3 grid h-[296px] place-items-center bg-well-2">
        {preview ? <img src={preview} alt="" width={256} height={256} className="size-64 rounded-xl shadow-[0_0_0_1px_rgb(28_27_25/0.07),0_14px_30px_-18px_rgb(28_27_25/0.35)]" /> : <PreviewLoading />}
      </div>
      <div className="pt-1.5">
        <WidgetOptions spec={spec} onChange={setSpec} variant="share" />
      </div>
      {PREVIEW ? <Notice className="mt-2">{previewOff("share")}</Notice> : null}
      {canAdmin ? null : <Notice className="mt-2">{m("adminOnly")}</Notice>}
      <div className="mt-1 grid grid-cols-7 gap-0.5 border-t border-line-2 pt-3 pb-2">
        {NETWORKS.map((network) => (
          <button key={network.id} type="button" disabled={!ready || !canAdmin} onClick={() => void share(network.id)} className={tile}>
            <span className={`grid size-9 place-items-center rounded-full text-white ${network.style}`}>
              <Icon icon={network.icon} size={17} />
            </span>
            {network.label}
          </button>
        ))}
        <button type="button" disabled={!ready || !canAdmin} onClick={() => void copyLink()} className={tile}>
          <span className="grid size-9 place-items-center rounded-full bg-well text-ink-2">
            <Icon icon={copied ? CheckIcon : Link01Icon} size={17} />
          </span>
          {copied ? m("copied") : m("copyLink")}
        </button>
        <button type="button" disabled={!ready} onClick={() => void png().then((image) => download(image, fileName), (error: unknown) => toast({ title: errorMessage(error) }))} className={tile}>
          <span className="grid size-9 place-items-center rounded-full bg-well text-ink-2">
            <Icon icon={Download04Icon} size={17} />
          </span>
          {m("download")}
        </button>
      </div>
    </Dialog>
  );
}
