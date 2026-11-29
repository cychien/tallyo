import { MoreHorizontalIcon, Unlink04Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import type { LinkSummary } from "../../../actions/links.js";
import { Icon } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { EmptyState } from "../../components/ui/feedback.js";
import { Menu } from "../../components/ui/overlay.js";
import { pageOf, Pagination } from "../../components/ui/pagination.js";
import { Table, Td, Th, Tr } from "../../components/ui/table.js";
import { messages } from "../../i18n/index.js";
import { formatNumber, formatRelative } from "../../lib/format.js";
import { CopyBadge, readableUrl } from "./copy.js";
import { TagRow } from "./tag-row.js";

const m = messages({
  "zh-TW": {
    link: "短連結",
    destination: "轉到",
    tags: "標籤",
    created: "建立於",
    actions: "動作",
    blocked: "已停用",
    more: "更多",
    summary: "第 {first}–{last} 條，共 {n} 條",
    emptyTitle: "還沒有短連結",
    emptyBody: "給網紅、媒體或你自己的 LINE、電子報各一條短連結，用標籤記下是給誰、哪個活動，之後到來源分析比較成效。",
  },
  "zh-CN": {
    link: "短链接",
    destination: "跳转到",
    tags: "标签",
    created: "创建于",
    actions: "操作",
    blocked: "已禁用",
    more: "更多",
    summary: "第 {first}–{last} 条，共 {n} 条",
    emptyTitle: "还没有短链接",
    emptyBody: "给达人、媒体，或你自己的公众号、邮件订阅各建一条短链接，用标签记下是给谁的、用于哪个活动，之后到来源分析中对比效果。",
  },
  en: {
    link: "Short link",
    destination: "Goes to",
    tags: "Tags",
    created: "Created",
    actions: "Actions",
    blocked: "Disabled",
    more: "More",
    summary: "{first}–{last} of {n}",
    emptyTitle: "No short links yet",
    emptyBody: "Give each influencer, publication, or your own Instagram bio and newsletter a short link, tag who it's for and the campaign, then compare them in Sources.",
  },
});

/** The site's short links: each one's name, short URL and tags, where it goes, and who made it when. */
export function LinksCard({
  links,
  page,
  onPage,
  rowMenu,
  empty,
}: {
  readonly links: readonly LinkSummary[];
  readonly page: number;
  readonly onPage: (page: number) => void;
  readonly rowMenu: (link: LinkSummary) => ReactNode;
  readonly empty: ReactNode;
}) {
  const shown = pageOf(links, page);
  return (
    <Card>
      {links.length === 0 ? (
        empty
      ) : (
        <>
          <Table className="table-fixed [&_td]:h-[58px] [&_td]:py-2">
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[28%]" />
              <col />
              <col className="w-[132px]" />
              <col className="w-[64px]" />
            </colgroup>
            <thead>
              <tr>
                <Th align="left">{m("link")}</Th>
                <Th align="left">{m("destination")}</Th>
                <Th align="left">{m("tags")}</Th>
                <Th align="left">{m("created")}</Th>
                <Th aria-label={m("actions")} />
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((link) => (
                <Tr key={link.id}>
                  <Td align="left">
                    <LinkName link={link} />
                  </Td>
                  <Td align="left">
                    <span className="block truncate text-13 text-mute" title={link.url}>
                      {readableUrl(link.url)}
                    </span>
                  </Td>
                  <Td align="left">{link.tags.length > 0 ? <TagRow tags={link.tags} /> : <span className="text-faint">–</span>}</Td>
                  <Td align="left" className="text-12.5 text-mute-2">
                    <span className="grid content-center leading-[18px]">
                      <span className="truncate text-ink-2">{link.savedBy ?? "–"}</span>
                      <span title={new Date(link.createdAt).toLocaleString()}>{formatRelative(link.createdAt)}</span>
                    </span>
                  </Td>
                  <Td>{rowMenu(link)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={shown.current} pages={shown.pages} onPage={onPage} summary={m("summary", { first: shown.first, last: shown.last, n: formatNumber(links.length) })} />
        </>
      )}
    </Card>
  );
}

function LinkName({ link }: { readonly link: LinkSummary }) {
  return (
    <span className="grid min-w-0 gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <b className="truncate text-13.5 leading-5 font-medium text-ink">{link.name}</b>
        {link.blocked ? <span className="shrink-0 rounded-[5px] bg-danger-soft px-1.5 py-px text-11 text-danger">{m("blocked")}</span> : null}
      </span>
      {link.shortUrl ? <CopyBadge url={link.shortUrl} shown={readableUrl(link.shortUrl)} className="justify-self-start text-12" /> : null}
    </span>
  );
}

export function RowMenuTrigger({ children }: { readonly children: ReactNode }) {
  return (
    <Menu
      label={m("more")}
      align="end"
      width={200}
      triggerClassName="grid size-7 place-items-center rounded-md text-faint outline-none hover:bg-well hover:text-ink focus-visible:shadow-focus data-[popup-open]:bg-well data-[popup-open]:text-ink"
      trigger={<Icon icon={MoreHorizontalIcon} size={16} />}
    >
      {children}
    </Menu>
  );
}

export function NoLinks({ action }: { readonly action: ReactNode }) {
  return (
    <EmptyState icon={Unlink04Icon} title={m("emptyTitle")} action={action}>
      {m("emptyBody")}
    </EmptyState>
  );
}
