import { useActionQuery } from "@parlor/client/react";
import { HelpCircleIcon, Settings01Icon, SidebarLeftIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Icon, type IconData } from "../components/icon.js";
import { SoonTag } from "../components/ui/badge.js";
import { IconButton } from "../components/ui/button.js";
import { Tooltip } from "../components/ui/overlay.js";
import { isFunnel } from "../features/funnels/steps.js";
import { useCanAdmin } from "../lib/active-org.js";
import { cx } from "../lib/cx.js";
import { COMING_SOON, HELP_URL, SITE_PAGES, SITE_SETTINGS } from "./nav.js";
import { sidebarMode } from "./preferences.js";
import { SiteSwitcher } from "./site-switcher.js";
import { UserMenu } from "./user-menu.js";

const ITEM =
  "flex h-8 min-w-0 items-center gap-2.5 rounded-md px-2.5 text-13.5 text-ink-2 transition-colors outline-none hover:bg-ink/[0.04] focus-visible:shadow-focus [&_svg]:text-mute-2";
const ACTIVE = "bg-white font-medium text-ink shadow-raised hover:bg-white [&_svg]:!text-brand";

/**
 * The app's left column. `collapsed` shows icons only (with tooltips); the mobile drawer always
 * renders it expanded.
 */
export function AppSidebar({ siteId, collapsed, onNavigate, inDrawer = false }: { readonly siteId: string | null; readonly collapsed: boolean; readonly onNavigate?: () => void; readonly inDrawer?: boolean }) {
  const canAdmin = useCanAdmin();
  return (
    <nav
      aria-label="主要導覽"
      className={cx(
        "surface-noise relative flex h-full flex-col overflow-y-auto border-r border-sidebar-edge bg-sidebar pb-3",
        collapsed ? "w-[60px] px-2" : "w-[248px] px-3",
      )}
    >
      {/* As tall as the page header, so its bottom rule meets the header's border. */}
      <div className={cx("mb-2.5 flex h-[52px] shrink-0 items-center gap-2 border-b border-sidebar-rule", collapsed ? "-mx-2 justify-center px-2" : "-mx-3 pr-3 pl-[21px]")}>
        {collapsed ? null : (
          <Link to="/" onClick={onNavigate} className="flex items-center gap-2" aria-label="Tallyo 首頁">
            <img src="/brand/mark.png" alt="" className="size-[26px]" />
            <img src="/brand/wordmark.svg" alt="Tallyo" className="h-5" />
          </Link>
        )}
        {inDrawer ? null : collapsed ? (
          <button
            type="button"
            aria-label="展開側欄"
            title="展開側欄"
            onClick={() => sidebarMode.set("expanded")}
            className="group relative grid size-8 place-items-center rounded-md text-mute-2 outline-none transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:shadow-focus"
          >
            <img src="/brand/mark.png" alt="" className="size-[26px] transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0" />
            <Icon icon={SidebarLeftIcon} size={18} className="absolute opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </button>
        ) : (
          <IconButton icon={SidebarLeftIcon} iconSize={18} label="收合側欄" onClick={() => sidebarMode.set("collapsed")} className="ml-auto text-mute-2" />
        )}
      </div>
      <SiteSwitcher siteId={siteId} collapsed={collapsed} />
      <div className="h-5 shrink-0" />

      {siteId ? (
        <>
          <Section label="分析" collapsed={collapsed} first />
          <div className="grid gap-0.5">
            {SITE_PAGES.map((page) => (
              <NavLink key={page.to} to={page.to} siteId={siteId} exact={page.exact} icon={page.icon} label={page.label} collapsed={collapsed} onNavigate={onNavigate} />
            ))}
          </div>
          <Section label="推廣" collapsed={collapsed} />
          <div className="grid gap-0.5">
            {COMING_SOON.map((item) => (
              <Hint key={item.label} label={`${item.label}（即將推出）`} collapsed={collapsed}>
                <span aria-disabled className={cx(ITEM, "cursor-default text-mute-2 hover:bg-transparent", collapsed && "justify-center px-0")}>
                  <Icon icon={item.icon} size={18} />
                  {collapsed ? null : (
                    <>
                      <span className="truncate">{item.label}</span>
                      <SoonTag />
                    </>
                  )}
                </span>
              </Hint>
            ))}
          </div>
          <PinnedReports siteId={siteId} collapsed={collapsed} onNavigate={onNavigate} />
          {canAdmin ? (
            <>
              <Section label="網站" collapsed={collapsed} />
              <NavLink to={SITE_SETTINGS.to} siteId={siteId} exact={false} icon={SITE_SETTINGS.icon} label={SITE_SETTINGS.label} collapsed={collapsed} onNavigate={onNavigate} />
            </>
          ) : null}
        </>
      ) : null}

      <div className="min-h-6 flex-1" />
      <div className="grid gap-0.5">
        <Hint label="設定" collapsed={collapsed}>
          <Link to="/settings" onClick={onNavigate} className={cx(ITEM, collapsed && "justify-center px-0")} activeProps={{ className: ACTIVE }}>
            <Icon icon={Settings01Icon} size={18} />
            {collapsed ? null : <span className="truncate">設定</span>}
          </Link>
        </Hint>
        <Hint label="說明與文件" collapsed={collapsed}>
          <a href={HELP_URL} target="_blank" rel="noreferrer" className={cx(ITEM, collapsed && "justify-center px-0")}>
            <Icon icon={HelpCircleIcon} size={18} />
            {collapsed ? null : <span className="truncate">說明與文件</span>}
          </a>
        </Hint>
      </div>
      <Rule />
      <UserMenu collapsed={collapsed} />
    </nav>
  );
}

function Rule() {
  return <div className="-mx-3 my-2.5 h-px shrink-0 bg-sidebar-rule" />;
}

function Section({ label, collapsed, first = false }: { readonly label: string; readonly collapsed: boolean; readonly first?: boolean }) {
  if (collapsed) return <div className={cx("shrink-0", first ? "h-1" : "mx-2 my-3 h-px bg-sidebar-rule")} />;
  return <div className={cx("shrink-0 px-2.5 pb-1.5 text-11.5 font-medium text-faint", first ? "pt-0.5" : "pt-[22px]")}>{label}</div>;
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

function NavLink({
  to,
  siteId,
  exact,
  icon,
  label,
  collapsed,
  onNavigate,
}: {
  readonly to: string;
  readonly siteId: string;
  readonly exact: boolean;
  readonly icon: IconData;
  readonly label: string;
  readonly collapsed: boolean;
  readonly onNavigate?: (() => void) | undefined;
}) {
  return (
    <Hint label={label} collapsed={collapsed}>
      <Link
        to={to}
        params={{ siteId }}
        onClick={onNavigate}
        activeOptions={{ exact, includeSearch: false }}
        className={cx(ITEM, collapsed && "justify-center px-0")}
        activeProps={{ className: ACTIVE }}
      >
        <Icon icon={icon} size={18} />
        {collapsed ? null : <span className="truncate">{label}</span>}
      </Link>
    </Hint>
  );
}

/** Reports pinned to the sidebar (org-shared, per site); hidden when collapsed or empty. */
function PinnedReports({ siteId, collapsed, onNavigate }: { readonly siteId: string; readonly collapsed: boolean; readonly onNavigate?: (() => void) | undefined }) {
  const reports = useActionQuery("listReports", { siteId });
  const pinned = (reports.data ?? []).filter((report) => report.pinned && !isFunnel(report));
  if (collapsed || pinned.length === 0) return null;
  return (
    <>
      <Section label="釘選的報表" collapsed={false} />
      <div className="grid gap-0.5">
        {pinned.map((report) => (
          <Link
            key={report.id}
            to="/sites/$siteId/reports/$reportId"
            params={{ siteId, reportId: report.id }}
            onClick={onNavigate}
            className="flex h-[30px] min-w-0 items-center gap-[9px] rounded-md px-2.5 text-13 whitespace-nowrap text-mute hover:bg-ink/[0.04] hover:text-ink"
            activeProps={{ className: "!text-ink font-medium bg-ink/[0.04]" }}
          >
            <i className="size-1.5 shrink-0 rounded-[2px] bg-ghost" />
            <span className="truncate">{report.name}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

export type SidebarChildren = ReactNode;
