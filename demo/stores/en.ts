import { DEMOS } from "../identity.js";
import { DEMO_EVENTS, type DemoStore, type Device } from "../store.js";
import { BROWSERS } from "./browsers.js";

const phone = (device: Device) => BROWSERS[device === "android" ? "android" : "iphone"];

/** A New York home goods shop: Google, Instagram, TikTok and Pinterest, Black Friday and Cyber Monday, priced in US$. */
export const EN_STORE: DemoStore = {
  ...DEMOS.en,
  seed: "en|",
  publicKey: "pk_tallyodemoen",
  hostname: "en.demo.gettallyo.com",
  timezone: "America/New_York",
  currency: "USD",
  utcOffsetHours: -5,
  sessionsPerDay: 1_900,
  orgName: "Mori Living",
  siteName: "Mori Goods",
  goals: [
    { id: "goal_demoencart", name: "Add to cart", event: DEMO_EVENTS.addToCart },
    { id: "goal_demoencheckout", name: "Begin checkout", event: DEMO_EVENTS.beginCheckout },
    { id: "goal_demoensignup", name: "Create account", event: DEMO_EVENTS.signUp },
    { id: "goal_demoennewsletter", name: "Newsletter signup", event: DEMO_EVENTS.newsletter },
  ],
  pinnedGoals: ["goal_demoencart", "goal_demoensignup"],
  funnels: {
    checkout: { id: "rep_demoencheckout", name: "Checkout flow", browse: "View a product", purchase: "Purchase" },
    journal: { id: "rep_demoenjournal", name: "From article to purchase", read: "Read an article", browse: "View a product", purchase: "Purchase" },
  },
  products: [
    { slug: "ceramic-mug", category: "kitchen", price: 28, weight: 14, terms: ["handmade ceramic mug", "stoneware coffee mug"] },
    { slug: "linen-towel", category: "bath", price: 22, weight: 12, terms: ["linen towel", "quick dry bath towel"] },
    { slug: "hinoki-soap", category: "bath", price: 12, weight: 11, terms: ["hinoki soap", "natural bar soap"] },
    { slug: "glass-teapot", category: "kitchen", price: 48, weight: 9, terms: ["glass teapot", "heat resistant glass teapot"] },
    { slug: "wool-blanket", category: "bedroom", price: 89, weight: 8, terms: ["wool throw blanket", "warm blanket for bed"] },
    { slug: "aroma-stone", category: "bedroom", price: 34, weight: 8, terms: ["aroma stone diffuser", "essential oil stone"] },
    { slug: "cast-iron-pan", category: "kitchen", price: 64, weight: 7, terms: ["cast iron skillet", "cast iron pan"] },
    { slug: "olive-board", category: "kitchen", price: 45, weight: 6, terms: ["olive wood cutting board", "wooden cutting board"] },
    { slug: "cotton-pajamas", category: "bedroom", price: 72, weight: 6, terms: ["organic cotton pajamas", "pajama set women"] },
    { slug: "bamboo-tray", category: "living", price: 24, weight: 5, terms: ["bamboo serving tray", "japanese tray"] },
    { slug: "pothos-pot", category: "living", price: 19, weight: 5, terms: ["pothos plant", "indoor plant pot"] },
    { slug: "tea-gift-box", category: "gifts", price: 56, weight: 4, terms: ["tea gift set", "tea gift box"] },
    { slug: "brass-lamp", category: "living", price: 129, weight: 3, terms: ["brass table lamp", "bedside lamp"] },
    { slug: "kids-cutlery", category: "kitchen", price: 26, weight: 2, terms: ["kids cutlery set", "toddler utensils"] },
  ],
  brandTerms: ["mori goods", "mori goods reviews", "mori living store"],
  collectionTerms: {
    "new-arrivals": ["new home goods", "curated home store"],
    kitchen: ["minimalist kitchenware", "scandinavian dinnerware"],
    bath: ["bathroom essentials", "natural bath products"],
    bedroom: ["bedroom decor ideas", "best bedding"],
    living: ["living room decor", "home decor accents"],
    gifts: ["housewarming gift ideas", "thoughtful gifts"],
  },
  journalTerms: {
    "linen-care": ["how to wash linen"],
    "small-apartment-storage": ["small apartment storage ideas"],
    "gift-guide": ["birthday gift ideas"],
    "morning-tea": ["how to use a glass teapot"],
    "plant-care-101": ["indoor plant care"],
    "cast-iron-seasoning": ["how to season cast iron"],
  },
  sources: {
    google: {
      weight: 24,
      intent: 0.9,
      returning: 0.25,
      entry: (r, _day, pages) => ({ referrer: "https://www.google.com/", query: "", landing: r.weighted([[pages.journal(r), 45], [pages.product(r), 40], ["/", 15]]), app: null }),
    },
    bing: {
      weight: 3,
      intent: 1,
      returning: 0.25,
      entry: (r, _day, pages) => ({ referrer: "https://www.bing.com/", query: "", landing: r.chance(0.5) ? pages.journal(r) : pages.product(r), app: null }),
      withTerm: (entry, r, term) => (r.chance(0.5) ? { ...entry, referrer: `https://www.bing.com/search?${new URLSearchParams({ q: term() })}` } : entry),
    },
    duckduckgo: { weight: 1.5, intent: 1, returning: 0.25, entry: (r, _day, pages) => ({ referrer: "https://duckduckgo.com/", query: "", landing: r.chance(0.5) ? pages.product(r) : "/", app: null }) },
    googleAds: {
      weight: 7,
      intent: 1.2,
      returning: 0.15,
      entry: (r, day, pages) => {
        const shopping = r.chance(0.6);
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
      weight: 10,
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
      weight: 6,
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
      weight: 6,
      intent: 0.8,
      returning: 0.3,
      entry: (r, _day, pages) => ({ referrer: r.chance(0.6) ? "https://m.facebook.com/" : "https://l.facebook.com/", query: pages.tagged({ fbclid: pages.clickId(r) }), landing: r.chance(0.5) ? pages.product(r) : pages.journal(r), app: r.chance(0.6) ? "facebook" : null }),
    },
    tiktok: {
      weight: 6,
      intent: 0.85,
      returning: 0.15,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "tiktok", utm_medium: r.chance(0.5) ? "paid_social" : "social", utm_campaign: pages.campaignOf(day, r.pick(["creator_review", "always_on", "unboxing"])) }),
        landing: r.chance(0.75) ? pages.product(r) : "/collections/new-arrivals",
        app: "tiktok",
      }),
    },
    pinterest: { weight: 4, intent: 0.8, returning: 0.2, entry: (r, _day, pages) => ({ referrer: "https://www.pinterest.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : pages.journal(r), app: null }) },
    reddit: { weight: 2.5, intent: 0.6, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.reddit.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : pages.journal(r), app: null }) },
    youtube: { weight: 2, intent: 0.6, returning: 0.15, entry: (r, _day, pages) => ({ referrer: "https://www.youtube.com/", query: "", landing: pages.product(r), app: null }) },
    chatgpt: { weight: 2.5, intent: 1.3, returning: 0.1, entry: (r, _day, pages) => ({ referrer: "https://chatgpt.com/", query: "", landing: r.chance(0.6) ? pages.product(r) : pages.journal(r), app: null }) },
    perplexity: { weight: 1, intent: 1.3, returning: 0.1, entry: (r, _day, pages) => ({ referrer: "https://www.perplexity.ai/", query: "", landing: pages.product(r), app: null }) },
    email: {
      weight: 5,
      intent: 2.2,
      returning: 0.75,
      entry: (r, day, pages) => ({
        referrer: "",
        query: pages.tagged({ utm_source: "newsletter", utm_medium: "email", utm_campaign: pages.campaignOf(day, `newsletter_${day.date.slice(0, 7).replace("-", "")}`) }),
        landing: r.chance(0.6) ? pages.collection(r) : pages.product(r),
        app: null,
      }),
    },
    referral: {
      weight: 2,
      intent: 1,
      returning: 0.2,
      entry: (r, _day, pages) => ({ referrer: r.pick(["https://www.apartmenttherapy.com/", "https://www.thespruce.com/", "https://www.nytimes.com/wirecutter/"]), query: "", landing: pages.product(r), app: null }),
    },
    direct: { weight: 15, intent: 1.5, returning: 0.6, entry: (r, _day, pages) => ({ referrer: "", query: "", landing: r.chance(0.7) ? "/" : pages.product(r), app: null }) },
  },
  places: [
    [{ country: "US", region: "US-NY", city: "New York" }, 14],
    [{ country: "US", region: "US-CA", city: "Los Angeles" }, 10],
    [{ country: "US", region: "US-IL", city: "Chicago" }, 6],
    [{ country: "US", region: "US-CA", city: "San Francisco" }, 5],
    [{ country: "US", region: "US-WA", city: "Seattle" }, 4],
    [{ country: "US", region: "US-TX", city: "Austin" }, 4],
    [{ country: "US", region: "US-MA", city: "Boston" }, 3],
    [{ country: "US", region: "US-FL", city: "Miami" }, 3],
    [{ country: "US", region: "US-CO", city: "Denver" }, 2.5],
    [{ country: "US", region: "US-OR", city: "Portland" }, 2.5],
    [{ country: "CA", region: "CA-ON", city: "Toronto" }, 4],
    [{ country: "CA", region: "CA-BC", city: "Vancouver" }, 2],
    [{ country: "GB", region: "GB-ENG", city: "London" }, 4],
    [{ country: "AU", region: "AU-NSW", city: "Sydney" }, 2],
    [{ country: "AU", region: "AU-VIC", city: "Melbourne" }, 1.5],
  ],
  devices: [["iphone", 44], ["mac", 22], ["android", 18], ["windows", 16]],
  inApp: {
    instagram: (device) => `${phone(device)} Instagram 356.0.0.30.83`,
    facebook: (device) => `${phone(device)} [FBAN/FBIOS;FBAV/489.0.0.47.106]`,
    tiktok: (device) => `${phone(device)} musical_ly_37.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store`,
  },
  campaign: ({ month, day, weekday, yyyymm }) => {
    if (month === 11 && weekday === 5 && day >= 23 && day <= 29) return { factor: 2.8, name: "black_friday", boost: { igPaid: 3, email: 3, googleAds: 2.2, tiktok: 2 } };
    if (month === 11 && (weekday === 6 || weekday === 0) && day >= 24) return { factor: 1.6, name: "black_friday", boost: { igPaid: 2, email: 2, tiktok: 1.6 } };
    if (weekday === 1 && ((month === 11 && day >= 26) || (month === 12 && day <= 2))) return { factor: 2, name: "cyber_monday", boost: { email: 3, googleAds: 2, igPaid: 1.8 } };
    if (month === 5 && weekday !== 0 && day >= 4 && day <= 13) return { factor: 1.25, name: "mothers_day", boost: { igPaid: 2, email: 2, pinterest: 1.6 } };
    if (month === 7 && day >= 14 && day <= 16) return { factor: 1.3, name: "summer_sale", boost: { email: 2.5, googleAds: 1.6 } };
    if (weekday === 2 && day <= 7) return { factor: 1.3, name: `new_arrivals_${yyyymm}`, boost: { igOrganic: 2, igPaid: 2.2, tiktok: 1.8 } };
    return null;
  },
  seasons: (_localDay, { month, day }) => [
    ...(month === 12 && day <= 22 ? [1.2] : []),
    ...(month === 12 && day === 25 ? [0.6] : []),
    ...(month === 1 && day === 1 ? [0.75] : []),
    ...(month === 7 && day === 4 ? [0.85] : []),
  ],
  keenCampaigns: new Set(["black_friday", "cyber_monday"]),
  discount: (campaign) => (campaign === "black_friday" ? 0.75 : campaign === "cyber_monday" ? 0.8 : campaign === "summer_sale" ? 0.85 : campaign === "mothers_day" ? 0.9 : 1),
  shipping: (total) => (total >= 75 ? 0 : 6.95),
  payments: [["card", 58], ["paypal", 18], ["apple_pay", 16], ["shop_pay", 8]],
  signUp: (r, at) => (at === "browsing" ? (r.chance(0.5) ? "google" : r.chance(0.5) ? "apple" : "email") : r.chance(0.6) ? "email" : "google"),
  orderPrefix: "MG",
};
