import { ArrowRight02Icon, Building03Icon, MoreVerticalIcon } from "@hugeicons/core-free-icons";
import { useActionMutation } from "@parlor/client/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";

import { Icon } from "../../components/icon.js";
import { SplitHeading, SplitLayout } from "../../components/split-layout.js";
import { Button } from "../../components/ui/button.js";
import { Field, Input } from "../../components/ui/field.js";
import { Notice } from "../../components/ui/feedback.js";
import { chinese, locale, messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { errorMessage } from "../../lib/format.js";
import { setActiveOrg } from "../../org.js";
import { ArtCard, ArtSection, ArtStage, Glass, GridArt, PreviewRow } from "./art.js";
import { OnboardingFooter, StepDots } from "./steps.js";

const m = messages({
  "zh-TW": {
    welcome: "歡迎使用 Tallyo",
    welcomeBody: "建立組織，和團隊一起看數據。",
    name: "組織名稱",
    nameHint: "通常是公司或品牌名稱，之後隨時可以改。",
    namePlaceholder: "例如：好物生活",
    create: "建立組織",
    joinLine1: "要加入同事的組織？請對方寄邀請給你，",
    joinLine2: "點信裡的連結就能直接加入。",
    yourOrg: "你的組織",
    orgSummary: "組織 · 3 個網站 · 4 位成員",
    sites: "網站",
    members: "成員",
  },
  "zh-CN": {
    welcome: "欢迎使用 Tallyo",
    welcomeBody: "创建组织，和团队一起看数据。",
    name: "组织名称",
    nameHint: "通常是公司或品牌名称，之后可以随时修改。",
    namePlaceholder: "例如：好物生活",
    create: "创建组织",
    joinLine1: "要加入同事的组织？请对方给你发送邀请，",
    joinLine2: "点击邮件里的链接即可直接加入。",
    yourOrg: "你的组织",
    orgSummary: "组织 · 3 个网站 · 4 位成员",
    sites: "网站",
    members: "成员",
  },
  en: {
    welcome: "Welcome to Tallyo",
    welcomeBody: "Create an organization to explore your numbers with your team.",
    name: "Organization name",
    nameHint: "Usually your company or brand name. You can change it anytime.",
    namePlaceholder: "e.g. Goodthings",
    create: "Create organization",
    joinLine1: "Joining a coworker's organization? Ask them to send you an invitation,",
    joinLine2: "then click the link in the email to join.",
    yourOrg: "Your organization",
    orgSummary: "Organization · 3 sites · 4 members",
    sites: "Sites",
    members: "Members",
  },
});

/**
 * Onboarding step 1, shown by the org gate to someone in no organization yet. `onCreatingChange`
 * keeps the gate on this page from the submit until the next page has opened.
 */
export function CreateOrgPage({ onCreatingChange }: { readonly onCreatingChange: (creating: boolean) => void }) {
  const [name, setName] = useState("");
  const create = useActionMutation("createOrg");
  const navigate = useNavigate();
  const { domain } = useSearch({ strict: false }) as { readonly domain?: string };

  return (
    <SplitLayout art={<OrgPreview />} legal={false} footer={<OnboardingFooter />}>
      <StepDots step={1} total={3} />
      <SplitHeading title={m("welcome")}>{m("welcomeBody")}</SplitHeading>
      <form
        className="mt-7"
        onSubmit={(event) => {
          event.preventDefault();
          onCreatingChange(true);
          create.mutate(
            { name: name.trim() },
            {
              onSuccess: async (org) => {
                setActiveOrg(org.id);
                await navigate({ to: "/onboarding/site", search: domain ? { domain } : {} });
                onCreatingChange(false);
              },
              onError: () => onCreatingChange(false),
            },
          );
        }}
      >
        <Field label={m("name")} htmlFor="org-name" hint={m("nameHint")}>
          <Input id="org-name" size="lg" value={name} onChange={(event) => setName(event.target.value)} placeholder={m("namePlaceholder")} maxLength={80} required autoFocus />
        </Field>
        {create.error ? (
          <Notice tone="error" className="mt-[18px]">
            {errorMessage(create.error)}
          </Notice>
        ) : null}
        <Button type="submit" variant="primary" size="lg" iconEnd={ArrowRight02Icon} disabled={name.trim() === ""} loading={create.isPending || create.isSuccess} className="mt-6 w-full">
          {m("create")}
        </Button>
      </form>
      <p className="mt-5 text-center text-12.5 leading-[20px] text-mute-2">
        {m("joinLine1")}
        {chinese ? <br /> : " "}
        {m("joinLine2")}
      </p>
    </SplitLayout>
  );
}

const ZH_SAMPLE_SITES = [
  { initial: "好", tone: "bg-tone-green-bg text-tone-green-fg", name: "好物生活官網", domain: "haowu.tw", visits: "3,420", spark: "1,14 8,12 15,13 22,9 29,10 36,6 43,7 51,3" },
  { initial: "11", tone: "bg-tone-orange-bg text-tone-orange-fg", name: "雙11 活動頁", domain: "1111.haowu.tw", visits: "1,904", spark: "1,16 8,15 15,15 22,13 29,11 36,8 43,5 51,2" },
  { initial: "誌", tone: "bg-tone-slate-bg text-tone-slate-fg", name: "好物誌部落格", domain: "blog.haowu.tw", visits: "862", spark: "1,9 8,11 15,8 22,10 29,7 36,9 43,6 51,8" },
] as const;

const EN_SAMPLE_SITES = [
  { initial: "G", tone: "bg-tone-green-bg text-tone-green-fg", name: "Goodthings Store", domain: "goodthings.co", visits: "3,420", spark: "1,14 8,12 15,13 22,9 29,10 36,6 43,7 51,3" },
  { initial: "BF", tone: "bg-tone-orange-bg text-tone-orange-fg", name: "Black Friday page", domain: "sale.goodthings.co", visits: "1,904", spark: "1,16 8,15 15,15 22,13 29,11 36,8 43,5 51,2" },
  { initial: "J", tone: "bg-tone-slate-bg text-tone-slate-fg", name: "Goodthings Journal", domain: "blog.goodthings.co", visits: "862", spark: "1,9 8,11 15,8 22,10 29,7 36,9 43,6 51,8" },
] as const;

const CN_SAMPLE_SITES = [
  { initial: "好", tone: "bg-tone-green-bg text-tone-green-fg", name: "好物生活官网", domain: "haowu.cn", visits: "3,420", spark: "1,14 8,12 15,13 22,9 29,10 36,6 43,7 51,3" },
  { initial: "11", tone: "bg-tone-orange-bg text-tone-orange-fg", name: "双11 活动页", domain: "1111.haowu.cn", visits: "1,904", spark: "1,16 8,15 15,15 22,13 29,11 36,8 43,5 51,2" },
  { initial: "志", tone: "bg-tone-slate-bg text-tone-slate-fg", name: "好物志博客", domain: "blog.haowu.cn", visits: "862", spark: "1,9 8,11 15,8 22,10 29,7 36,9 43,6 51,8" },
] as const;

const SAMPLE_SITES = { "zh-TW": ZH_SAMPLE_SITES, "zh-CN": CN_SAMPLE_SITES, en: EN_SAMPLE_SITES }[locale];

const ZH_SAMPLE_MEMBERS = [
  { initial: "陳", tone: "bg-[#faedd9] text-[#9a7448]", name: "陳小明 (你)", email: "ming@haowu.tw", role: "擁有者", owner: true },
  { initial: "林", tone: "bg-tone-green-bg text-tone-green-fg", name: "林佳穎", email: "jiaying@haowu.tw", role: "管理員", owner: false },
  { initial: "王", tone: "bg-tone-slate-bg text-tone-slate-fg", name: "王志豪", email: "jhihhao@haowu.tw", role: "檢視者", owner: false },
  { initial: "張", tone: "bg-tone-clay-bg text-tone-clay-fg", name: "張雅婷", email: "yating@agency.tw", role: "檢視者", owner: false },
] as const;

const EN_SAMPLE_MEMBERS = [
  { initial: "A", tone: "bg-[#faedd9] text-[#9a7448]", name: "Alex Morgan (you)", email: "alex@goodthings.co", role: "Owner", owner: true },
  { initial: "J", tone: "bg-tone-green-bg text-tone-green-fg", name: "Jamie Rivera", email: "jamie@goodthings.co", role: "Admin", owner: false },
  { initial: "S", tone: "bg-tone-slate-bg text-tone-slate-fg", name: "Sam Patel", email: "sam@goodthings.co", role: "Viewer", owner: false },
  { initial: "T", tone: "bg-tone-clay-bg text-tone-clay-fg", name: "Taylor Brooks", email: "taylor@agency.co", role: "Viewer", owner: false },
] as const;

const CN_SAMPLE_MEMBERS = [
  { initial: "陈", tone: "bg-[#faedd9] text-[#9a7448]", name: "陈晓明（你）", email: "xiaoming@haowu.cn", role: "所有者", owner: true },
  { initial: "林", tone: "bg-tone-green-bg text-tone-green-fg", name: "林佳怡", email: "jiayi@haowu.cn", role: "管理员", owner: false },
  { initial: "王", tone: "bg-tone-slate-bg text-tone-slate-fg", name: "王志豪", email: "zhihao@haowu.cn", role: "查看者", owner: false },
  { initial: "张", tone: "bg-tone-clay-bg text-tone-clay-fg", name: "张雅婷", email: "yating@agency.cn", role: "查看者", owner: false },
] as const;

const SAMPLE_MEMBERS = { "zh-TW": ZH_SAMPLE_MEMBERS, "zh-CN": CN_SAMPLE_MEMBERS, en: EN_SAMPLE_MEMBERS }[locale];

/** What an organization holds, as an illustration; like the sites and members under it, the name stays a placeholder. */
function OrgPreview() {
  return (
    <GridArt>
      <ArtStage width={452}>
        <Glass>
          <ArtCard className="flex items-center gap-3 py-3.5 pr-3.5 pl-4">
            <span className="grid size-[38px] flex-none place-items-center rounded-[11px] btn-primary-fill text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.15)]">
              <Icon icon={Building03Icon} size={19} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <b className="block truncate text-15 font-medium tracking-[-0.01em]">{m("yourOrg")}</b>
              <small className="mt-px block text-12 text-mute-2">{m("orgSummary")}</small>
            </div>
            <Icon icon={MoreVerticalIcon} className="ml-auto text-[#b3b0a8]" />
          </ArtCard>
          <ArtCard className="mt-1.5">
            <ArtSection label={m("sites")} count={3} />
            {SAMPLE_SITES.map((site) => (
              <PreviewRow key={site.name} lead={<span className={cx("grid size-7 flex-none place-items-center rounded-md text-12 font-medium shadow-[inset_0_0_0_1px_rgb(28_27_25/0.05)]", site.tone)}>{site.initial}</span>} name={site.name} sub={site.domain}>
                <svg viewBox="0 0 52 18" className="h-[18px] w-[52px]">
                  <polyline points={site.spark} fill="none" stroke="var(--color-brand)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="min-w-10 text-right text-12 font-medium text-ink-2">{site.visits}</span>
              </PreviewRow>
            ))}
          </ArtCard>
          <ArtCard className="mt-1.5">
            <ArtSection label={m("members")} count={4} />
            {SAMPLE_MEMBERS.map((member) => (
              <PreviewRow
                key={member.name}
                lead={<span className={cx("grid size-7 flex-none place-items-center rounded-full text-11.5 font-medium shadow-[0_0_0_2px_#fff,0_0_0_3px_rgb(28_27_25/0.06)]", member.tone)}>{member.initial}</span>}
                name={member.name}
                sub={member.email}
              >
                <span className={cx("rounded-sm px-2 py-0.5 text-11 font-medium", member.owner ? "bg-mist text-brand" : "bg-well text-mute")}>{member.role}</span>
              </PreviewRow>
            ))}
          </ArtCard>
        </Glass>
      </ArtStage>
    </GridArt>
  );
}
