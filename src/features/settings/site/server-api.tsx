import { useActionMutation } from "@parlor/client/react";
import { InformationCircleIcon, Refresh01Icon } from "@hugeicons/core-free-icons";

import type { SiteDetail } from "../../../../actions/sites.js";
import { Icon } from "../../../components/icon.js";
import { Badge } from "../../../components/ui/badge.js";
import { Button } from "../../../components/ui/button.js";
import { SettingsCard } from "../../../components/ui/card.js";
import { CodeBlock, CopyButton, Notice } from "../../../components/ui/feedback.js";
import { messages } from "../../../i18n/index.js";
import { SaveStatus } from "../save-status.js";
import { SERVER_INSTALL, SERVER_SNIPPET, ServerSnippet } from "./snippet.js";

const m = messages({
  "zh-TW": {
    title: "伺服器 API",
    description: "從你的伺服器回報付款、訂單等事件時，用這把金鑰驗證。",
    rotateHint: "產生新金鑰後，前一把在下次輪替前仍然有效，可以從容替換伺服器的環境變數。",
    endpoint: "端點",
    key: "伺服器金鑰",
    generated: "已產生",
    notGenerated: "尚未產生",
    rotate: "產生新金鑰",
    generate: "產生金鑰",
    onceTitle: "這把金鑰只會顯示這一次",
    onceBody: "請現在存到伺服器的環境變數。前一把金鑰在下次輪替前仍然有效。",
    sdk: "安裝 SDK",
    sdkUsage: "送出事件與營收",
  },
  "zh-CN": {
    title: "服务器 API",
    description: "从你的服务器上报付款、订单等事件时，用这个密钥进行验证。",
    rotateHint: "生成新密钥后，旧密钥在下次轮换前仍然有效，你可以从容更新服务器的环境变量。",
    endpoint: "端点",
    key: "服务器密钥",
    generated: "已生成",
    notGenerated: "尚未生成",
    rotate: "生成新密钥",
    generate: "生成密钥",
    onceTitle: "该密钥仅显示这一次",
    onceBody: "请立即保存到服务器的环境变量中。旧密钥在下次轮换前仍然有效。",
    sdk: "安装 SDK",
    sdkUsage: "发送事件与收入",
  },
  en: {
    title: "Server API",
    description: "Authenticates events your server reports, such as payments and orders.",
    rotateHint: "After you generate a new key, the previous one keeps working until the next rotation, so you can update your server's environment variables at your own pace.",
    endpoint: "Endpoint",
    key: "Server key",
    generated: "Generated",
    notGenerated: "Not generated",
    rotate: "Generate new key",
    generate: "Generate key",
    onceTitle: "This key is shown only once",
    onceBody: "Save it to your server's environment variables now. The previous key keeps working until the next rotation.",
    sdk: "Install the SDK",
    sdkUsage: "Send events and revenue",
  },
});

const ROW = "grid items-center gap-x-3.5 gap-y-2 border-t border-line-2 py-3 text-13 first:border-t-0 first:pt-0 last:pb-0 grid-cols-[minmax(0,1fr)_auto] @2xl/main:grid-cols-[120px_minmax(0,1fr)_auto]";

export function ServerApiSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const rotate = useActionMutation("rotateIngestKey");
  const endpoint = `POST ${site.serverApi.endpoint}`;
  return (
    <SettingsCard
      id="server"
      title={m("title")}
      description={m("description")}
      footer={
        rotate.error ? (
          <SaveStatus error={rotate.error} />
        ) : (
          <span className="inline-flex items-start gap-1.5">
            <Icon icon={InformationCircleIcon} size={14} className="mt-px shrink-0 text-faint" />
            {m("rotateHint")}
          </span>
        )
      }
    >
      <dl>
        <div className={ROW}>
          <dt className="col-span-2 text-mute-2 @2xl/main:col-span-1">{m("endpoint")}</dt>
          <dd className="min-w-0 truncate text-12.5 text-ink">{endpoint}</dd>
          <CopyButton value={site.serverApi.endpoint} variant="ghost" size="sm" />
        </div>
        <div className={ROW}>
          <dt className="col-span-2 text-mute-2 @2xl/main:col-span-1">{m("key")}</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-2">
            {site.serverApi.hasKey ? (
              <Badge tone="green" dot>
                {m("generated")}
              </Badge>
            ) : (
              <Badge>{m("notGenerated")}</Badge>
            )}
          </dd>
          {editable ? (
            <Button icon={Refresh01Icon} loading={rotate.isPending} onClick={() => rotate.mutate({ siteId: site.id })}>
              {site.serverApi.hasKey ? m("rotate") : m("generate")}
            </Button>
          ) : (
            <span />
          )}
        </div>
      </dl>
      {rotate.data ? (
        <div className="grid gap-3">
          <Notice tone="warn" title={m("onceTitle")}>
            {m("onceBody")}
          </Notice>
          <CodeBlock title={m("key")} value={rotate.data.key} wrap />
        </div>
      ) : null}
      <CodeBlock title={m("sdk")} value={SERVER_INSTALL} />
      <CodeBlock title={m("sdkUsage")} value={SERVER_SNIPPET}>
        <ServerSnippet />
      </CodeBlock>
    </SettingsCard>
  );
}
