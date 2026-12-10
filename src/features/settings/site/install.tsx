import { Cursor01Icon, Globe02Icon } from "@hugeicons/core-free-icons";

import type { SiteDetail } from "../../../../actions/sites.js";
import { SettingsCard } from "../../../components/ui/card.js";
import { Disclosure } from "../../../components/ui/disclosure.js";
import { CODE, CodeBlock, Notice } from "../../../components/ui/feedback.js";
import { messages } from "../../../i18n/index.js";
import { PREVIEW, previewOff } from "../../../lib/preview.js";
import { SiteActivityPill } from "./site-activity.js";
import { Snippet } from "../../../components/ui/snippet.js";
import { EVENTS_SNIPPET, EventsSnippet } from "./snippet.js";

const m = messages({
  "zh-TW": {
    title: "安裝追蹤碼",
    description: "把這段追蹤碼貼到網站每一頁的 {head} 裡，就會開始收集數據。",
    snippet: "追蹤碼",
    events: "送出事件與營收",
    optional: "· 選用",
    advanced: "進階設定",
    proxy: "用自己網域轉送",
    proxyHint: "避開廣告阻擋，也讓 Safari 的回訪訪客超過 7 天仍被認得。",
    proxyBody: "在你的伺服器把 {path} 轉送到 Tallyo 收集端，再改用下面這行。Safari 會清掉網頁程式寫的資料，經由自己網域設定的 cookie 才能讓回訪的訪客超過 7 天仍被認得。",
    proxySnippet: "轉送版追蹤碼",
    manual: "自己決定哪些頁面算瀏覽",
    manualHint: "追蹤碼不自動記錄瀏覽，由你的程式決定。",
    manualBody: "加上 {attr} 後，只有你呼叫 {call} 的頁面會記錄瀏覽，事件、營收和跨網域追蹤照常運作。只是要排除幾個頁面的話，用網站設定的「排除的頁面」就好，不用改程式。",
    manualSnippet: "不自動記錄瀏覽的追蹤碼",
    manualCall: "要記錄瀏覽時",
  },
  "zh-CN": {
    title: "安装跟踪代码",
    description: "将这段跟踪代码粘贴到网站每个页面的 {head} 中，即可开始采集数据。",
    snippet: "跟踪代码",
    events: "发送事件与收入",
    optional: "· 可选",
    advanced: "高级设置",
    proxy: "通过自己的域名代理",
    proxyHint: "绕过广告拦截，也让 Safari 的回访访客在 7 天后仍能被识别。",
    proxyBody: "在你的服务器上将 {path} 转发到 Tallyo 采集端，再改用下面这行代码。Safari 会清除网页脚本写入的数据，只有通过你自己的域名设置的 cookie，才能让回访访客在 7 天后仍被识别。",
    proxySnippet: "代理版跟踪代码",
    manual: "自行决定哪些页面计入浏览",
    manualHint: "跟踪代码不会自动记录浏览，由你的代码决定。",
    manualBody: "加上 {attr} 后，只有调用了 {call} 的页面才会记录浏览，事件、收入和跨域名跟踪照常工作。如果只是想排除几个页面，用网站设置中的“排除的页面”即可，无需改代码。",
    manualSnippet: "不自动记录浏览的跟踪代码",
    manualCall: "需要记录浏览时",
  },
  en: {
    title: "Install the snippet",
    description: "Paste this snippet into the {head} of every page on your site to start collecting data.",
    snippet: "Snippet",
    events: "Send events and revenue",
    optional: "· Optional",
    advanced: "Advanced",
    proxy: "Proxy through your own domain",
    proxyHint: "Avoids ad blockers, and lets Safari recognize returning visitors beyond 7 days.",
    proxyBody: "On your server, forward {path} to Tallyo's collector, then use the line below instead. Safari clears data written by page scripts; only a cookie set by your own domain lets returning visitors be recognized beyond 7 days.",
    proxySnippet: "Proxied snippet",
    manual: "Choose which pages count as views",
    manualHint: "The snippet records no views by itself; your code decides.",
    manualBody: "With {attr}, only pages that call {call} record a view; events, revenue and cross-domain tracking work as usual. To leave out just a few pages, use Excluded pages in the site settings instead, no code needed.",
    manualSnippet: "Snippet without automatic views",
    manualCall: "When a view should count",
  },
});

const INLINE_CODE = "rounded-xs bg-well px-[5px] py-px font-mono text-12 text-ink-2";
const PAGEVIEW_CALL = "tallyo.pageview();";

export function InstallSection({ site }: { readonly site: SiteDetail }) {
  return (
    <SettingsCard
      id="install"
      title={m("title")}
      description={m.rich("description", { head: <code>&lt;head&gt;</code> })}
      actions={<SiteActivityPill siteId={site.id} />}
    >
      {PREVIEW ? <Notice>{previewOff("collect")}</Notice> : null}
      <CodeBlock title={m("snippet")} value={site.install.snippet} wrap>
        <Snippet html={site.install.snippet} />
      </CodeBlock>
      <CodeBlock title={m("events")} meta={m("optional")} value={EVENTS_SNIPPET}>
        <EventsSnippet />
      </CodeBlock>
      <div className="-mb-2 text-12 font-medium text-mute-2">{m("advanced")}</div>
      <Disclosure icon={Globe02Icon} title={m("proxy")} description={m("proxyHint")}>
        <p className="text-13 leading-relaxed text-mute">
          {m.rich("proxyBody", { path: <code className={INLINE_CODE}>/tallyo/*</code> })}
        </p>
        <CodeBlock title={m("proxySnippet")} value={site.install.proxySnippet} wrap>
          <Snippet html={site.install.proxySnippet} />
        </CodeBlock>
      </Disclosure>
      <Disclosure icon={Cursor01Icon} title={m("manual")} description={m("manualHint")}>
        <p className="text-13 leading-relaxed text-mute">
          {m.rich("manualBody", { attr: <code className={INLINE_CODE}>data-auto="false"</code>, call: <code className={INLINE_CODE}>tallyo.pageview()</code> })}
        </p>
        <CodeBlock title={m("manualSnippet")} value={site.install.manualSnippet} wrap>
          <Snippet html={site.install.manualSnippet} />
        </CodeBlock>
        <CodeBlock title={m("manualCall")} value={PAGEVIEW_CALL}>
          tallyo.<span className={CODE.tag}>pageview</span>();
        </CodeBlock>
      </Disclosure>
    </SettingsCard>
  );
}
