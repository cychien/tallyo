import { PlusIcon, SparklesIcon, CheckIcon } from "@hugeicons/core-free-icons";
import { type CSSProperties, type ReactNode, useId } from "react";

import mascotPeek from "../../assets/brand/mascot-peek.webp";
import { Icon } from "../../components/icon.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";

const m = messages({
  "zh-TW": {
    liveNow: "現在線上",
    visitorsUnit: "位訪客",
    goals: "目標轉換",
    paid: "完成付款",
    joined: "加入會員",
    newsletter: "訂閱電子報",
    channel1: "LINE",
    channel2: "Google 搜尋",
    channel3: "Facebook",
    channel4: "Instagram",
    channel5: "電子報",
    channel1Revenue: "NT$142K",
    channel2Revenue: "NT$98K",
    channel3Revenue: "NT$61K",
    channel4Revenue: "NT$44K",
    channel5Revenue: "NT$22K",
    city1: "台北",
    city2: "新北",
    city3: "台中",
    city4: "高雄",
    city5: "台南",
    kw1: "保溫杯 推薦",
    kw2: "不鏽鋼 便當盒",
    kw3: "露營 餐具",
    kw4: "品牌名稱",
    landing1: "/products/tumbler",
    landing2: "/sale/1111",
    landing3: "/blog/camping-gear",
    productPage: "商品頁",
    addToCart: "加入購物車",
    checkout: "結帳",
    checkoutFunnel: "結帳漏斗",
    askQuestion: "上週營收為什麼下滑？",
    askAnswer: "LINE 訪客少了 {percent}，其他渠道持平。",
    revenueTrend: "營收趨勢",
    thisMonth: "本月",
    lastMonth: "上月",
    uniqueVisitors: "不重複訪客",
    revenue: "營收",
    revenueTotal: "NT$386K",
    payments: "付費數",
    paidRate: "付費轉換率",
    trafficOverview: "流量總覽",
    vsLastMonth: "vs 上月",
    campaigns: "活動成效",
    c1: "雙11早鳥",
    c2: "LINE 推播 11/2",
    c3: "IG 限動抽獎",
    c1Revenue: "NT$58K",
    c2Revenue: "NT$31K",
    c3Revenue: "NT$19K",
    saved: "儲存的報表",
    s1: "每週渠道營收",
    s2: "雙11 活動追蹤",
    s3: "會員轉換漏斗",
    landings: "熱門落地頁",
    keywords: "搜尋關鍵字",
    regions: "訪客地區",
    channelRevenue: "渠道營收排行",
    f1: "流量與營收總覽、期間比較",
    f2: "渠道營收排行",
    f3: "轉換漏斗分析",
    f4: "AI 數據助理",
    trial: "免費開始，不用信用卡",
    pitch: "3 分鐘，替網站裝上數據分析",
    fit: "適用於電商 · 品牌 · SaaS 網站",
    more: "還有更多…",
  },
  "zh-CN": {
    liveNow: "当前在线",
    visitorsUnit: "位访客",
    goals: "目标转化",
    paid: "完成付款",
    joined: "注册会员",
    newsletter: "订阅邮件",
    channel1: "微信",
    channel2: "百度搜索",
    channel3: "小红书",
    channel4: "抖音",
    channel5: "邮件",
    channel1Revenue: "¥14.2万",
    channel2Revenue: "¥9.8万",
    channel3Revenue: "¥6.1万",
    channel4Revenue: "¥4.4万",
    channel5Revenue: "¥2.2万",
    city1: "北京",
    city2: "上海",
    city3: "深圳",
    city4: "杭州",
    city5: "广州",
    kw1: "保温杯 推荐",
    kw2: "不锈钢 饭盒",
    kw3: "露营 餐具",
    kw4: "品牌名称",
    landing1: "/products/tumbler",
    landing2: "/sale/1111",
    landing3: "/blog/camping-gear",
    productPage: "商品页",
    addToCart: "加入购物车",
    checkout: "结账",
    checkoutFunnel: "结账漏斗",
    askQuestion: "上周收入为什么下滑？",
    askAnswer: "微信访客少了 {percent}，其他渠道持平。",
    revenueTrend: "收入趋势",
    thisMonth: "本月",
    lastMonth: "上月",
    uniqueVisitors: "独立访客",
    revenue: "收入",
    revenueTotal: "¥38.6万",
    payments: "付费数",
    paidRate: "付费转化率",
    trafficOverview: "流量概览",
    vsLastMonth: "vs 上月",
    campaigns: "活动效果",
    c1: "双11早鸟",
    c2: "公众号推送 11/2",
    c3: "小红书笔记抽奖",
    c1Revenue: "¥5.8万",
    c2Revenue: "¥3.1万",
    c3Revenue: "¥1.9万",
    saved: "已保存报表",
    s1: "每周渠道收入",
    s2: "双11 活动跟踪",
    s3: "会员转化漏斗",
    landings: "热门落地页",
    keywords: "搜索关键词",
    regions: "访客地区",
    channelRevenue: "渠道收入排行",
    f1: "流量与收入概览、期间对比",
    f2: "渠道收入排行",
    f3: "转化漏斗分析",
    f4: "AI 数据助手",
    trial: "免费开始，无需信用卡",
    pitch: "3 分钟，为网站接入数据分析",
    fit: "适用于电商 · 品牌 · SaaS 网站",
    more: "还有更多…",
  },
  en: {
    liveNow: "Online now",
    visitorsUnit: "visitors",
    goals: "Goal conversions",
    paid: "Purchase",
    joined: "Sign-up",
    newsletter: "Newsletter",
    channel1: "Google Search",
    channel2: "Instagram",
    channel3: "Facebook",
    channel4: "TikTok",
    channel5: "Newsletter",
    channel1Revenue: "$14.2K",
    channel2Revenue: "$9.8K",
    channel3Revenue: "$6.1K",
    channel4Revenue: "$4.4K",
    channel5Revenue: "$2.2K",
    city1: "New York",
    city2: "London",
    city3: "Los Angeles",
    city4: "Toronto",
    city5: "Sydney",
    kw1: "best tumbler",
    kw2: "steel lunch box",
    kw3: "camping cookware",
    kw4: "brand name",
    landing1: "/products/tumbler",
    landing2: "/sale/black-friday",
    landing3: "/blog/camping-gear",
    productPage: "Product",
    addToCart: "Add to cart",
    checkout: "Checkout",
    checkoutFunnel: "Checkout funnel",
    askQuestion: "Why did revenue drop last week?",
    askAnswer: "Instagram visitors fell {percent}; other channels held steady.",
    revenueTrend: "Revenue trend",
    thisMonth: "This month",
    lastMonth: "Last month",
    uniqueVisitors: "Unique visitors",
    revenue: "Revenue",
    revenueTotal: "$38.6K",
    payments: "Purchases",
    paidRate: "Purchase rate",
    trafficOverview: "Traffic overview",
    vsLastMonth: "vs last month",
    campaigns: "Campaign results",
    c1: "Black Friday early bird",
    c2: "Email blast 11/2",
    c3: "IG story giveaway",
    c1Revenue: "$5.8K",
    c2Revenue: "$3.1K",
    c3Revenue: "$1.9K",
    saved: "Saved reports",
    s1: "Weekly channel revenue",
    s2: "Black Friday tracking",
    s3: "Sign-up funnel",
    landings: "Top landing pages",
    keywords: "Search keywords",
    regions: "Visitor regions",
    channelRevenue: "Revenue by channel",
    f1: "Traffic and revenue overview, period comparison",
    f2: "Revenue by channel",
    f3: "Conversion funnels",
    f4: "AI data assistant",
    trial: "Free to start, no credit card",
    pitch: "Add analytics to your site in 3 minutes",
    fit: "For e-commerce · brand · SaaS sites",
    more: "And more…",
  },
});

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
          {m("liveNow")}
        </>
      }
    >
      <div className="text-26 font-semibold tracking-[-0.02em]">
        23<small className="ml-[5px] text-11 font-medium tracking-normal text-mute">{m("visitorsUnit")}</small>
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
    <WallCard title={m("goals")}>
      {(
        [
          [m("paid"), "3.2%"],
          [m("joined"), "8.6%"],
          [m("newsletter"), "4.1%"],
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
  [m("channel1"), m("channel1Revenue"), 100],
  [m("channel2"), m("channel2Revenue"), 69],
  [m("channel3"), m("channel3Revenue"), 43],
  [m("channel4"), m("channel4Revenue"), 31],
  [m("channel5"), m("channel5Revenue"), 16],
] as const;
const HOT_CHANNEL = m("channel4");
const REGIONS = [
  [m("city1"), "38%", 100],
  [m("city2"), "17%", 45],
  [m("city3"), "13%", 34],
  [m("city4"), "10%", 26],
  [m("city5"), "7%", 18],
] as const;
const KEYWORDS = [
  [m("kw1"), "1,240"],
  [m("kw2"), "860"],
  [m("kw3"), "530"],
  [m("kw4"), "410"],
] as const;
const LANDINGS = [
  [m("landing1"), "2,180"],
  [m("landing2"), "1,640"],
  [m("landing3"), "920"],
] as const;

function Funnel() {
  const steps = [
    [m("productPage"), 100, "bg-brand", "↓ 62%"],
    [m("addToCart"), 38, "bg-[#6fa48c]", "↓ 45%"],
    [m("checkout"), 21, "bg-[#9dc3b0]", "↓ 33%"],
    [m("paid"), 14, "bg-[#c3dbcf]", null],
  ] as const;
  return (
    <WallCard title={m("checkoutFunnel")}>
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
      <div className="ml-auto w-max rounded-[10px_10px_3px_10px] bg-well px-2.5 py-1.5">{m("askQuestion")}</div>
      <div className="mt-2 flex gap-2 leading-[18px]">
        <span className="grid size-5 flex-none place-items-center rounded-sm bg-brand text-white">
          <Icon icon={SparklesIcon} size={12} />
        </span>
        <span>
          {m.rich("askAnswer", { percent: <b className="font-medium text-ink">31%</b> })}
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
          {m("revenueTrend")}
          <span className="ml-auto flex items-center gap-[5px] text-10 font-normal text-faint">
            <i className="block w-2.5 border-t-2 border-brand" />
            {m("thisMonth")}
            <i className="ml-1 block w-2.5 border-t-[1.5px] border-dashed border-sand" />
            {m("lastMonth")}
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
    [m("uniqueVisitors"), "12,480", "↑ 18%"],
    [m("revenue"), m("revenueTotal"), "↑ 24%"],
    [m("payments"), "399", "↑ 35%"],
    [m("paidRate"), "3.2%", "↑ 0.4 pt"],
  ] as const;
  return (
    <div className="relative z-[3]">
      {mascot ? (
        <img src={mascotPeek} alt="" width={360} height={360} decoding="async" className="pointer-events-none absolute right-4 bottom-[calc(100%-36px)] w-[120px]" />
      ) : null}
      <div className="relative rounded-card border border-line bg-white px-[13px] py-3 text-11.5 text-ink-2 shadow-[0_1px_2px_rgb(28_27_25/0.04),0_10px_24px_-18px_rgb(28_27_25/0.3)]">
        <div className="mb-4 flex items-center gap-1.5 text-12 font-medium whitespace-nowrap">
          {m("trafficOverview")}<span className="rounded-xs bg-well px-1.5 py-px text-10 font-medium text-mute">{m("vsLastMonth")}</span>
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
      title={m("campaigns")}
      rows={[
        [m("c1"), m("c1Revenue"), "4.8%"],
        [m("c2"), m("c2Revenue"), "3.9%"],
        [m("c3"), m("c3Revenue"), "2.7%"],
      ]}
    />
  );
}

function Saved() {
  return <Rows title={m("saved")} rows={[[m("s1"), "", "↻"], [m("s2"), "", "↻"], [m("s3"), "", "↻"]]} />;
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
          <Rows title={m("landings")} rows={LANDINGS} />
          <Live />
          <Rows title={m("keywords")} rows={KEYWORDS} />
          <Goals />
          <Rows title={m("landings")} rows={LANDINGS} />
          <Ask />
          <Bars title={m("regions")} rows={REGIONS} />
          <Funnel />
          <Campaigns />
        </Column>
        <Column left={`calc(50% + var(--hero) / 2 + ${GAP}px)`} top={-560}>
          <Bars title={m("regions")} rows={REGIONS} />
          <Funnel />
          <Campaigns />
          <Rows title={m("keywords")} rows={KEYWORDS} />
          <Goals />
          <Live />
          <Rows title={m("landings")} rows={LANDINGS} />
          <Ask />
        </Column>
        <Column left={`calc(50% + var(--hero) / 2 + ${2 * GAP + SIDE_WIDTH}px)`} top={-640}>
          <Funnel />
          <Live />
          <Bars title={m("channelRevenue")} rows={CHANNELS} hot={HOT_CHANNEL} />
          <Rows title={m("landings")} rows={LANDINGS} />
          <Goals />
          <Bars title={m("regions")} rows={REGIONS} />
          <Ask />
          <Campaigns />
        </Column>
        <div className={cx("absolute left-[calc(50%-var(--hero)/2)] w-(--hero)", signUp ? "top-[330px]" : "top-1/2 -translate-y-1/2")}>
          <div className="absolute inset-x-0 bottom-full">
            <Campaigns />
            <Bars title={m("channelRevenue")} rows={CHANNELS} hot={HOT_CHANNEL} />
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

const FEATURES = [m("f1"), m("f2"), m("f3"), m("f4")];

function SignUpPitch() {
  return (
    <>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(241_238_233/0.94)_0,rgb(241_238_233/0.9)_350px,rgb(241_238_233/0.45)_420px,rgb(241_238_233/0)_470px)]" />
      <div className="relative z-[2] px-11 pt-[60px]">
        <span className="inline-flex items-center gap-[7px] rounded-full border border-line-3 bg-white/75 py-1 pr-[11px] pl-[9px] text-12 font-medium text-[#5e5b54]">
          <Icon icon={CheckIcon} size={12} className="text-brand" />
          {m("trial")}
        </span>
        <h2 className="mt-3 text-22 leading-[27px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink-2">{m("pitch")}</h2>
        <p className="mt-2 text-15 leading-normal text-[#5e5b54]">{m("fit")}</p>
        <div className="mt-5 grid max-w-[552px] grid-cols-2 gap-x-6 gap-y-2.5">
          {FEATURES.map((feature) => (
            <div key={feature} className="flex items-center gap-2.5 text-13.5 text-mute">
              <Icon icon={CheckIcon} size={14} className="text-[#b3b0a8]" />
              {feature}
            </div>
          ))}
          <div className="flex items-center gap-2.5 text-13.5 text-faint">
            <Icon icon={PlusIcon} size={14} strokeWidth={2} className="text-[#b3b0a8]" />
            {m("more")}
          </div>
        </div>
      </div>
    </>
  );
}
