import { Autocomplete } from "@base-ui/react/autocomplete";
import { Cancel01Icon, ChartHistogramIcon, Delete02Icon, Megaphone01Icon, QrCodeIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import type { LinkList, LinkSummary } from "../../../actions/links.js";
import { UTM_FIELDS } from "../../../links/utm.js";
import { Icon } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { EmptyState } from "../../components/ui/feedback.js";
import { MenuItem } from "../../components/ui/overlay.js";
import { pageOf, Pagination } from "../../components/ui/pagination.js";
import { Table, Td, Th, Tr } from "../../components/ui/table.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatNumber, formatRelative } from "../../lib/format.js";
import { CopyBadge, readableUrl } from "../links/copy.js";
import { DeleteLinkDialog } from "../links/delete-link.js";
import { RowMenuTrigger } from "../links/links-card.js";
import { downloadQr } from "../links/qr.js";
import { utmComparison, withoutDimension } from "../sources/search.js";
import { TagRow } from "../links/tag-row.js";
import { matchesSearch, parseSearch, type SearchKey, type SearchSuggestion, suggestionsFor } from "./search.js";

const m = messages({
  "zh-TW": {
    title: "儲存的網址",
    search: "搜尋，或輸入 campaign: 篩選",
    clear: "清除搜尋",
    destination: "目的網址",
    utm: "UTM",
    tags: "標籤",
    links: "連結",
    created: "建立於",
    actions: "動作",
    downloadQr: "下載 QR code",
    inSources: "在來源分析查看",
    delete: "刪除",
    source: "來源",
    medium: "媒介",
    campaign: "活動",
    content: "內容",
    term: "關鍵字",
    tag: "標籤",
    filters: "篩選",
    emptyTitle: "還沒有儲存的網址",
    emptyBody: "按「複製並儲存」或建立短連結，網址就會留在這裡，用過的 UTM 值下次輸入時也會出現在選項裡。",
    noMatch: "沒有符合搜尋的網址。",
    count: "{n} 條",
    summary: "第 {first}–{last} 條，共 {n} 條",
  },
  "zh-CN": {
    title: "已保存的网址",
    search: "搜索，或输入 campaign: 筛选",
    clear: "清除搜索",
    destination: "目标网址",
    utm: "UTM",
    tags: "标签",
    links: "链接",
    created: "创建于",
    actions: "操作",
    downloadQr: "下载 QR code",
    inSources: "在来源分析中查看",
    delete: "删除",
    source: "来源",
    medium: "媒介",
    campaign: "活动",
    content: "内容",
    term: "关键词",
    tag: "标签",
    filters: "筛选",
    emptyTitle: "还没有保存的网址",
    emptyBody: "点击“复制并保存”或创建短链接后，网址会保存在这里，用过的 UTM 值下次输入时也会出现在选项中。",
    noMatch: "没有符合搜索条件的网址。",
    count: "{n} 条",
    summary: "第 {first}–{last} 条，共 {n} 条",
  },
  en: {
    title: "Saved URLs",
    search: "Search, or type campaign: to filter",
    clear: "Clear search",
    destination: "Destination",
    utm: "UTM",
    tags: "Tags",
    links: "Links",
    created: "Created",
    actions: "Actions",
    downloadQr: "Download QR code",
    inSources: "View in Sources",
    delete: "Delete",
    source: "Source",
    medium: "Medium",
    campaign: "Campaign",
    content: "Content",
    term: "Term",
    tag: "Tag",
    filters: "Filters",
    emptyTitle: "No saved URLs yet",
    emptyBody: "Copy and save a URL or create a short link and it stays here; the UTM values you used are offered again next time.",
    noMatch: "No URLs match the search.",
    count: "{n} saved",
    summary: "{first}–{last} of {n}",
  },
});

function hasUtm(link: LinkSummary): boolean {
  return UTM_FIELDS.some((field) => (link.utm[field] ?? "") !== "");
}

/** The site's links that carry UTM, last saved first, narrowed by a search that reads `key:value`. */
export function SavedLinks({ siteId, list, canAdmin }: { readonly siteId: string; readonly list: LinkList; readonly canAdmin: boolean }) {
  const navigate = useNavigate();
  const inSources = (link: LinkSummary) => {
    const comparison = utmComparison(link.utm);
    if (!comparison) return;
    void navigate({
      to: "/sites/$siteId/sources",
      params: { siteId },
      search: (previous) => ({ ...previous, filters: withoutDimension(previous.filters ?? [], comparison.by), ...comparison }),
    });
  };
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<LinkSummary | null>(null);
  const saved = list.links.filter(hasUtm);
  const tokens = parseSearch(query);
  const idle = tokens.length === 0;
  const rows = saved.filter((link) => matchesSearch(link, tokens));
  const shown = pageOf(rows, page);
  useEffect(() => setPage(1), [query]);

  return (
    <Card className="mt-5">
      <header className="flex min-h-[52px] flex-wrap items-center gap-x-2.5 gap-y-1 px-[18px] py-2">
        <h2 className="text-14 font-semibold text-ink">{m("title")}</h2>
        {saved.length > 0 ? <span className="text-12.5 text-mute-2">{m("count", { n: formatNumber(saved.length) })}</span> : null}
        {saved.length > 0 ? <SavedSearch value={query} onChange={setQuery} list={list} className="ml-auto w-[340px] max-w-full" /> : null}
      </header>
      {saved.length === 0 ? (
        <div className="border-t border-line-2">
          <EmptyState icon={Megaphone01Icon} title={m("emptyTitle")}>
            {m("emptyBody")}
          </EmptyState>
        </div>
      ) : idle ? null : rows.length === 0 ? (
        <p className="border-t border-line-2 px-[18px] py-10 text-center text-13 text-mute">{m("noMatch")}</p>
      ) : (
        <>
          <Table className="table-fixed [&_td]:h-auto [&_td]:py-2.5">
            <colgroup>
              <col className="w-[22%]" />
              <col />
              <col className="w-[13%]" />
              <col className="w-[27%]" />
              <col className="w-[116px]" />
              <col className="w-[64px]" />
            </colgroup>
            <thead>
              <tr>
                <Th align="left">{m("destination")}</Th>
                <Th align="left">{m("utm")}</Th>
                <Th align="left">{m("tags")}</Th>
                <Th align="left">{m("links")}</Th>
                <Th align="left">{m("created")}</Th>
                <Th aria-label={m("actions")} />
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((link) => (
                <Tr key={link.id}>
                  <Td align="left">
                    <span className="block truncate text-13 text-ink-2" title={link.destination}>
                      {readableUrl(link.destination)}
                    </span>
                  </Td>
                  <Td align="left" className="whitespace-normal">
                    <UtmChips utm={link.utm} />
                  </Td>
                  <Td align="left">{link.tags.length > 0 ? <TagRow tags={link.tags} /> : <span className="text-faint">–</span>}</Td>
                  <Td align="left">
                    <span className="grid justify-items-start gap-1">
                      <CopyBadge url={link.url} shown={readableUrl(link.url)} />
                      {link.shortUrl ? <CopyBadge url={link.shortUrl} shown={readableUrl(link.shortUrl)} /> : null}
                    </span>
                  </Td>
                  <Td align="left" className="text-12.5 text-mute-2">
                    <span className="grid content-center leading-[18px]">
                      <span className="truncate text-ink-2">{link.savedBy ?? "–"}</span>
                      <span title={new Date(link.createdAt).toLocaleString()}>{formatRelative(link.createdAt)}</span>
                    </span>
                  </Td>
                  <Td>
                    <RowMenuTrigger>
                      <MenuItem icon={QrCodeIcon} onSelect={() => void downloadQr(link.url, `${link.utm.campaign ?? "utm"}.png`)}>
                        {m("downloadQr")}
                      </MenuItem>
                      <MenuItem icon={ChartHistogramIcon} onSelect={() => inSources(link)}>
                        {m("inSources")}
                      </MenuItem>
                      {canAdmin ? (
                        <MenuItem icon={Delete02Icon} tone="danger" onSelect={() => setDeleting(link)}>
                          {m("delete")}
                        </MenuItem>
                      ) : null}
                    </RowMenuTrigger>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={shown.current} pages={shown.pages} onPage={setPage} summary={m("summary", { first: shown.first, last: shown.last, n: formatNumber(rows.length) })} />
        </>
      )}
      <DeleteLinkDialog siteId={siteId} link={deleting} onClose={() => setDeleting(null)} />
    </Card>
  );
}

function UtmChips({ utm }: { readonly utm: LinkSummary["utm"] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {UTM_FIELDS.flatMap((field) =>
        utm[field] ? [
          <span key={field} className="flex h-[22px] max-w-full items-center gap-1 rounded-md bg-well px-1.5 text-12 text-ink-2">
            <span className="shrink-0 text-faint">{m(field)}</span>
            <span className="truncate">{utm[field]}</span>
          </span>,
        ] : [],
      )}
    </span>
  );
}

const KEY_LABEL: Record<SearchKey, string> = { source: m("source"), medium: m("medium"), campaign: m("campaign"), content: m("content"), term: m("term"), tag: m("tag") };

/**
 * A search box that reads like Slack's: type `campaign:` and the campaigns in use are offered,
 * pick one and the next filter can follow. Free text matches anywhere in a link.
 */
function SavedSearch({ value, onChange, list, className }: { readonly value: string; readonly onChange: (value: string) => void; readonly list: LinkList; readonly className?: string | undefined }) {
  const [open, setOpen] = useState(false);
  const values: { readonly [K in SearchKey]: readonly string[] } = { ...list.utmValues, tag: list.tags };
  const suggestions = suggestionsFor(value, values);
  const keyed = suggestions.length > 0 && suggestions[0]!.kind === "value" ? suggestions[0]!.key : null;
  const pick = (next: string) => {
    onChange(next);
    if (next.endsWith(":")) setOpen(true);
  };

  return (
    <Autocomplete.Root
      items={suggestions as SearchSuggestion[]}
      value={value}
      onValueChange={(next) => pick(next)}
      itemToStringValue={(item: SearchSuggestion) => item.query}
      filter={null}
      open={open && suggestions.length > 0}
      onOpenChange={(next) => setOpen(next)}
      openOnInputClick
    >
      <Autocomplete.InputGroup
        className={cx(
          "flex h-8 min-w-0 items-center gap-[7px] rounded-md bg-white pr-1 pl-2.5 text-13 text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] transition-shadow focus-within:shadow-focus",
          className,
        )}
      >
        <Icon icon={Search01Icon} size={15} className="shrink-0 text-mute-2" />
        <Autocomplete.Input placeholder={m("search")} aria-label={m("search")} autoComplete="off" spellCheck={false} className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-mute-2" />
        {value ? (
          <button type="button" aria-label={m("clear")} onClick={() => onChange("")} className="grid size-6 shrink-0 place-items-center rounded-sm text-faint hover:bg-well hover:text-ink">
            <Icon icon={Cancel01Icon} size={13} />
          </button>
        ) : null}
      </Autocomplete.InputGroup>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={6} align="end" className="z-50 outline-none">
          <Autocomplete.Popup className="max-h-[min(18rem,var(--available-height))] w-[var(--anchor-width)] max-w-[var(--available-width)] overflow-y-auto overscroll-contain rounded-xl bg-white p-1.5 shadow-pop outline-none transition-opacity duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0">
            <p className="px-2 pt-1 pb-1.5 text-11.5 text-faint">{keyed ? KEY_LABEL[keyed] : m("filters")}</p>
            <Autocomplete.List>
              {(item: SearchSuggestion) => (
                <Autocomplete.Item
                  key={item.query}
                  value={item}
                  className="flex min-h-[30px] items-center gap-2 rounded-[7px] px-2 text-13 text-ink-2 outline-none select-none data-highlighted:bg-well"
                >
                  {item.kind === "key" ? (
                    <>
                      <span className="text-ink">{item.key}:</span>
                      <span className="ml-auto text-12 text-faint">{KEY_LABEL[item.key]}</span>
                    </>
                  ) : (
                    <span className="min-w-0 flex-1 truncate">{item.value}</span>
                  )}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
