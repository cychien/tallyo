import { DEMOS } from "../identity.js";
import { DEMO_EVENTS, type DemoStore, type Device } from "../store.js";
import { BROWSERS } from "./browsers.js";

const SPRING_FESTIVAL = ["2025-01-29", "2026-02-17", "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03"];
const DAY = 86_400_000;
const phone = (device: Device) => BROWSERS[device === "android" ? "android" : "iphone"];

/** A Shanghai lifestyle shop: Baidu, WeChat, Xiaohongshu and Douyin, 618 and 双11, priced in ¥. */
export const ZH_CN_STORE: DemoStore = {
  ...DEMOS["zh-CN"],
  seed: "zh-CN|",
  publicKey: "pk_tallyodemocn",
  hostname: "cn.demo.gettallyo.com",
  timezone: "Asia/Shanghai",
  currency: "CNY",
  utcOffsetHours: 8,
  sessionsPerDay: 2_400,
  orgName: "小森生活",
  siteName: "森森选物",
  goals: [
    { id: "goal_democncart", name: "加入购物车", event: DEMO_EVENTS.addToCart },
    { id: "goal_democncheckout", name: "提交订单", event: DEMO_EVENTS.beginCheckout },
    { id: "goal_democnsignup", name: "注册会员", event: DEMO_EVENTS.signUp },
    { id: "goal_democnnewsletter", name: "订阅上新通知", event: DEMO_EVENTS.newsletter },
  ],
  pinnedGoals: ["goal_democncart", "goal_democnsignup"],
  funnels: {
    checkout: { id: "rep_democncheckout", name: "下单流程", browse: "浏览商品", purchase: "完成支付" },
    journal: { id: "rep_democnjournal", name: "从文章到购买", read: "阅读文章", browse: "浏览商品", purchase: "完成支付" },
  },
  products: [
    { slug: "ceramic-mug", category: "kitchen", price: 128, weight: 14, terms: ["陶瓷马克杯", "手工马克杯"] },
    { slug: "linen-towel", category: "bath", price: 89, weight: 12, terms: ["亚麻毛巾", "速干毛巾 推荐"] },
    { slug: "hinoki-soap", category: "bath", price: 59, weight: 11, terms: ["桧木手工皂", "天然手工皂"] },
    { slug: "glass-teapot", category: "kitchen", price: 268, weight: 9, terms: ["玻璃茶壶", "耐热玻璃茶壶"] },
    { slug: "wool-blanket", category: "bedroom", price: 499, weight: 8, terms: ["羊毛毯", "保暖毯子 推荐"] },
    { slug: "aroma-stone", category: "bedroom", price: 169, weight: 8, terms: ["扩香石", "扩香石 精油"] },
    { slug: "cast-iron-pan", category: "kitchen", price: 359, weight: 7, terms: ["铸铁锅", "铸铁平底锅"] },
    { slug: "olive-board", category: "kitchen", price: 239, weight: 6, terms: ["橄榄木砧板", "实木菜板"] },
    { slug: "cotton-pajamas", category: "bedroom", price: 399, weight: 6, terms: ["纯棉睡衣", "睡衣 女"] },
    { slug: "bamboo-tray", category: "living", price: 99, weight: 5, terms: ["竹托盘", "日式托盘"] },
    { slug: "pothos-pot", category: "living", price: 79, weight: 5, terms: ["绿萝盆栽", "室内绿植"] },
    { slug: "tea-gift-box", category: "gifts", price: 328, weight: 4, terms: ["茶叶礼盒", "送长辈 茶叶"] },
    { slug: "brass-lamp", category: "living", price: 699, weight: 3, terms: ["黄铜台灯", "床头灯"] },
    { slug: "kids-cutlery", category: "kitchen", price: 139, weight: 2, terms: ["儿童餐具", "宝宝学习餐具"] },
  ],
  brandTerms: ["森森选物", "森森选物 怎么样", "小森生活 选物"],
  collectionTerms: {
    "new-arrivals": ["家居好物 新品", "生活好物"],
    kitchen: ["高颜值厨房用品", "北欧风餐具"],
    bath: ["浴室好物 推荐", "天然沐浴用品"],
    bedroom: ["卧室布置", "床品 推荐"],
    living: ["家居装饰 小物", "客厅摆件"],
    gifts: ["送礼 推荐", "高级感礼物"],
  },
  journalTerms: {
    "linen-care": ["亚麻 清洗 保养"],
    "small-apartment-storage": ["小户型 收纳"],
    "gift-guide": ["生日礼物 推荐"],
    "morning-tea": ["玻璃茶壶 泡茶"],
    "plant-care-101": ["室内绿植 养护"],
    "cast-iron-seasoning": ["铸铁锅 开锅"],
  },
  sources: {
    baidu: {
      weight: 18,
      intent: 0.9,
      returning: 0.25,
      entry: (r, _day, pages) => ({ referrer: "https://www.baidu.com/", query: "", landing: r.weighted([[pages.journal(r), 40], [pages.product(r), 45], ["/", 15]]), app: null }),
      withTerm: (entry, r, term) => (r.chance(0.35) ? { ...entry, referrer: `https://www.baidu.com/s?${new URLSearchParams({ wd: term() })}` } : entry),
    },
    bing: {
      weight: 2,
      intent: 1,
      returning: 0.25,
      entry: (r, _day, pages) => ({ referrer: "https://cn.bing.com/", query: "", landing: r.chance(0.5) ? pages.journal(r) : pages.product(r), app: null }),
      withTerm: (entry, r, term) => (r.chance(0.5) ? { ...entry, referrer: `https://cn.bing.com/search?${new URLSearchParams({ q: term() })}` } : entry),
    },
    sogou: { weight: 1, intent: 0.9, returning: 0.2, entry: (r, _day, pages) => ({ referrer: "https://www.sogou.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : "/", app: null }) },
    baiduAds: {
      weight: 6,
      intent: 1.2,
      returning: 0.15,
      entry: (r, day, pages) => {
        const product = r.chance(0.55);
        return {
          referrer: "https://www.baidu.com/",
          query: pages.tagged({ utm_source: "baidu", utm_medium: "cpc", utm_campaign: product ? "product_all" : pages.campaignOf(day, "brand_search") }),
          landing: product ? pages.product(r) : r.chance(0.5) ? "/" : pages.collection(r),
          app: null,
        };
      },
      withTerm: (entry, _r, term) => ({ ...entry, query: `${entry.query}&${new URLSearchParams({ utm_term: term() })}` }),
    },
    xiaohongshu: {
      weight: 14,
      intent: 1.1,
      returning: 0.3,
      entry: (r, day, pages) =>
        r.chance(0.4)
          ? { referrer: "https://www.xiaohongshu.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : "/", app: null }
          : {
              referrer: "",
              query: pages.tagged({ utm_source: "xiaohongshu", utm_medium: "social", utm_campaign: pages.campaignOf(day, r.pick(["note", "profile_link", "kol_review"])) }),
              landing: r.chance(0.6) ? pages.product(r) : pages.collection(r),
              app: null,
            },
    },
    douyinPaid: {
      weight: 7,
      intent: 0.95,
      returning: 0.12,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "douyin", utm_medium: "paid_social", utm_campaign: pages.campaignOf(day, r.pick(["always_on", "retargeting", "gift_guide"])), utm_content: r.pick(["short_video_15s", "live_clip", "image_feed"]) }),
        landing: r.chance(0.7) ? pages.product(r) : "/collections/new-arrivals",
        app: "tiktok",
      }),
    },
    douyin: { weight: 4, intent: 0.6, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.douyin.com/", query: "", landing: pages.product(r), app: null }) },
    wechat: {
      weight: 13,
      intent: 1.8,
      returning: 0.55,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "wechat", utm_medium: "mp", utm_campaign: pages.campaignOf(day, "mp_weekly") }),
        landing: r.chance(0.55) ? pages.collection(r) : pages.product(r),
        app: "wechat",
      }),
    },
    weibo: { weight: 4, intent: 0.7, returning: 0.2, entry: (r, _day, pages) => ({ referrer: "https://weibo.cn/", query: "", landing: pages.product(r), app: null }) },
    zhihu: { weight: 3, intent: 0.8, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.zhihu.com/", query: "", landing: r.chance(0.5) ? pages.product(r) : pages.journal(r), app: null }) },
    bilibili: { weight: 2, intent: 0.6, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.bilibili.com/", query: "", landing: pages.product(r), app: null }) },
    deepseek: { weight: 1.5, intent: 1.3, returning: 0.1, entry: (r, _day, pages) => ({ referrer: "https://chat.deepseek.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : pages.journal(r), app: null }) },
    sms: {
      weight: 2,
      intent: 2,
      returning: 0.75,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "sms", utm_medium: "sms", utm_campaign: pages.campaignOf(day, `sms_${day.date.slice(0, 7).replace("-", "")}`) }),
        landing: r.chance(0.6) ? pages.collection(r) : pages.product(r),
        app: null,
      }),
    },
    referral: {
      weight: 2,
      intent: 1,
      returning: 0.2,
      entry: (r, _day, pages) => ({ referrer: r.pick(["https://www.smzdm.com/", "https://www.douban.com/", "https://sspai.com/"]), query: "", landing: pages.product(r), app: null }),
    },
    direct: { weight: 15, intent: 1.5, returning: 0.6, entry: (r, _day, pages) => ({ referrer: "", query: "", landing: r.chance(0.7) ? "/" : pages.product(r), app: null }) },
  },
  places: [
    [{ country: "CN", region: "CN-SH", city: "Shanghai" }, 20],
    [{ country: "CN", region: "CN-BJ", city: "Beijing" }, 16],
    [{ country: "CN", region: "CN-GD", city: "Shenzhen" }, 12],
    [{ country: "CN", region: "CN-GD", city: "Guangzhou" }, 10],
    [{ country: "CN", region: "CN-ZJ", city: "Hangzhou" }, 9],
    [{ country: "CN", region: "CN-SC", city: "Chengdu" }, 7],
    [{ country: "CN", region: "CN-JS", city: "Nanjing" }, 5],
    [{ country: "CN", region: "CN-JS", city: "Suzhou" }, 4],
    [{ country: "CN", region: "CN-HB", city: "Wuhan" }, 4],
    [{ country: "CN", region: "CN-SN", city: "Xi'an" }, 3],
    [{ country: "CN", region: "CN-CQ", city: "Chongqing" }, 3],
    [{ country: "HK", region: "", city: "Hong Kong" }, 1.5],
    [{ country: "SG", region: "", city: "Singapore" }, 1],
    [{ country: "MY", region: "MY-14", city: "Kuala Lumpur" }, 0.5],
  ],
  devices: [["android", 48], ["iphone", 34], ["windows", 10], ["mac", 8]],
  inApp: {
    wechat: (device) => `${phone(device)} MicroMessenger/8.0.53(0x18003531) NetType/WIFI Language/zh_CN`,
    tiktok: (device) => `${phone(device)} aweme_32.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store`,
  },
  campaign: ({ month, day, weekday, yyyymm }) => {
    if (month === 11 && day === 11) return { factor: 2.8, name: "double11", boost: { douyinPaid: 3, wechat: 2.5, baiduAds: 2, xiaohongshu: 2 } };
    if (month === 11 && (day === 10 || day === 12)) return { factor: 1.4, name: "double11", boost: { douyinPaid: 2, wechat: 1.8, sms: 1.5 } };
    if (month === 6 && day === 18) return { factor: 2.2, name: "618", boost: { douyinPaid: 2.5, wechat: 2, baiduAds: 1.8 } };
    if (month === 6 && (day === 17 || day === 19)) return { factor: 1.3, name: "618", boost: { douyinPaid: 1.8, wechat: 1.5 } };
    if (month === 12 && day === 12) return { factor: 1.6, name: "double12", boost: { douyinPaid: 2, wechat: 2, sms: 2 } };
    if (month === 3 && day === 8) return { factor: 1.3, name: "women_day", boost: { xiaohongshu: 2.2, douyinPaid: 1.8 } };
    if (day === 15) return { factor: 1.2, name: "member_day", boost: { wechat: 3, sms: 3 } };
    if (weekday === 2 && day <= 7) return { factor: 1.3, name: `new_arrivals_${yyyymm}`, boost: { xiaohongshu: 2, douyinPaid: 2 } };
    return null;
  },
  seasons: (localDay, { month, day }) => [
    ...(month === 10 && day <= 7 ? [0.85] : []),
    ...SPRING_FESTIVAL.flatMap((newYear) => {
      const offset = localDay - Date.parse(`${newYear}T00:00:00Z`) / DAY;
      return offset >= -3 && offset <= 6 ? [0.62] : [];
    }),
  ],
  keenCampaigns: new Set(["double11", "618"]),
  discount: (campaign) => (campaign === "double11" || campaign === "618" ? 0.85 : campaign === "double12" ? 0.9 : campaign === "member_day" ? 0.92 : 1),
  shipping: (total) => (total >= 99 ? 0 : 10),
  payments: [["alipay", 48], ["wechat_pay", 44], ["unionpay", 8]],
  signUp: (r, at) => (at === "browsing" ? (r.chance(0.6) ? "wechat" : r.chance(0.6) ? "phone" : "alipay") : r.chance(0.7) ? "wechat" : "phone"),
  orderPrefix: "SS",
};
