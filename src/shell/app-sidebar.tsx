import { useActionQuery, useSession } from "@parlor/client/react";
import { ArrowDown01Icon, CustomerService01Icon, Settings01Icon, SidebarLeftIcon } from "@hugeicons/core-free-icons";
import { Link, useParams } from "@tanstack/react-router";
import { Fragment, type ReactNode, useEffect } from "react";

import { Mark, Wordmark } from "../components/brand.js";
import { Icon, type IconData } from "../components/icon.js";
import { Badge } from "../components/ui/badge.js";
import { IconButton } from "../components/ui/button.js";
import { Tooltip } from "../components/ui/overlay.js";
import { useLocked } from "../features/billing/lock.js";
import { isFunnel } from "../features/funnels/steps.js";
import type { SavedReport } from "../features/reports/describe.js";
import { reportPinKey } from "../features/reports/report-actions.js";
import { locale, messages } from "../i18n/index.js";
import { useIntents } from "../lib/latest-intent.js";
import { useCanAdmin } from "../lib/active-org.js";
import { openSupportChat } from "../lib/crisp.js";
import { cx } from "../lib/cx.js";
import { PREVIEW, previewOff } from "../lib/preview.js";
import { demoAllows, IN_DEMO } from "../demo.js";
import { DemoCard, DemoLockedItem } from "./demo-parts.js";
import { NAV_GROUPS, REPORTS_PAGE } from "./nav.js";
import { pinnedReportsMode, sidebarMode, usePinnedReportsOpen } from "./preferences.js";
import { SiteSwitcher } from "./site-switcher.js";
import { UserMenu } from "./user-menu.js";

const m = messages({
  "zh-TW": { main: "主要導覽", home: "Tallyo 首頁", expand: "展開側欄", collapse: "收合側欄", settings: "設定", support: "聯絡客服", pinned: "釘選的報表", showPinned: "展開釘選的報表", hidePinned: "收起釘選的報表" },
  "zh-CN": { main: "主导航", home: "Tallyo 首页", expand: "展开侧边栏", collapse: "收起侧边栏", settings: "设置", support: "联系客服", pinned: "置顶的报表", showPinned: "展开置顶的报表", hidePinned: "收起置顶的报表" },
  en: { main: "Main navigation", home: "Tallyo home", expand: "Expand sidebar", collapse: "Collapse sidebar", settings: "Settings", support: "Contact support", pinned: "Pinned reports", showPinned: "Show pinned reports", hidePinned: "Hide pinned reports" },
});

const ITEM =
  "flex h-8 min-w-0 items-center gap-2.5 rounded-md px-2.5 text-13.5 text-ink-2 transition-colors outline-none hover:bg-ink/[0.04] focus-visible:shadow-focus [&_svg]:text-mute-2";
const ACTIVE = "bg-white font-medium text-ink shadow-raised hover:bg-white [&_svg]:!text-brand";

/**
 * The app's left column. `collapsed` shows icons only (with tooltips); the mobile drawer always
 * renders it expanded.
 */
export function AppSidebar({ siteId, collapsed, onNavigate, inDrawer = false }: { readonly siteId: string | null; readonly collapsed: boolean; readonly onNavigate?: () => void; readonly inDrawer?: boolean }) {
  const canAdmin = useCanAdmin();
  const pinned = usePinnedReports(siteId);
  const { reportId } = useParams({ strict: false });
  const onPinned = !collapsed && pinned.some((report) => report.id === reportId);
  const pinnedOpen = usePinnedReportsOpen();
  useEffect(() => {
    if (onPinned) pinnedReportsMode.set("open");
  }, [onPinned]);
  const showsPinned = !collapsed && pinned.length > 0;
  return (
    <nav
      aria-label={m("main")}
      className={cx(
        "surface-noise relative flex h-full flex-col border-r border-sidebar-edge bg-sidebar pb-3",
        collapsed ? "w-[60px] px-2" : "w-[248px] px-3",
      )}
    >
      {/* As tall as the page header, so its bottom rule meets the header's border. */}
      <div className={cx("mb-2.5 flex h-[52px] shrink-0 items-center gap-2 border-b border-sidebar-rule", collapsed ? "-mx-2 justify-center px-2" : "-mx-3 pr-3 pl-[21px]")}>
        {collapsed ? null : (
          <Link to="/" onClick={onNavigate} className="flex items-center gap-2" aria-label={m("home")}>
            <Mark className="size-[26px]" />
            <Wordmark className="h-5" />
          </Link>
        )}
        {inDrawer ? null : collapsed ? (
          <button
            type="button"
            aria-label={m("expand")}
            title={m("expand")}
            onClick={() => sidebarMode.set("expanded")}
            className="group relative grid size-8 place-items-center rounded-md text-mute-2 outline-none transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:shadow-focus"
          >
            <Mark className="size-[26px] transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0" />
            <Icon icon={SidebarLeftIcon} size={18} className="absolute opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </button>
        ) : (
          <IconButton icon={SidebarLeftIcon} iconSize={18} label={m("collapse")} onClick={() => sidebarMode.set("collapsed")} className="ml-auto text-mute-2" />
        )}
      </div>
      <SiteSwitcher siteId={siteId} collapsed={collapsed} />
      <div className="h-5 shrink-0" />

      <div className={cx("min-h-0 flex-1 overflow-y-auto pb-6 [mask-image:linear-gradient(to_bottom,black_calc(100%-24px),transparent)]", collapsed ? "-mx-2 px-2" : "-mx-3 px-3")}>
        {siteId
          ? NAV_GROUPS.map((group) => (
              <Fragment key={group.key}>
                {group.label === null ? null : <Section label={group.label} collapsed={collapsed} />}
                <div className="grid gap-0.5">
                  {group.pages
                    .filter((page) => !page.admin || canAdmin)
                    .map((page) =>
                      IN_DEMO && !page.admin && !demoAllows(page.to.replace("$siteId", siteId)) ? (
                        <DemoLockedItem key={page.to} icon={page.icon} label={page.label} collapsed={collapsed} className={ITEM} />
                      ) : (
                        <Fragment key={page.to}>
                          <div className="relative grid">
                            <NavLink
                              to={page.to}
                              siteId={siteId}
                              exact={page.exact}
                              icon={page.icon}
                              label={page.label}
                              collapsed={collapsed}
                              onNavigate={onNavigate}
                              inactive={onPinned && page.to === REPORTS_PAGE}
                            />
                            {page.to === REPORTS_PAGE && showsPinned ? (
                              <button
                                type="button"
                                aria-expanded={pinnedOpen}
                                aria-label={m(pinnedOpen ? "hidePinned" : "showPinned")}
                                onClick={() => pinnedReportsMode.set(pinnedOpen ? null : "open")}
                                className="absolute top-1 right-1 grid size-6 place-items-center rounded-[5px] text-faint outline-none transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:shadow-focus"
                              >
                                <Icon icon={ArrowDown01Icon} size={14} className={cx("transition-transform", !pinnedOpen && "-rotate-90")} />
                              </button>
                            ) : null}
                          </div>
                          {page.to === REPORTS_PAGE && showsPinned && pinnedOpen ? <PinnedReports siteId={siteId} reports={pinned} onNavigate={onNavigate} /> : null}
                        </Fragment>
                      ),
                    )}
                </div>
              </Fragment>
            ))
          : null}
      </div>

      <div className="grid shrink-0 gap-0.5">
        {IN_DEMO ? (
          <DemoLockedItem icon={Settings01Icon} label={m("settings")} collapsed={collapsed} className={ITEM} />
        ) : (
          <Hint label={m("settings")} collapsed={collapsed}>
            <Link to="/settings" onClick={onNavigate} className={cx(ITEM, collapsed && "justify-center px-0")} activeProps={{ className: ACTIVE }}>
              <Icon icon={Settings01Icon} size={18} />
              {collapsed ? null : <span className="truncate">{m("settings")}</span>}
            </Link>
          </Hint>
        )}
        {IN_DEMO ? null : <ContactSupport collapsed={collapsed} onNavigate={onNavigate} />}
      </div>
      <Rule />
      {IN_DEMO ? <DemoCard collapsed={collapsed} /> : <UserMenu collapsed={collapsed} />}
    </nav>
  );
}

function Rule() {
  return <div className="-mx-3 my-2.5 h-px shrink-0 bg-sidebar-rule" />;
}

function Section({ label, collapsed }: { readonly label: string; readonly collapsed: boolean }) {
  if (collapsed) return <div className="mx-2 my-3 h-px shrink-0 bg-sidebar-rule" />;
  return <div className="shrink-0 px-2.5 pt-[22px] pb-1.5 text-12 font-medium text-faint">{label}</div>;
}

function Hint({ label, collapsed, children }: { readonly label: string; readonly collapsed: boolean; readonly children: React.ReactElement }) {
  return collapsed ? (
    <Tooltip content={label} side="right">
      {children}
    </Tooltip>
  ) : (
    children
  );
}

function ContactSupport({ collapsed, onNavigate }: { readonly collapsed: boolean; readonly onNavigate?: (() => void) | undefined }) {
  const session = useSession();
  const visitor = session.status === "signed-in" ? { email: session.user.email, name: session.user.name } : null;
  if (PREVIEW) {
    return (
      <Hint label={previewOff("support")} collapsed={collapsed}>
        <button type="button" disabled title={previewOff("support")} className={cx(ITEM, "w-full cursor-default text-left opacity-70", collapsed && "justify-center px-0")}>
          <Icon icon={CustomerService01Icon} size={18} />
          {collapsed ? null : (
            <>
              <span className="truncate">{m("support")}</span>
              <Badge size="sm" className="ml-auto">
                {previewOff("badge")}
              </Badge>
            </>
          )}
        </button>
      </Hint>
    );
  }
  return (
    <Hint label={m("support")} collapsed={collapsed}>
      <button
        type="button"
        onClick={() => {
          onNavigate?.();
          openSupportChat(locale, visitor);
        }}
        className={cx(ITEM, "w-full text-left", collapsed && "justify-center px-0")}
      >
        <Icon icon={CustomerService01Icon} size={18} />
        {collapsed ? null : <span className="truncate">{m("support")}</span>}
      </button>
    </Hint>
  );
}

function NavLink({
  to,
  siteId,
  exact,
  icon,
  label,
  collapsed,
  onNavigate,
  inactive = false,
}: {
  readonly to: string;
  readonly siteId: string;
  readonly exact: boolean;
  readonly icon: IconData;
  readonly label: string;
  readonly collapsed: boolean;
  readonly onNavigate?: (() => void) | undefined;
  /** A page under it that the sidebar lists on its own, such as a pinned report, takes the highlight instead. */
  readonly inactive?: boolean;
}) {
  return (
    <Hint label={label} collapsed={collapsed}>
      <Link
        to={to}
        params={{ siteId }}
        onClick={onNavigate}
        activeOptions={{ exact, includeSearch: false }}
        className={cx(ITEM, collapsed && "justify-center px-0")}
        activeProps={inactive ? {} : { className: ACTIVE }}
      >
        <Icon icon={icon} size={18} />
        {collapsed ? null : <span className="truncate">{label}</span>}
      </Link>
    </Hint>
  );
}

function usePinnedReports(siteId: string | null) {
  const locked = useLocked();
  const reports = useActionQuery("listReports", { siteId: siteId ?? "" }, { enabled: siteId !== null && !locked });
  const intents = useIntents();
  if (!siteId) return [];
  const pinned = (report: SavedReport) => (intents.get(reportPinKey(report.id)) as boolean | undefined) ?? report.pinned;
  return (reports.data ?? []).filter((report) => pinned(report) && !isFunnel(report)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Reports pinned to the sidebar (org-shared, per site) under 已存報表, oldest first so a new one joins at the bottom. */
function PinnedReports({
  siteId,
  reports,
  onNavigate,
}: {
  readonly siteId: string;
  readonly reports: ReturnType<typeof usePinnedReports>;
  readonly onNavigate?: (() => void) | undefined;
}) {
  return (
    <div role="group" aria-label={m("pinned")} className="ml-[19px] grid gap-0.5 border-l border-sidebar-rule pl-[9px]">
      {reports.map((report) => (
        <Link
          key={report.id}
          to="/sites/$siteId/reports/$reportId"
          params={{ siteId, reportId: report.id }}
          onClick={onNavigate}
          className="group flex h-[30px] min-w-0 items-center gap-[9px] rounded-md px-2 text-13 whitespace-nowrap text-mute transition-colors hover:bg-ink/[0.04] hover:text-ink"
          activeProps={{ className: "!bg-white font-medium !text-ink shadow-raised" }}
        >
          <i className="size-1.5 shrink-0 rounded-[2px] bg-ghost group-data-[status=active]:bg-brand" />
          <span className="truncate">{report.name}</span>
        </Link>
      ))}
    </div>
  );
}

export type SidebarChildren = ReactNode;
