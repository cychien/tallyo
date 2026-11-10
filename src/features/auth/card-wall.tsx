import { PlusIcon, SparklesIcon, CheckIcon } from "@hugeicons/core-free-icons";
import { type CSSProperties, type ReactNode, useId } from "react";

import mascotPeek from "../../assets/brand/mascot-peek.webp";
import { Icon } from "../../components/icon.js";
import { cx } from "../../lib/cx.js";

/*
 * The sign-in and sign-up decoration: a wall of report cards in Tallyo's look. It is a picture
 * (aria-hidden), not data: the numbers are illustrative.
 */

const CURRENT = [51.6, 55.7, 48.5, 53.7, 45.4, 49.5, 41.3, 46.5, 38.2, 43.4, 35.1, 39.2, 44.4, 36.1, 31, 34.1, 26.8, 32, 22.7, 28.9, 24.8, 19.6, 23.7, 15.5, 20.6, 12.4, 16.5, 8.3, 13.4, 4.1];
const PREVIOUS = [57.8, 58.8, 54.7, 56.8, 53.7, 55.7, 50.6, 52.6, 49.5, 51.6, 47.5, 48.5, 52.6, 46.5, 44.4, 45.4, 42.3, 44.4, 40.3, 43.4, 41.3, 38.2, 40.3, 36.1, 39.2, 35.1, 37.2, 33, 35.1, 31];
const SPARKS = ["0,18 10,13.5 20,18 30,9 40,13.5 50,4.5 60,0", "0,13.5 10,18 20,9 30,13.5 40,4.5 50,4.5 60,0", "0,0 10,9 20,9 30,18 40,9 50,0 60,9"];

const line = (values: readonly number[]) => values.map((y, i) => `${i ? "L" : "M"}${((i * 496) / (values.length - 1)).toFixed(1)} ${y}`).join("");

function Trend({ height, className }: { readonly height: number; readonly className?: string }) {
  const fill = useId();
  return (
    <svg viewBox="0 0 496 64" preserveAspectRatio="none" className={cx("block w-full", className)} style={{ height }}>
      <defs>
        <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--color-brand)" stopOpacity=".18" />
          <stop offset="1" stopColor="var(--color-brand)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line(CURRENT)}L496 64L0 64Z`} fill={`url(#${fill})`} />
      <path d={line(PREVIOUS)} fill="none" stroke="var(--color-sand)" strokeWidth="1.5" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      <path d={line(CURRENT)} fill="none" stroke="var(--color-brand)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* A faded card stays opaque (a pale solid) so the dotted backdrop never shows through it; only its content fades. */
function WallCard({ title, children }: { readonly title?: ReactNode; readonly children: ReactNode }) {
  return (
    <div className="mb-4 rounded-card border border-(--wall-line) bg-(--wall-card) px-[13px] py-3 text-11.5 text-ink-2 shadow-(--wall-shadow)">
      <div className="opacity-(--wall-fade)">
        {title ? <div className="mb-[9px] flex items-center gap-1.5 text-12 font-medium whitespace-nowrap">{title}</div> : null}
        {children}
      </div>
    </div>
  );
}

const WALL = "#f1eee9";

function wallTone(fade: number): CSSProperties {
  const percent = `${fade * 100}%`;
  return {
    "--wall-fade": fade,
    "--wall-card": `color-mix(in srgb, white ${percent}, ${WALL})`,
    "--wall-line": `color-mix(in srgb, var(--color-line) ${percent}, ${WALL})`,
    "--wall-shadow": `0 1px 2px rgb(28 27 25 / ${0.04 * fade}), 0 10px 24px -18px rgb(28 27 25 / ${0.3 * fade})`,
  } as CSSProperties;
}

function Live() {
  return (
    <WallCard
      title={
        <>
          <span className="size-[7px] rounded-full bg-brand shadow-[0_0_0_3px_var(--color-mist)]" />
          現在線上
        </>
      }
    >
      <div className="text-26 font-semibold tracking-[-0.02em]">
        23<small className="ml-[5px] text-11 font-medium tracking-normal text-mute">位訪客</small>
      </div>
      <div className="mt-1.5 flex h-[30px] items-end gap-[3px]">
        {[30, 45, 38, 60, 52, 74, 66, 58, 80, 70, 88, 100].map((height, i, all) => (
          <i key={i} className={cx("flex-1 rounded-[2px]", i === all.length - 1 ? "bg-brand" : "bg-mist")} style={{ height: `${height}%` }} />
        ))}
      </div>
    </WallCard>
  );
}

function Rows({ title, rows }: { readonly title: string; readonly rows: readonly (readonly [string, string, string?])[] }) {
  return (
    <WallCard title={title}>
      {rows.map(([label, value, aside], i) => (
        <div key={label} className={cx("flex items-center gap-2 py-[4.5px]", i > 0 && "border-t border-well")}>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <em className="text-ink-2 not-italic">{value}</em>
          {aside ? <em className="min-w-[30px] text-right text-mute-2 not-italic">{aside}</em> : null}
        </div>
      ))}
    </WallCard>
  );
}

function Goals() {
  return (
    <WallCard title="目標轉換">
      {(
        [
          ["完成付款", "3.2%"],
          ["加入會員", "8.6%"],
          ["訂閱電子報", "4.1%"],
        ] as const
      ).map(([label, rate], i) => (
        <div key={label} className={cx("grid grid-cols-[1fr_60px_38px] items-center gap-2 py-1", i > 0 && "border-t border-well")}>
          <span>{label}</span>
          <svg viewBox="0 0 60 18" className="block h-[18px] w-[60px]">
            <polyline points={SPARKS[i]} fill="none" stroke="var(--color-brand)" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <b className="text-right font-medium">{rate}</b>
        </div>
      ))}
    </WallCard>
  );
}

function Bars({ title, rows, hot }: { readonly title: string; readonly rows: readonly (readonly [string, string, number])[]; readonly hot?: string }) {
  return (
    <WallCard title={title}>
      {rows.map(([label, value, share]) => (
        <div key={label} className="relative mt-1 flex justify-between rounded-xs px-[7px] py-[3.5px]">
          <i className={cx("absolute inset-y-0 left-0 rounded-xs", label === hot ? "bg-[#cfe5d8]" : "bg-mist")} style={{ width: `${share}%` }} />
          <span className="relative">{label}</span>
          <em className={cx("relative not-italic", label === hot ? "font-medium text-brand" : "text-mute")}>{value}</em>
        </div>
      ))}
    </WallCard>
  );
}

const CHANNELS = [
  ["LINE", "NT$142K", 100],
  ["Google 搜尋", "NT$98K", 69],
  ["Facebook", "NT$61K", 43],
  ["Instagram", "NT$44K", 31],
  ["電子報", "NT$22K", 16],
] as const;
const REGIONS = [
  ["台北", "38%", 100],
  ["新北", "17%", 45],
  ["台中", "13%", 34],
  ["高雄", "10%", 26],
  ["台南", "7%", 18],
] as const;
const KEYWORDS = [
  ["保溫杯 推薦", "1,240"],
  ["不鏽鋼 便當盒", "860"],
  ["露營 餐具", "530"],
  ["品牌名稱", "410"],
] as const;
const LANDINGS = [
  ["/products/tumbler", "2,180"],
  ["/sale/1111", "1,640"],
  ["/blog/camping-gear", "920"],
] as const;

function Funnel() {
  const steps = [
    ["商品頁", 100, "bg-brand", "↓ 62%"],
    ["加入購物車", 38, "bg-[#6fa48c]", "↓ 45%"],
    ["結帳", 21, "bg-[#9dc3b0]", "↓ 33%"],
    ["完成付款", 14, "bg-[#c3dbcf]", null],
  ] as const;
  return (
    <WallCard title="結帳漏斗">
      {steps.map(([label, share, color, drop], i) => (
        <div key={label}>
          <div className="grid grid-cols-[62px_1fr_28px] items-center gap-1.5">
            <span>{label}</span>
            <i className={cx("block h-[11px] rounded-[3px]", color)} style={{ width: `${share}%` }} />
            <em className="text-right text-mute not-italic">{share}%</em>
          </div>
          {drop ? <div className={cx("py-px pl-[68px] text-9.5", i === 0 ? "font-medium text-down" : "text-faint")}>{drop}</div> : null}
        </div>
      ))}
    </WallCard>
  );
}

function Ask() {
  return (
    <WallCard>
      <div className="ml-auto w-max rounded-[10px_10px_3px_10px] bg-well px-2.5 py-1.5">上週營收為什麼下滑？</div>
      <div className="mt-2 flex gap-2 leading-[18px]">
        <span className="grid size-5 flex-none place-items-center rounded-sm bg-brand text-white">
          <Icon icon={SparklesIcon} size={12} />
        </span>
        <span>
          LINE 訪客少了 <b className="font-medium text-ink">31%</b>，其他渠道持平。
        </span>
      </div>
    </WallCard>
  );
}

function RevenueTrend() {
  return (
    <WallCard
      title={
        <>
          營收趨勢
          <span className="ml-auto flex items-center gap-[5px] text-10 font-normal text-faint">
            <i className="block w-2.5 border-t-2 border-brand" />
            本月
            <i className="ml-1 block w-2.5 border-t-[1.5px] border-dashed border-sand" />
            上月
          </span>
        </>
      }
    >
      <Trend height={64} />
    </WallCard>
  );
}

function Overview({ mascot }: { readonly mascot: boolean }) {
  const kpis = [
    ["不重複訪客", "12,480", "↑ 18%"],
    ["營收", "NT$386K", "↑ 24%"],
    ["付費數", "399", "↑ 35%"],
    ["付費轉換率", "3.2%", "↑ 0.4 pt"],
  ] as const;
  return (
    <div className="relative z-[3]">
      {mascot ? (
        <img src={mascotPeek} alt="" width={360} height={360} loading="lazy" decoding="async" className="pointer-events-none absolute right-4 bottom-[calc(100%-36px)] w-[120px]" />
      ) : null}
      <div className="relative rounded-card border border-line bg-white px-[13px] py-3 text-11.5 text-ink-2 shadow-[0_1px_2px_rgb(28_27_25/0.04),0_10px_24px_-18px_rgb(28_27_25/0.3)]">
        <div className="mb-4 flex items-center gap-1.5 text-12 font-medium whitespace-nowrap">
          流量總覽<span className="rounded-xs bg-well px-1.5 py-px text-10 font-medium text-mute">vs 上月</span>
        </div>
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-[9px]">
          {kpis.map(([label, value, change]) => (
            <div key={label}>
              <small className="block text-10 text-mute-2">{label}</small>
              <b className="block text-16 font-semibold tracking-[-0.02em]">{value}</b>
              <i className="text-10 font-medium text-brand not-italic">{change}</i>
            </div>
          ))}
        </div>
        <Trend height={60} className="mt-2.5" />
      </div>
    </div>
  );
}

function Campaigns() {
  return (
    <Rows
      title="活動成效"
      rows={[
        ["雙11早鳥", "NT$58K", "4.8%"],
        ["LINE 推播 11/2", "NT$31K", "3.9%"],
        ["IG 限動抽獎", "NT$19K", "2.7%"],
      ]}
    />
  );
}

function Saved() {
  return <Rows title="儲存的報表" rows={[["每週渠道營收", "", "↻"], ["雙11 活動追蹤", "", "↻"], ["會員轉換漏斗", "", "↻"]]} />;
}

function Column({ left, top, children }: { readonly left: string; readonly top: number; readonly children: ReactNode }) {
  return (
    <div className="absolute" style={{ left, top: `calc(50% + ${top}px)`, width: SIDE_WIDTH }}>
      {children}
    </div>
  );
}

const SIDE_WIDTH = 214;
const GAP = 16;
const PEEK = 31;
const HERO_MAX = 600;

/* Every card sits relative to the panel's center; the overview fills the width but for a sliver of each neighbor. */
export function CardWall({ variant }: { readonly variant: "sign-in" | "sign-up" }) {
  const signUp = variant === "sign-up";
  return (
    <div
      className="absolute inset-0 bg-[radial-gradient(#e0dcd3_1px,transparent_1px)] bg-size-[16px_16px]"
      style={{ backgroundColor: WALL, ...wallTone(signUp ? 0.5 : 0.32) }}
    >
      <div className="absolute inset-0" style={{ zoom: 1.3, "--hero": `min(100% - ${2 * (PEEK + GAP)}px, ${HERO_MAX}px)` } as CSSProperties}>
        <Column left={`calc(50% - var(--hero) / 2 - ${GAP + SIDE_WIDTH}px)`} top={-600}>
          <Rows title="熱門落地頁" rows={LANDINGS} />
          <Live />
          <Rows title="搜尋關鍵字" rows={KEYWORDS} />
          <Goals />
          <Rows title="熱門落地頁" rows={LANDINGS} />
          <Ask />
          <Bars title="訪客地區" rows={REGIONS} />
          <Funnel />
          <Campaigns />
        </Column>
        <Column left={`calc(50% + var(--hero) / 2 + ${GAP}px)`} top={-560}>
          <Bars title="訪客地區" rows={REGIONS} />
          <Funnel />
          <Campaigns />
          <Rows title="搜尋關鍵字" rows={KEYWORDS} />
          <Goals />
          <Live />
          <Rows title="熱門落地頁" rows={LANDINGS} />
          <Ask />
        </Column>
        <Column left={`calc(50% + var(--hero) / 2 + ${2 * GAP + SIDE_WIDTH}px)`} top={-640}>
          <Funnel />
          <Live />
          <Bars title="渠道營收排行" rows={CHANNELS} hot="Instagram" />
          <Rows title="熱門落地頁" rows={LANDINGS} />
          <Goals />
          <Bars title="訪客地區" rows={REGIONS} />
          <Ask />
          <Campaigns />
        </Column>
        <div className={cx("absolute left-[calc(50%-var(--hero)/2)] w-(--hero)", signUp ? "top-[330px]" : "top-1/2 -translate-y-1/2")}>
          <div className="absolute inset-x-0 bottom-full">
            <Campaigns />
            <Bars title="渠道營收排行" rows={CHANNELS} hot="Instagram" />
            <RevenueTrend />
          </div>
          <Overview mascot={signUp} />
          <div className="absolute inset-x-0 top-full mt-4">
            <Saved />
            <Funnel />
            <Ask />
            <Goals />
          </div>
        </div>
      </div>
      {signUp ? <SignUpPitch /> : null}
    </div>
  );
}

const FEATURES = ["流量與營收總覽、期間比較", "渠道營收排行", "轉換漏斗分析", "AI 數據助理"];

function SignUpPitch() {
  return (
    <>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(241_238_233/0.94)_0,rgb(241_238_233/0.9)_350px,rgb(241_238_233/0.45)_420px,rgb(241_238_233/0)_470px)]" />
      <div className="relative z-[2] px-11 pt-[60px]">
        <span className="inline-flex items-center gap-[7px] rounded-full border border-line-3 bg-white/75 py-1 pr-[11px] pl-[9px] text-12 font-medium text-[#5e5b54]">
          <Icon icon={CheckIcon} size={12} className="text-brand" />
          14 天免費試用
        </span>
        <h2 className="mt-3 text-22 leading-[27px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink-2">3 分鐘，替網站裝上數據分析</h2>
        <p className="mt-2 text-15 leading-normal text-[#5e5b54]">適用於電商 · 品牌 · SaaS 網站</p>
        <div className="mt-5 grid max-w-[552px] grid-cols-2 gap-x-6 gap-y-2.5">
          {FEATURES.map((feature) => (
            <div key={feature} className="flex items-center gap-2.5 text-13.5 text-mute">
              <Icon icon={CheckIcon} size={14} className="text-[#b3b0a8]" />
              {feature}
            </div>
          ))}
          <div className="flex items-center gap-2.5 text-13.5 text-faint">
            <Icon icon={PlusIcon} size={14} strokeWidth={2} className="text-[#b3b0a8]" />
            還有更多…
          </div>
        </div>
      </div>
    </>
  );
}
