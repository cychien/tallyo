import { useActionMutation } from "@parlor/client/react";
import { InformationCircleIcon, Refresh01Icon } from "@hugeicons/core-free-icons";

import type { SiteDetail } from "../../../../actions/sites.js";
import { Icon } from "../../../components/icon.js";
import { Badge } from "../../../components/ui/badge.js";
import { Button } from "../../../components/ui/button.js";
import { SettingsCard } from "../../../components/ui/card.js";
import { CodeBlock, CopyButton, Notice } from "../../../components/ui/feedback.js";
import { SaveStatus } from "../save-status.js";

const ROW = "grid items-center gap-x-3.5 gap-y-2 border-t border-line-2 py-3 text-13 first:border-t-0 first:pt-0 last:pb-0 grid-cols-[minmax(0,1fr)_auto] @2xl/main:grid-cols-[120px_minmax(0,1fr)_auto]";

export function ServerApiSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const rotate = useActionMutation("rotateIngestKey");
  const endpoint = `POST ${site.serverApi.endpoint}`;
  return (
    <SettingsCard
      id="server"
      title="伺服器 API"
      description="從你的伺服器回報付款、訂單等事件時，用這把金鑰驗證。"
      footer={
        rotate.error ? (
          <SaveStatus error={rotate.error} />
        ) : (
          <span className="inline-flex items-start gap-1.5">
            <Icon icon={InformationCircleIcon} size={14} className="mt-px shrink-0 text-faint" />
            產生新金鑰後，前一把在下次輪替前仍然有效，可以從容替換伺服器的環境變數。
          </span>
        )
      }
    >
      <dl>
        <div className={ROW}>
          <dt className="col-span-2 text-mute-2 @2xl/main:col-span-1">端點</dt>
          <dd className="min-w-0 truncate text-12.5 text-ink">{endpoint}</dd>
          <CopyButton value={site.serverApi.endpoint} variant="ghost" size="sm" />
        </div>
        <div className={ROW}>
          <dt className="col-span-2 text-mute-2 @2xl/main:col-span-1">伺服器金鑰</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-2">
            {site.serverApi.hasKey ? (
              <Badge tone="green" dot>
                已產生
              </Badge>
            ) : (
              <Badge>尚未產生</Badge>
            )}
          </dd>
          {editable ? (
            <Button icon={Refresh01Icon} loading={rotate.isPending} onClick={() => rotate.mutate({ siteId: site.id })}>
              {site.serverApi.hasKey ? "產生新金鑰" : "產生金鑰"}
            </Button>
          ) : (
            <span />
          )}
        </div>
      </dl>
      {rotate.data ? (
        <div className="grid gap-3">
          <Notice tone="warn" title="這把金鑰只會顯示這一次">
            請現在存到伺服器的環境變數。前一把金鑰在下次輪替前仍然有效。
          </Notice>
          <CodeBlock title="伺服器金鑰" value={rotate.data.key} wrap />
        </div>
      ) : null}
    </SettingsCard>
  );
}
