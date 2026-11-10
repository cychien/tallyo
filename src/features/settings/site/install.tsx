import { Globe02Icon } from "@hugeicons/core-free-icons";

import type { SiteDetail } from "../../../../actions/sites.js";
import { SettingsCard } from "../../../components/ui/card.js";
import { Disclosure } from "../../../components/ui/disclosure.js";
import { CodeBlock } from "../../../components/ui/feedback.js";
import { SiteActivityPill } from "./site-activity.js";
import { Snippet } from "../../../components/ui/snippet.js";
import { EVENTS_SNIPPET, EventsSnippet } from "./snippet.js";

export function InstallSection({ site }: { readonly site: SiteDetail }) {
  return (
    <SettingsCard
      id="install"
      title="安裝追蹤碼"
      description={
        <>
          把這段追蹤碼貼到網站每一頁的 <code>&lt;head&gt;</code> 裡，就會開始收集數據。
        </>
      }
      actions={<SiteActivityPill siteId={site.id} />}
    >
      <CodeBlock title="追蹤碼" value={site.install.snippet} wrap>
        <Snippet html={site.install.snippet} />
      </CodeBlock>
      <CodeBlock title="送出事件與營收" meta="· 選用" value={EVENTS_SNIPPET}>
        <EventsSnippet />
      </CodeBlock>
      <div className="-mb-2 text-11.5 font-medium text-mute-2">進階設定</div>
      <Disclosure icon={Globe02Icon} title="用自己網域轉送" description="避開廣告阻擋，也讓 Safari 的回訪訪客超過 7 天仍被認得。">
        <p className="text-13 leading-relaxed text-mute">
          在你的伺服器把 <code className="rounded-xs bg-well px-[5px] py-px font-mono text-11.5 text-ink-2">/tallyo/*</code> 轉送到 Tallyo 收集端，再改用下面這行。Safari 會清掉網頁程式寫的資料，經由自己網域設定的 cookie 才能讓回訪的訪客超過 7 天仍被認得。
        </p>
        <CodeBlock title="轉送版追蹤碼" value={site.install.proxySnippet} wrap>
          <Snippet html={site.install.proxySnippet} />
        </CodeBlock>
      </Disclosure>
    </SettingsCard>
  );
}
