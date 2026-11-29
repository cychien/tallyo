import { initialOf } from "../../components/ui/avatar.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { ArtCard, ArtStage, Glass, GridArt } from "./art.js";

const m = messages({
  "zh-TW": { blog: "部落格", event: "活動頁", org: "組", yourOrg: "你的組織", orgLabel: "組織", main: "官方網站", addNow: "現在新增" },
  "zh-CN": { blog: "博客", event: "活动页", org: "组", yourOrg: "你的组织", orgLabel: "组织", main: "官方网站", addNow: "立即添加" },
  en: { blog: "Blog", event: "Campaign page", org: "O", yourOrg: "Your organization", orgLabel: "Organization", main: "Website", addNow: "Adding now" },
});

interface Window {
  readonly address: string;
  readonly name: string;
}

const PLACEHOLDERS: readonly Window[] = [
  { address: "blog.example.com", name: m("blog") },
  { address: "event.example.com", name: m("event") },
];

/**
 * The organization with the site being added under it, between two others: the organization's
 * own sites when it has some, else the kinds of sites people add later.
 */
export function SiteTree({
  orgName,
  orgAvatar,
  existing,
}: {
  readonly orgName: string;
  readonly orgAvatar: string | null;
  readonly existing: readonly { readonly name: string; readonly domain: string }[];
}) {
  const siblings = [...existing.slice(-2).map((site) => ({ address: site.domain, name: site.name })), ...PLACEHOLDERS].slice(0, 2);
  return (
    <GridArt>
      <ArtStage width={560}>
        <div className="flex justify-center">
          <Glass className="!rounded-[20px] !p-1.5">
            <ArtCard className="flex items-center gap-2.5 !rounded-card py-2.5 pr-4 pl-2.5">
              {orgAvatar ? (
                <img src={orgAvatar} alt="" className="size-8 rounded-[9px] object-cover" />
              ) : (
                <span className="grid size-8 place-items-center rounded-[9px] btn-primary-fill text-14 font-medium text-white">{initialOf(orgName || m("org"))}</span>
              )}
              <div>
                <b className="block max-w-[220px] truncate text-14 font-medium">{orgName || m("yourOrg")}</b>
                <small className="block text-11 text-mute-2">{m("orgLabel")}</small>
              </div>
            </ArtCard>
          </Glass>
        </div>
        <svg viewBox="0 0 560 72" fill="none" className="block h-[72px] w-[560px]">
          <path d="M280 0 C280 40 83 30 83 72" stroke="#c9c1b3" strokeWidth="1.5" strokeDasharray="4 4" />
          <path d="M280 0 C280 40 477 30 477 72" stroke="#c9c1b3" strokeWidth="1.5" strokeDasharray="4 4" />
          <path d="M280 0 V72" stroke="var(--color-brand)" strokeWidth="1.75" />
          <circle cx="280" cy="2" r="3.5" fill="var(--color-brand)" />
        </svg>
        <div className="grid grid-cols-[1fr_1.2fr_1fr] items-start gap-3.5">
          <SiteWindow window={siblings[0]!} />
          <SiteWindow window={{ address: "example.com", name: m("main") }} main />
          <SiteWindow window={siblings[1]!} />
        </div>
      </ArtStage>
    </GridArt>
  );
}

function SiteWindow({ window, main = false }: { readonly window: Window; readonly main?: boolean }) {
  return (
    <div className="relative min-w-0">
      {main ? <span className="absolute -top-[9px] right-3 z-[2] rounded-full bg-brand px-2 py-0.5 text-10.5 font-medium text-white shadow-[0_2px_6px_-2px_rgb(47_107_85/0.5)]">{m("addNow")}</span> : null}
      <Glass
        className="!rounded-[18px] !p-1.5"
        style={
          main
            ? { boxShadow: "0 0 0 1.5px rgb(47 107 85 / 0.35), inset 0 1px 0 rgb(255 255 255 / 0.95), 0 10px 24px -14px rgb(28 27 25 / 0.2), 0 40px 80px -36px rgb(28 27 25 / 0.42)" }
            : {}
        }
      >
        {/* A faded window keeps an opaque pale page so the grid behind never shows through; only its contents fade. */}
        <div
          className={cx(
            "overflow-hidden rounded-xl shadow-[0_0_0_1px_rgb(28_27_25/0.06)]",
            main ? "bg-white" : "bg-[color-mix(in_srgb,white_72%,#f4f2ee)] [&>*]:opacity-[0.72]",
          )}
        >
          <div className="flex h-[26px] items-center gap-1 border-b border-line-2 bg-[#faf9f6] px-2">
            {[0, 1, 2].map((dot) => (
              <i key={dot} className="size-1.5 flex-none rounded-full bg-[#e2ded6]" />
            ))}
            <span className="ml-1.5 h-4 min-w-0 flex-1 truncate rounded-xs bg-white px-[7px] text-9.5 leading-4 text-mute shadow-[inset_0_0_0_1px_#ece8e1]">{window.address}</span>
          </div>
          <div className="p-2.5">
            <span className={cx("block rounded-[4px]", main ? "h-14 bg-[linear-gradient(135deg,#e3efe8,#f4ebdd)]" : "h-10 bg-[linear-gradient(135deg,#f4ebdd,#eef2ec)]")} />
            <span className="mt-2.5 block h-[7px] w-[72%] rounded-[4px] bg-well" />
            <span className="mt-1.5 block h-[7px] w-[48%] rounded-[4px] bg-well" />
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {[0, 1, 2].map((cell) => (
                <span key={cell} className="h-[26px] rounded-[4px] bg-[#f7f5f0]" />
              ))}
            </div>
          </div>
        </div>
      </Glass>
      <div className={cx("mt-2.5 truncate text-center text-12 font-medium", main ? "text-ink-2" : "text-mute opacity-[0.72]")}>
        {window.name}
      </div>
    </div>
  );
}
