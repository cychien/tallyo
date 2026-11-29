import { Menu as BaseMenu } from "@base-ui/react/menu";
import { useActionQuery } from "@parlor/client/react";
import { PlusIcon, Building03Icon, CheckIcon } from "@hugeicons/core-free-icons";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { Icon } from "../components/icon.js";
import { UnfoldIcon } from "../components/icons.js";
import { Avatar } from "../components/ui/avatar.js";
import { MenuLabel, MenuSeparator } from "../components/ui/overlay.js";
import { messages } from "../i18n/index.js";
import { cx } from "../lib/cx.js";
import { activeOrg, setActiveOrg } from "../org.js";
import { AddSiteDialog } from "../features/sites/add-site-dialog.js";
import { lastSite } from "./preferences.js";

const m = messages({
  "zh-TW": { switch: "切換網站或組織", choose: "選擇網站", orgSites: "{org} 的網站", sites: "網站", add: "新增網站", switchOrg: "切換組織", orgSettings: "組織設定" },
  "zh-CN": { switch: "切换网站或组织", choose: "选择网站", orgSites: "{org} 的网站", sites: "网站", add: "添加网站", switchOrg: "切换组织", orgSettings: "组织设置" },
  en: { switch: "Switch site or organization", choose: "Choose a site", orgSites: "{org} sites", sites: "Sites", add: "Add site", switchOrg: "Switch organization", orgSettings: "Organization settings" },
});

const ITEM = "flex min-h-[34px] w-full items-center gap-[9px] rounded-[7px] px-2 text-left text-13 text-ink-2 outline-none select-none data-highlighted:bg-well";

/**
 * The org and site picker at the top of the sidebar. Picking a site opens its overview; picking an
 * org reloads the app, since everything cached belongs to the old one.
 */
export function SiteSwitcher({ siteId, collapsed }: { readonly siteId: string | null; readonly collapsed: boolean }) {
  const orgs = useActionQuery("listMyOrgs", {});
  const sites = useActionQuery("listSites", {});
  const navigate = useNavigate();
  const org = orgs.data?.find((candidate) => candidate.id === activeOrg()) ?? orgs.data?.[0];
  const site = sites.data?.find((candidate) => candidate.id === siteId) ?? null;
  const canAdmin = org?.role !== "viewer";
  const [adding, setAdding] = useState(false);

  const openSite = (next: string) => {
    lastSite.set(next);
    void navigate({ to: "/sites/$siteId", params: { siteId: next } });
  };

  return (
    <>
      <BaseMenu.Root>
        <BaseMenu.Trigger
          aria-label={m("switch")}
          className={cx(
            "flex w-full items-center gap-[11px] rounded-lg bg-white/55 text-left outline-1 -outline-offset-1 outline-ink/10 transition-colors hover:bg-white active:scale-[0.98] focus-visible:shadow-focus data-[popup-open]:bg-white",
            collapsed ? "justify-center p-1" : "px-2 py-1.5",
          )}
        >
          {site ? <Avatar kind="site" name={site.name} seed={site.id} image={site.avatar} size={36} className="!rounded-[10px] text-15" /> : <Avatar kind="org" name={org?.name ?? "T"} image={org?.avatar} size={36} className="!rounded-[10px]" />}
          {collapsed ? null : (
            <>
              <span className="grid min-w-0 gap-px">
                <small className="truncate text-12 text-mute-2">{org?.name ?? " "}</small>
                <b className="truncate text-13 leading-[17px] font-medium tracking-[-0.01em] text-ink">{site?.name ?? m("choose")}</b>
              </span>
              <Icon icon={UnfoldIcon} size={14} className="ml-auto text-faint" />
            </>
          )}
        </BaseMenu.Trigger>
        <BaseMenu.Portal>
          <BaseMenu.Backdrop data-sheet-backdrop="" />
          <BaseMenu.Positioner data-sheet-positioner="" sideOffset={6} align="start" className="z-50 outline-none">
            <BaseMenu.Popup data-sheet="" className="max-h-[var(--available-height)] w-[264px] origin-[var(--transform-origin)] overflow-y-auto rounded-xl bg-white p-1.5 shadow-pop outline-none transition-[opacity,scale] duration-100 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0">
              <MenuLabel>{org?.name ? m("orgSites", { org: org.name }) : m("sites")}</MenuLabel>
              {(sites.data ?? []).map((candidate) => (
                <BaseMenu.Item key={candidate.id} onClick={() => openSite(candidate.id)} className={cx(ITEM, "min-h-11 py-1.5")}>
                  <Avatar kind="site" name={candidate.name} seed={candidate.id} image={candidate.avatar} size={26} />
                  <span className="grid min-w-0 flex-1 leading-tight">
                    <span className={cx("truncate", candidate.id === siteId && "font-medium text-ink")}>{candidate.name}</span>
                    <span className="truncate text-12 text-mute-2">{candidate.domain}</span>
                  </span>
                  {candidate.id === siteId ? <Icon icon={CheckIcon} size={13} className="pixel-center text-brand" /> : null}
                </BaseMenu.Item>
              ))}
              {canAdmin ? (
                <BaseMenu.Item onClick={() => setAdding(true)} className={cx(ITEM, "text-mute")}>
                  <span className="grid size-6 place-items-center rounded-md shadow-[inset_0_0_0_1px_var(--color-line-4)]">
                    <Icon icon={PlusIcon} size={13} className="pixel-center" />
                  </span>
                  {m("add")}
                </BaseMenu.Item>
              ) : null}
              {orgs.data && orgs.data.length > 1 ? (
                <>
                  <MenuSeparator />
                  <MenuLabel>{m("switchOrg")}</MenuLabel>
                  {orgs.data.map((candidate) => (
                    <BaseMenu.Item
                      key={candidate.id}
                      onClick={() => {
                        if (candidate.id === org?.id) return;
                        setActiveOrg(candidate.id);
                        lastSite.set(null);
                        window.location.assign("/");
                      }}
                      className={ITEM}
                    >
                      <Avatar kind="org" name={candidate.name} image={candidate.avatar} size={24} />
                      <span className={cx("min-w-0 flex-1 truncate", candidate.id === org?.id && "font-medium text-ink")}>{candidate.name}</span>
                      {candidate.id === org?.id ? <Icon icon={CheckIcon} size={13} className="pixel-center text-brand" /> : null}
                    </BaseMenu.Item>
                  ))}
                </>
              ) : null}
              <MenuSeparator />
              <BaseMenu.Item render={<Link to="/settings/org" />} className={cx(ITEM, "text-mute")}>
                <Icon icon={Building03Icon} size={15} className="mx-[4.5px] pixel-center text-mute-2" />
                {m("orgSettings")}
              </BaseMenu.Item>
            </BaseMenu.Popup>
          </BaseMenu.Positioner>
        </BaseMenu.Portal>
      </BaseMenu.Root>
      <AddSiteDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}
