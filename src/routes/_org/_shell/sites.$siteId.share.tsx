import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import type { WidgetKind } from "../../../../embeds/types.js";
import { AccentPicker } from "../../../features/share/accent.js";
import { EmbedDialog } from "../../../features/share/embed-dialog.js";
import { defaultSpec, Gallery } from "../../../features/share/gallery.js";
import { ShareDialog } from "../../../features/share/share-dialog.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({ "zh-TW": { title: "分享與嵌入" }, "zh-CN": { title: "分享与嵌入" }, en: { title: "Share & embed" } });

export const Route = createFileRoute("/_org/_shell/sites/$siteId/share")({
  staticData: {
    description:
      "分享與嵌入: the site's widgets (即時在線 online, 即時心電圖 pulse, 光點地圖 map, 公開儀表板 dashboard, 即時動態 feed, 近期摘要 summary, 流量草皮 heatmap) shown with sample numbers. " +
      "Each card's code icon opens its embed dialog (options, a live preview on light and dark sites, and the snippet createEmbed makes) and its share icon the share dialog " +
      "(a 1:1 card of the real data to download or post, with a link createShareLink makes). The header's color is the site's accent (setEmbedAccent).",
  },
  loader: ({ context, params }) => ensureActionQueryData(context, "getEmbedSettings", { siteId: params.siteId }).catch(routeActionErrors()),
  component: SharePage,
});

function SharePage() {
  const { siteId } = Route.useParams();
  const canAdmin = useCanAdmin();
  const { data: settings } = useActionSuspenseQuery("getEmbedSettings", { siteId });
  const [preview, setPreview] = useState<string | null>(null);
  const [open, setOpen] = useState<{ readonly mode: "embed" | "share"; readonly kind: WidgetKind } | null>(null);
  const accent = preview ?? settings.accent;
  const shown = { ...settings, accent };
  return (
    <Page>
      <PageHeader title={m("title")} actions={<AccentPicker siteId={siteId} accent={settings.accent} onPreview={setPreview} canAdmin={canAdmin} />} />
      <Gallery site={settings.site} accent={accent} mark={settings.mark} onEmbed={(kind) => setOpen({ mode: "embed", kind })} onShare={(kind) => setOpen({ mode: "share", kind })} />
      {open?.mode === "embed" ? <EmbedDialog key={open.kind} siteId={siteId} settings={shown} initial={defaultSpec(open.kind)} canAdmin={canAdmin} onClose={() => setOpen(null)} /> : null}
      {open?.mode === "share" ? <ShareDialog key={open.kind} siteId={siteId} settings={shown} initial={defaultSpec(open.kind)} canAdmin={canAdmin} onClose={() => setOpen(null)} /> : null}
    </Page>
  );
}
