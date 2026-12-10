import { ArrowRight02Icon, Copy01Icon, Mail01Icon, AiMagicIcon, CheckIcon } from "@hugeicons/core-free-icons";
import { ensureActionQueryData, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Icon } from "../../components/icon.js";
import { SplitHeading, SplitLayout } from "../../components/split-layout.js";
import { Button } from "../../components/ui/button.js";
import { Notice, useCopy } from "../../components/ui/feedback.js";
import { Snippet } from "../../components/ui/snippet.js";
import { redirectIfLocked } from "../../features/billing/lock.js";
import { engineerEmail, installPrompt, visitSummary } from "../../features/onboarding/install.js";
import { InstallArt } from "../../features/onboarding/install-art.js";
import { OnboardingFooter, StepDots } from "../../features/onboarding/steps.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { PREVIEW, previewOff } from "../../lib/preview.js";

const m = messages({
  "zh-TW": {
    title: "安裝追蹤碼",
    pasteInto: "貼到 {domain} 每一頁的 {head} 裡就完成了。",
    firstVisitor: "偵測到第一位訪客！",
    firstEvent: "收到第一個事件！",
    waiting: "等待第一位訪客…",
    goNow: "馬上前往總覽",
    copied: "已複製",
    copySnippet: "複製安裝碼",
    promptCopied: "已複製 prompt",
    copyPrompt: "複製 prompt 給 AI",
    emailCopied: "信件內容已複製",
    emailEngineer: "寄給工程師",
    collecting: "已經在收集數據了。",
    later: "晚點再裝？",
    toOverview: "前往總覽 →",
    peek: "先進總覽看看 →",
    entering: "正在進入總覽",
  },
  "zh-CN": {
    title: "安装跟踪代码",
    pasteInto: "粘贴到 {domain} 每个页面的 {head} 中即可。",
    firstVisitor: "检测到第一位访客！",
    firstEvent: "收到第一个事件！",
    waiting: "等待第一位访客…",
    goNow: "立即前往概览",
    copied: "已复制",
    copySnippet: "复制安装代码",
    promptCopied: "已复制 prompt",
    copyPrompt: "复制给 AI 的 prompt",
    emailCopied: "邮件内容已复制",
    emailEngineer: "发给工程师",
    collecting: "已经在采集数据了。",
    later: "稍后再安装？",
    toOverview: "前往概览 →",
    peek: "先去概览看看 →",
    entering: "正在进入概览",
  },
  en: {
    title: "Install the snippet",
    pasteInto: "Paste it into the {head} of every page on {domain} and you're done.",
    firstVisitor: "First visitor detected!",
    firstEvent: "First event received!",
    waiting: "Waiting for the first visitor…",
    goNow: "Go to the overview now",
    copied: "Copied",
    copySnippet: "Copy snippet",
    promptCopied: "Prompt copied",
    copyPrompt: "Copy AI prompt",
    emailCopied: "Email copied",
    emailEngineer: "Send to a developer",
    collecting: "Already collecting data. ",
    later: "Install it later? ",
    toOverview: "Go to the overview →",
    peek: "Look around the overview first →",
    entering: "Opening the overview",
  },
});

export const Route = createFileRoute("/_org/sites/$siteId/install")({
  staticData: {
    description:
      "Install a site's tracking snippet: copy it, copy a prompt for a coding agent, or email it to an engineer. " +
      "Checks every few seconds for the first event; once one arrives it shows where the first visit came from and opens the site's overview.",
  },
  beforeLoad: ({ context }) => redirectIfLocked(context),
  loader: ({ context, params }) =>
    Promise.all([ensureActionQueryData(context, "getSite", { siteId: params.siteId }), ensureActionQueryData(context, "listSites", {})]).catch(routeActionErrors()),
  component: Install,
});

const POLL_MS = 3000;
const ADVANCE_MS = 2600;

function Install() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: sites } = useActionSuspenseQuery("listSites", {});
  const activity = useActionQuery("getSiteActivity", { siteId }, { refetchInterval: (query) => (query.state.data?.lastEventAt ? false : POLL_MS) });
  const navigate = useNavigate();
  const snippetCopy = useCopy();
  const promptCopy = useCopy();
  const emailCopy = useCopy(5000);
  const detected = Boolean(activity.data?.lastEventAt);
  const arrived = useArrival(activity.data ? detected : null);
  const first = sites.length <= 1;
  const snippet = site.install.snippet;
  const email = engineerEmail(site.domain, snippet);
  const openOverview = () => void navigate({ to: "/sites/$siteId", params: { siteId } });

  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => void navigate({ to: "/sites/$siteId", params: { siteId } }), ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [arrived, navigate, siteId]);

  return (
    <SplitLayout art={<InstallArt siteName={site.name} domain={site.domain} snippet={snippet} />} legal={false} footer={<OnboardingFooter />}>
      <StepDots step={first ? 3 : 2} total={first ? 3 : 2} />
      <SplitHeading title={m("title")}>
        {m.rich("pasteInto", { domain: site.domain, head: <code className="rounded-xs bg-line-2 px-[5px] py-px font-mono text-12.5 text-ink-2">&lt;head&gt;</code> })}
      </SplitHeading>
      <div className="mt-6 overflow-hidden rounded-xl border border-line-3 bg-white sm:-mx-10">
        <pre className="overflow-x-auto px-[18px] py-4 font-mono text-12.5 leading-[22px] whitespace-pre text-ink-2">
          <Snippet html={snippet} breakBefore={["data-site"]} emphasize={["data-site"]} />
        </pre>
        <div role="status" className={cx("flex items-center gap-2.5 border-t px-3.5 py-2.5 text-12.5", detected ? "border-[#dcebe2] bg-[#f3f8f5] text-[#5e7a6e]" : "border-line-2 bg-sunk text-mute-2")}>
          {detected ? (
            <>
              <span className="grid size-5 flex-none place-items-center rounded-full bg-brand text-white">
                <Icon icon={CheckIcon} size={11} strokeWidth={2.8} />
              </span>
              <span className="min-w-0">
                <b className="mr-2 font-medium text-brand-ink">{activity.data?.firstVisit ? m("firstVisitor") : m("firstEvent")}</b>
                {visitSummary(activity.data?.firstVisit ?? null)}
              </span>
            </>
          ) : (
            <>
              <Radar />
              <span>
                <b className="font-medium text-ink-2">{m("waiting")}</b>
              </span>
            </>
          )}
        </div>
      </div>
      {PREVIEW ? <Notice className="mt-4">{previewOff("collect")}</Notice> : null}
      {arrived ? (
        <>
          <Advance />
          <Button variant="primary" size="lg" iconEnd={ArrowRight02Icon} onClick={openOverview} className="mt-4 w-full">
            {m("goNow")}
          </Button>
        </>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
            <Button variant="primary" size="lg" icon={snippetCopy.copied ? CheckIcon : Copy01Icon} onClick={() => snippetCopy.copy(snippet)}>
              {snippetCopy.copied ? m("copied") : m("copySnippet")}
            </Button>
            <Button size="lg" icon={promptCopy.copied ? CheckIcon : AiMagicIcon} onClick={() => promptCopy.copy(installPrompt(site.domain, snippet))} className="[&_svg]:!size-3.5 [&_svg]:!text-brand">
              {promptCopy.copied ? m("promptCopied") : m("copyPrompt")}
            </Button>
          </div>
          <div className="mt-4 flex justify-center text-12.5">
            <a
              href={email.mailto}
              onClick={() => emailCopy.copy(email.body)}
              className="flex items-center gap-1.5 rounded-sm font-medium text-[#5e5b54] hover:text-ink [&_svg]:text-mute-2"
            >
              <Icon icon={emailCopy.copied ? CheckIcon : Mail01Icon} size={14} />
              {emailCopy.copied ? m("emailCopied") : m("emailEngineer")}
            </a>
          </div>
          <p className="mt-5 text-center text-13 text-mute-2">
            {detected ? m("collecting") : m("later")}
            <Link to="/sites/$siteId" params={{ siteId }} className="rounded-sm font-medium text-[#5e5b54] hover:text-ink">
              {detected ? m("toOverview") : m("peek")}
            </Link>
          </p>
        </>
      )}
    </SplitLayout>
  );
}

/** True once events start arriving while this page waits; false when they were already arriving. */
function useArrival(detected: boolean | null): boolean {
  const waited = useRef(false);
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (detected === false) waited.current = true;
    if (detected && waited.current) setArrived(true);
  }, [detected]);
  return arrived;
}

function Radar() {
  return (
    <span className="relative grid size-5 flex-none place-items-center">
      <i className="absolute inset-0 animate-ping-soft rounded-full bg-brand opacity-0" />
      <i className="absolute inset-0 animate-ping-soft rounded-full bg-brand opacity-0 [animation-delay:1.1s]" />
      <b className="relative size-2 rounded-full bg-brand shadow-[0_0_0_3px_var(--color-mist)]" />
    </span>
  );
}

function Advance() {
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const animation = bar.current?.animate([{ width: "0%" }, { width: "100%" }], { duration: ADVANCE_MS, easing: "linear", fill: "forwards" });
    return () => animation?.cancel();
  }, []);
  return (
    <div className="mt-[18px] flex items-center gap-2.5 text-12 text-[#5e7a6e]">
      <span>{m("entering")}</span>
      <i className="h-1 flex-1 overflow-hidden rounded-[2px] bg-[#dcebe2]">
        <b ref={bar} className="block h-full w-0 rounded-[2px] bg-brand" />
      </i>
    </div>
  );
}
