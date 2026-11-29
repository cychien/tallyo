import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionMutation, useActionQuery, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { Archive02Icon, ChartHistogramIcon, Delete02Icon, PencilEdit02Icon, PlusIcon, QrCodeIcon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/mini";

import type { LinkSummary } from "../../../../actions/links.js";
import { Button } from "../../../components/ui/button.js";
import { Segmented } from "../../../components/ui/choice.js";
import { Notice } from "../../../components/ui/feedback.js";
import { MenuItem } from "../../../components/ui/overlay.js";
import { SearchInput } from "../../../components/ui/search-input.js";
import { toast } from "../../../components/ui/toast.js";
import { isFull } from "../../../features/billing/limits.js";
import { UpgradeDialog } from "../../../features/billing/upgrade-dialog.js";
import { DeleteLinkDialog } from "../../../features/links/delete-link.js";
import { LinkDialog } from "../../../features/links/link-dialog.js";
import { LinksCard, NoLinks, RowMenuTrigger } from "../../../features/links/links-card.js";
import { downloadQr } from "../../../features/links/qr.js";
import { withoutDimension } from "../../../features/sources/search.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { errorMessage } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    title: "短連結產生器",
    view: "檢視",
    live: "短連結",
    inSources: "在來源分析查看",
    downloadQr: "下載 QR code",
    edit: "編輯",
    restored: "已還原連結",
    restore: "還原",
    archived: "已封存",
    archivedHint: "已經分享出去的短網址仍會轉址。",
    undo: "復原",
    archive: "封存",
    delete: "刪除",
    create: "建立短連結",
    search: "搜尋短連結",
    noArchived: "沒有封存的短連結。",
    noMatch: "沒有符合搜尋的短連結。",
  },
  "zh-CN": {
    title: "短链接生成器",
    view: "查看",
    live: "短链接",
    inSources: "在来源分析中查看",
    downloadQr: "下载二维码",
    edit: "编辑",
    restored: "已恢复链接",
    restore: "恢复",
    archived: "已归档",
    archivedHint: "已经分享出去的短链接仍会正常跳转。",
    undo: "撤销",
    archive: "归档",
    delete: "删除",
    create: "创建短链接",
    search: "搜索短链接",
    noArchived: "没有已归档的短链接。",
    noMatch: "没有匹配的短链接。",
  },
  en: {
    title: "Short links",
    view: "View",
    live: "Short links",
    inSources: "View in Sources",
    downloadQr: "Download QR code",
    edit: "Edit",
    restored: "Link restored",
    restore: "Restore",
    archived: "Archived",
    archivedHint: "Short links already shared keep redirecting.",
    undo: "Undo",
    archive: "Archive",
    delete: "Delete",
    create: "Create short link",
    search: "Search short links",
    noArchived: "No archived short links.",
    noMatch: "No short links match the search.",
  },
});

const linksView = defineAgentView({
  name: "links",
  description: "The 短連結產生器 page. archived shows archived short links instead of live ones. Links come from listLinks (those with a code); how they perform is in 來源分析 by link or link_tag.",
  schema: z.object({ archived: z.boolean() }),
  writable: ["archived"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/links")({
  staticData: {
    description:
      "短連結產生器: the site's short links on tallyo.link, each made for an influencer, a medium or one of the site's own channels, listed with their tags, where they go and who made them. " +
      "建立短連結 makes one (destination on the site, name, tags, optional UTM, short code, QR code); a row's menu downloads its QR code, edits, archives or deletes it, or opens it in 來源分析.",
    views: [linksView],
  },
  loader: ({ context, params }) =>
    Promise.all([ensureActionQueryData(context, "listLinks", { siteId: params.siteId }), ensureActionQueryData(context, "getSite", { siteId: params.siteId })]).catch(
      routeActionErrors(),
    ),
  component: LinksPage,
});

type LinkTab = "live" | "archived";

function isShort(link: LinkSummary): boolean {
  return link.code !== null;
}

function matches(link: LinkSummary, text: string): boolean {
  const needle = text.trim().toLowerCase();
  return needle === "" || [link.name ?? "", link.shortUrl ?? "", link.url, ...link.tags].some((value) => value.toLowerCase().includes(needle));
}

function LinksPage() {
  const { siteId } = Route.useParams();
  const navigate = useNavigate();
  const canAdmin = useCanAdmin();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: live } = useActionSuspenseQuery("listLinks", { siteId });
  const [tab, setTab] = useState<LinkTab>("live");
  const archived = tab === "archived";
  const archivedList = useActionQuery("listLinks", { siteId, archived: true }, { enabled: archived, placeholderData: keepPreviousData });
  const list = archived ? (archivedList.data ?? { ...live, links: [] }) : live;
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<{ readonly open: boolean; readonly editing?: LinkSummary | undefined }>({ open: false });
  const billing = useActionQuery("getBilling", {});
  const outOfLinks = !dialog.editing && billing.data !== undefined && isFull(billing.data.limits.links);
  const archive = useActionMutation("archiveLink");
  const restore = useActionMutation("restoreLink");
  const [deleting, setDeleting] = useState<LinkSummary | null>(null);

  const shortLinks = list.links.filter(isShort);
  const rows = shortLinks.filter((link) => matches(link, text));
  useEffect(() => setPage(1), [text, archived]);

  const { ref } = useAgentView(linksView, {
    get: () => ({ archived }),
    set: (next) => setTab(next.archived ? "archived" : "live"),
  });

  const rowMenu = (link: LinkSummary) => (
    <RowMenuTrigger>
      {link.shortUrl ? (
        <MenuItem icon={QrCodeIcon} onSelect={() => void downloadQr(link.shortUrl!, `${link.code}.png`)}>
          {m("downloadQr")}
        </MenuItem>
      ) : null}
      <MenuItem
        icon={ChartHistogramIcon}
        onSelect={() =>
          void navigate({
            to: "/sites/$siteId/sources",
            params: { siteId },
            search: (previous) => ({ ...previous, filters: withoutDimension(previous.filters ?? [], "link"), mode: "group", by: "link", pick: [link.id] }),
          })
        }
      >
        {m("inSources")}
      </MenuItem>
      {canAdmin ? (
        <MenuItem icon={PencilEdit02Icon} onSelect={() => setDialog({ open: true, editing: link })}>
          {m("edit")}
        </MenuItem>
      ) : null}
      {canAdmin ? (
        link.archivedAt ? (
          <MenuItem icon={Archive02Icon} onSelect={() => void restore.mutateAsync({ siteId, linkId: link.id }).then(() => toast({ title: m("restored") }), () => {})}>
            {m("restore")}
          </MenuItem>
        ) : (
          <MenuItem
            icon={Archive02Icon}
            onSelect={() =>
              void archive.mutateAsync({ siteId, linkId: link.id }).then(
                () => toast({ title: m("archived"), description: m("archivedHint"), action: { label: m("undo"), onClick: () => void restore.mutateAsync({ siteId, linkId: link.id }) } }),
                () => {},
              )
            }
          >
            {m("archive")}
          </MenuItem>
        )
      ) : null}
      {canAdmin ? (
        <MenuItem icon={Delete02Icon} tone="danger" onSelect={() => setDeleting(link)}>
          {m("delete")}
        </MenuItem>
      ) : null}
    </RowMenuTrigger>
  );

  const create = canAdmin ? (
    <Button variant="primary" icon={PlusIcon} onClick={() => setDialog({ open: true })}>
      {m("create")}
    </Button>
  ) : null;
  const error = archive.error ?? restore.error ?? archivedList.error;

  return (
    <Page>
      <PageHeader title={m("title")} />
      <div ref={ref}>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Segmented
            label={m("view")}
            value={tab}
            onChange={setTab}
            options={[
              { value: "live", label: m("live") },
              { value: "archived", label: m("archived") },
            ]}
          />
          <div className="grow" />
          {shortLinks.length > 0 ? <SearchInput value={text} onChange={setText} placeholder={m("search")} className="w-[220px]" /> : null}
          {create}
        </div>
        {error ? (
          <Notice tone="error" className="mb-4">
            {errorMessage(error)}
          </Notice>
        ) : null}
        <LinksCard
          links={rows}
          page={page}
          onPage={setPage}
          rowMenu={rowMenu}
          empty={
            shortLinks.length === 0 ? (
              archived ? (
                <p className="px-[18px] py-10 text-center text-13 text-mute">{m("noArchived")}</p>
              ) : (
                <NoLinks action={create} />
              )
            ) : (
              <p className="px-[18px] py-10 text-center text-13 text-mute">{m("noMatch")}</p>
            )
          }
        />
      </div>
      {outOfLinks ? (
        <UpgradeDialog full="links" open={dialog.open} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} />
      ) : (
        <LinkDialog siteId={siteId} siteDomain={site.domain} list={live} open={dialog.open} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} editing={dialog.editing} />
      )}
      <DeleteLinkDialog siteId={siteId} link={deleting} onClose={() => setDeleting(null)} />
    </Page>
  );
}
