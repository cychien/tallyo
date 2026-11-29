import { DEMOS } from "../identity.js";
import { DEMO_EVENTS, type DemoStore, type Device } from "../store.js";
import { BROWSERS } from "./browsers.js";

const LUNAR_NEW_YEAR = ["2025-01-29", "2026-02-17", "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03"];
const DAY = 86_400_000;
const phone = (device: Device) => BROWSERS[device === "android" ? "android" : "iphone"];

/** A Taipei lifestyle shop: LINE, Instagram, Dcard and PTT, 雙11 and member days, priced in NT$. */
export const ZH_TW_STORE: DemoStore = {
  ...DEMOS["zh-TW"],
  seed: "",
  publicKey: "pk_tallyodemo",
  hostname: "demo.gettallyo.com",
  timezone: "Asia/Taipei",
  currency: "TWD",
  utcOffsetHours: 8,
  sessionsPerDay: 2_100,
  orgName: "小森生活",
  siteName: "森森選物",
  goals: [
    { id: "goal_democart", name: "加入購物車", event: DEMO_EVENTS.addToCart },
    { id: "goal_democheckout", name: "開始結帳", event: DEMO_EVENTS.beginCheckout },
    { id: "goal_demosignup", name: "註冊會員", event: DEMO_EVENTS.signUp },
    { id: "goal_demonewsletter", name: "訂閱電子報", event: DEMO_EVENTS.newsletter },
  ],
  pinnedGoals: ["goal_democart", "goal_demosignup"],
  funnels: {
    checkout: { id: "rep_democheckout", name: "下單流程", browse: "瀏覽商品", purchase: "完成付款" },
    journal: { id: "rep_demojournal", name: "從文章到購買", read: "閱讀文章", browse: "瀏覽商品", purchase: "完成付款" },
  },
  products: [
    { slug: "ceramic-mug", category: "kitchen", price: 680, weight: 14, terms: ["陶瓷馬克杯", "手作馬克杯"] },
    { slug: "linen-towel", category: "bath", price: 420, weight: 12, terms: ["亞麻毛巾", "快乾毛巾 推薦"] },
    { slug: "hinoki-soap", category: "bath", price: 280, weight: 11, terms: ["檜木手工皂", "天然手工皂"] },
    { slug: "glass-teapot", category: "kitchen", price: 1_280, weight: 9, terms: ["玻璃茶壺", "耐熱玻璃茶壺"] },
    { slug: "wool-blanket", category: "bedroom", price: 2_480, weight: 8, terms: ["羊毛毯", "保暖毯子 推薦"] },
    { slug: "aroma-stone", category: "bedroom", price: 890, weight: 8, terms: ["擴香石", "擴香石 精油"] },
    { slug: "cast-iron-pan", category: "kitchen", price: 1_680, weight: 7, terms: ["鑄鐵鍋", "鑄鐵平底鍋"] },
    { slug: "olive-board", category: "kitchen", price: 1_180, weight: 6, terms: ["橄欖木砧板", "木頭砧板"] },
    { slug: "cotton-pajamas", category: "bedroom", price: 1_980, weight: 6, terms: ["純棉睡衣", "睡衣 女"] },
    { slug: "bamboo-tray", category: "living", price: 560, weight: 5, terms: ["竹托盤", "托盤 日式"] },
    { slug: "pothos-pot", category: "living", price: 450, weight: 5, terms: ["黃金葛盆栽", "室內盆栽"] },
    { slug: "tea-gift-box", category: "gifts", price: 1_580, weight: 4, terms: ["茶葉禮盒", "伴手禮 茶"] },
    { slug: "brass-lamp", category: "living", price: 3_280, weight: 3, terms: ["黃銅檯燈", "床頭燈"] },
    { slug: "kids-cutlery", category: "kitchen", price: 720, weight: 2, terms: ["兒童餐具", "幼兒學習餐具"] },
  ],
  brandTerms: ["森森選物", "森森選物 評價", "小森生活 選物"],
  collectionTerms: {
    "new-arrivals": ["選物店 新品", "生活選物"],
    kitchen: ["質感廚房用品", "北歐風餐具"],
    bath: ["浴室用品 推薦", "天然沐浴用品"],
    bedroom: ["臥室佈置", "寢具 推薦"],
    living: ["居家佈置 小物", "客廳擺飾"],
    gifts: ["交換禮物 推薦", "質感送禮"],
  },
  journalTerms: {
    "linen-care": ["亞麻 洗滌 保養"],
    "small-apartment-storage": ["小坪數 收納"],
    "gift-guide": ["生日禮物 推薦"],
    "morning-tea": ["玻璃茶壺 泡茶"],
    "plant-care-101": ["室內植物 照顧"],
    "cast-iron-seasoning": ["鑄鐵鍋 開鍋"],
  },
  sources: {
    google: {
      weight: 19,
      intent: 0.9,
      returning: 0.25,
      entry: (r, _day, pages) => ({
        referrer: r.chance(0.35) ? "https://www.google.com.tw/" : "https://www.google.com/",
        query: "",
        landing: r.weighted([[pages.journal(r), 45], [pages.product(r), 40], ["/", 15]]),
        app: null,
      }),
    },
    yahoo: {
      weight: 3,
      intent: 1,
      returning: 0.3,
      entry: (r, _day, pages) => ({ referrer: "https://tw.search.yahoo.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : "/", app: null }),
      withTerm: (entry, r, term) => (r.chance(0.7) ? { ...entry, referrer: `https://tw.search.yahoo.com/search?${new URLSearchParams({ p: term() })}` } : entry),
    },
    bing: {
      weight: 1,
      intent: 1,
      returning: 0.25,
      entry: (r, _day, pages) => ({ referrer: "https://www.bing.com/", query: "", landing: r.chance(0.5) ? pages.journal(r) : pages.product(r), app: null }),
      withTerm: (entry, r, term) => (r.chance(0.5) ? { ...entry, referrer: `https://www.bing.com/search?${new URLSearchParams({ q: term() })}` } : entry),
    },
    googleAds: {
      weight: 6,
      intent: 1.2,
      returning: 0.15,
      entry: (r, day, pages) => {
        const shopping = r.chance(0.55);
        const product = pages.product(r);
        return {
          referrer: "https://www.google.com/",
          query: pages.tagged({ utm_source: "google", utm_medium: "cpc", utm_campaign: shopping ? "shopping_all" : pages.campaignOf(day, "brand_search"), gclid: pages.clickId(r) }),
          landing: shopping ? product : r.chance(0.5) ? "/" : pages.collection(r),
          app: null,
        };
      },
      withTerm: (entry, _r, term) => ({ ...entry, query: `${entry.query}&${new URLSearchParams({ utm_term: term() })}` }),
    },
    igOrganic: {
      weight: 13,
      intent: 1,
      returning: 0.3,
      entry: (r, day, pages) =>
        r.chance(0.5)
          ? { referrer: "https://l.instagram.com/", query: "", landing: "/", app: "instagram" }
          : {
              referrer: "",
              query: pages.tagged({ utm_source: "instagram", utm_medium: "social", utm_campaign: pages.campaignOf(day, r.pick(["bio_link", "story", "reels"])) }),
              landing: r.chance(0.6) ? pages.product(r) : pages.collection(r),
              app: "instagram",
            },
    },
    igPaid: {
      weight: 7,
      intent: 0.95,
      returning: 0.12,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "instagram", utm_medium: "paid_social", utm_campaign: pages.campaignOf(day, r.pick(["always_on", "retargeting", "gift_guide"])), utm_content: r.pick(["carousel", "reel_15s", "story"]), fbclid: pages.clickId(r) }),
        landing: r.chance(0.7) ? pages.product(r) : "/collections/new-arrivals",
        app: "instagram",
      }),
    },
    facebook: {
      weight: 7,
      intent: 0.8,
      returning: 0.3,
      entry: (r, _day, pages) => ({ referrer: r.chance(0.6) ? "https://m.facebook.com/" : "https://l.facebook.com/", query: pages.tagged({ fbclid: pages.clickId(r) }), landing: r.chance(0.5) ? pages.product(r) : pages.journal(r), app: r.chance(0.6) ? "facebook" : null }),
    },
    line: {
      weight: 12,
      intent: 1.8,
      returning: 0.55,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "line", utm_medium: "message", utm_campaign: pages.campaignOf(day, "line_oa_weekly") }),
        landing: r.chance(0.55) ? pages.collection(r) : pages.product(r),
        app: "line",
      }),
    },
    threads: { weight: 3, intent: 0.7, returning: 0.2, entry: (r, _day, pages) => ({ referrer: "https://www.threads.net/", query: "", landing: pages.product(r), app: "instagram" }) },
    dcard: { weight: 4, intent: 0.5, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.dcard.tw/", query: "", landing: r.chance(0.6) ? pages.product(r) : pages.journal(r), app: null }) },
    ptt: { weight: 1, intent: 0.6, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.ptt.cc/", query: "", landing: pages.product(r), app: null }) },
    youtube: { weight: 2, intent: 0.6, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.youtube.com/", query: "", landing: pages.product(r), app: null }) },
    chatgpt: { weight: 1.5, intent: 1.3, returning: 0.1, entry: (r, _day, pages) => ({ referrer: "https://chatgpt.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : pages.journal(r), app: null }) },
    email: {
      weight: 3,
      intent: 2.2,
      returning: 0.75,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "newsletter", utm_medium: "email", utm_campaign: pages.campaignOf(day, `edm_${day.date.slice(0, 7).replace("-", "")}`) }),
        landing: r.chance(0.6) ? pages.collection(r) : pages.product(r),
        app: null,
      }),
    },
    referral: {
      weight: 2,
      intent: 1,
      returning: 0.2,
      entry: (r, _day, pages) => ({ referrer: r.pick(["https://womany.net/", "https://www.pinkoi.com/", "https://www.mobile01.com/", "https://vocus.cc/"]), query: "", landing: pages.product(r), app: null }),
    },
    direct: { weight: 15.5, intent: 1.5, returning: 0.6, entry: (r, _day, pages) => ({ referrer: "", query: "", landing: r.chance(0.7) ? "/" : pages.product(r), app: null }) },
  },
  places: [
    [{ country: "TW", region: "TW-TPE", city: "Taipei" }, 28],
    [{ country: "TW", region: "TW-NWT", city: "New Taipei" }, 18],
    [{ country: "TW", region: "TW-TXG", city: "Taichung" }, 13],
    [{ country: "TW", region: "TW-KHH", city: "Kaohsiung" }, 10],
    [{ country: "TW", region: "TW-TAO", city: "Taoyuan" }, 9],
    [{ country: "TW", region: "TW-TNN", city: "Tainan" }, 6],
    [{ country: "TW", region: "TW-HSZ", city: "Hsinchu" }, 4],
    [{ country: "TW", region: "TW-CHA", city: "Changhua" }, 2],
    [{ country: "TW", region: "TW-ILA", city: "Yilan" }, 1.5],
    [{ country: "TW", region: "TW-KEE", city: "Keelung" }, 1.5],
    [{ country: "HK", region: "", city: "Hong Kong" }, 2],
    [{ country: "MY", region: "MY-14", city: "Kuala Lumpur" }, 1],
    [{ country: "JP", region: "JP-13", city: "Tokyo" }, 1],
    [{ country: "US", region: "US-CA", city: "Los Angeles" }, 1],
    [{ country: "SG", region: "", city: "Singapore" }, 1],
  ],
  devices: [["iphone", 46], ["android", 26], ["mac", 16], ["windows", 12]],
  inApp: {
    instagram: (device) => `${phone(device)} Instagram 356.0.0.30.83`,
    facebook: (device) => `${phone(device)} [FBAN/FBIOS;FBAV/489.0.0.47.106]`,
    line: (device) => `${phone(device)} Line/14.19.1`,
  },
  campaign: ({ month, day, weekday, yyyymm }) => {
    if (month === 11 && day === 11) return { factor: 2.6, name: "double11", boost: { igPaid: 3, line: 2.5, email: 2.5, googleAds: 2 } };
    if (month === 11 && (day === 10 || day === 12)) return { factor: 1.4, name: "double11", boost: { igPaid: 2, line: 1.8, email: 1.5 } };
    if (month === 12 && day === 12) return { factor: 1.8, name: "double12", boost: { igPaid: 2.5, line: 2, email: 2 } };
    if (month === 6 && day === 18) return { factor: 1.4, name: "mid_year_sale", boost: { igPaid: 2, line: 2 } };
    if (day === 15) return { factor: 1.25, name: "member_day", boost: { line: 3, email: 3 } };
    if (weekday === 2 && day <= 7) return { factor: 1.3, name: `new_arrivals_${yyyymm}`, boost: { igOrganic: 2, igPaid: 2.2 } };
    return null;
  },
  seasons: (localDay, { month, day }) => [
    ...(month === 12 && day <= 24 ? [1.15] : []),
    ...LUNAR_NEW_YEAR.flatMap((newYear) => {
      const offset = localDay - Date.parse(`${newYear}T00:00:00Z`) / DAY;
      return offset >= -2 && offset <= 4 ? [0.72] : [];
    }),
  ],
  keenCampaigns: new Set(["double11"]),
  discount: (campaign) => (campaign === "double11" || campaign === "double12" ? 0.85 : campaign === "member_day" ? 0.9 : 1),
  shipping: (total) => (total >= 1_500 ? 0 : 80),
  payments: [["credit_card", 55], ["line_pay", 25], ["atm", 10], ["cod", 10]],
  signUp: (r, at) => (at === "browsing" ? (r.chance(0.6) ? "line" : r.chance(0.6) ? "google" : "email") : r.chance(0.7) ? "line" : "email"),
  orderPrefix: "MS",
};
