import { DEMO_STORES, type DemoStore } from "../demo/traffic.js";

/**
 * The account a preview signs its reviewer in as (/__preview/sign-in). It exists only in a
 * preview's seed, whose data is public by design (D5), so its password is no secret.
 */
export const REVIEWER = {
  name: "Preview Reviewer",
  email: "reviewer@example.com",
  password: "ledger-harbor-4417",
} as const;

const EN_STORE = DEMO_STORES.en;
const renamed = (id: string) => id.replace(/demoen/, "preview");

/**
 * The reviewer's org and site: the English demo store's shop, goals and funnels under ids of its
 * own, with a quieter day so the seed writes its traffic in seconds.
 */
export const REVIEW_STORE: DemoStore = {
  ...EN_STORE,
  orgId: "org_preview",
  siteId: "site_preview",
  chId: 1_900_000_000,
  seed: "preview|",
  publicKey: "pk_preview",
  hostname: "shop.example.com",
  sessionsPerDay: 240,
  goals: EN_STORE.goals.map((goal) => ({ ...goal, id: renamed(goal.id) })),
  pinnedGoals: EN_STORE.pinnedGoals.map(renamed),
  funnels: {
    checkout: { ...EN_STORE.funnels.checkout, id: renamed(EN_STORE.funnels.checkout.id) },
    journal: { ...EN_STORE.funnels.journal, id: renamed(EN_STORE.funnels.journal.id) },
  },
};
