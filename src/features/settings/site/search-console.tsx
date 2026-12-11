import { useActionMutation } from "@parlor/client/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import type { SearchConsoleStatus } from "../../../../actions/search-console.js";
import type { SiteDetail } from "../../../../actions/sites.js";
import googleLogo from "../../../assets/clients/google.svg";
import { Badge, type BadgeTone } from "../../../components/ui/badge.js";
import { Button } from "../../../components/ui/button.js";
import { SettingsCard } from "../../../components/ui/card.js";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.js";
import { Skeleton } from "../../../components/ui/feedback.js";
import { messages } from "../../../i18n/index.js";
import { PREVIEW, previewOff } from "../../../lib/preview.js";
import { useConnectSearchConsole, useSearchConsole } from "../../distribution/search-keywords.js";
import { SaveStatus } from "../save-status.js";

const m = messages({
  "zh-TW": {
    title: "Google Search Console",
    description: "匯入 Google 上把人帶來網站的搜尋字、點擊與排名，顯示在「數據分佈」的關鍵字卡片。",
    status: "狀態",
    account: "Google 帳號",
    property: "資源",
    not_connected: "未連結",
    choose_property: "待選擇資源",
    importing: "匯入中",
    ready: "已連結",
    revoked: "需重新連結",
    connect: "連結 Google Search Console",
    reconnect: "改用其他帳號",
    disconnect: "中斷連結",
    view: "查看關鍵字",
    choose: "選擇資源",
    unavailable: "這個環境還沒設定 Google 登入，暫時無法連結。",
    confirmTitle: "中斷和 Google Search Console 的連結？",
    confirmBody: "Tallyo 會把讀取權限還給 Google，並刪除已匯入的搜尋資料。之後可以隨時重新連結。",
  },
  "zh-CN": {
    title: "Google Search Console",
    description: "导入 Google 上为网站带来访问的搜索词、点击与排名，显示在“数据分布”的关键词卡片中。",
    status: "状态",
    account: "Google 账号",
    property: "资源",
    not_connected: "未连接",
    choose_property: "待选择资源",
    importing: "导入中",
    ready: "已连接",
    revoked: "需重新连接",
    connect: "连接 Google Search Console",
    reconnect: "改用其他账号",
    disconnect: "断开连接",
    view: "查看关键词",
    choose: "选择资源",
    unavailable: "当前环境尚未配置 Google 登录，暂时无法连接。",
    confirmTitle: "断开与 Google Search Console 的连接？",
    confirmBody: "Tallyo 会撤销在 Google 上的读取权限，并删除已导入的搜索数据。之后可以随时重新连接。",
  },
  en: {
    title: "Google Search Console",
    description: "Imports the Google searches, clicks and rankings that bring people to the site, shown in the Keywords card in Breakdown.",
    status: "Status",
    account: "Google account",
    property: "Property",
    not_connected: "Not connected",
    choose_property: "Choose a property",
    importing: "Importing",
    ready: "Connected",
    revoked: "Connect again",
    connect: "Connect Google Search Console",
    reconnect: "Use another account",
    disconnect: "Disconnect",
    view: "View keywords",
    choose: "Choose property",
    unavailable: "Google sign-in isn't set up here yet, so Search Console can't be connected.",
    confirmTitle: "Disconnect Google Search Console?",
    confirmBody: "Tallyo gives the read access back to Google and deletes the imported search data. You can connect again any time.",
  },
});

const TONES: Readonly<Record<SearchConsoleStatus, BadgeTone>> = { not_connected: "neutral", choose_property: "amber", importing: "brand", ready: "green", revoked: "red" };

const ROW = "grid items-center gap-x-3.5 gap-y-1 border-t border-line-2 py-3 text-13 first:border-t-0 first:pt-0 last:pb-0 @2xl/main:grid-cols-[120px_minmax(0,1fr)]";

/** Google Search Console: where the site's link stands, connecting it, and disconnecting it. */
export function SearchConsoleSection({ site }: { readonly site: SiteDetail }) {
  const state = useSearchConsole(site.id);
  const connect = useConnectSearchConsole(site.id, `/sites/${site.id}/distribution`);
  const disconnect = useActionMutation("disconnectSearchConsole");
  const [confirming, setConfirming] = useState(false);
  const data = state.data;
  const connected = data !== undefined && data.status !== "not_connected";
  return (
    <SettingsCard
      id="search-console"
      title={m("title")}
      description={m("description")}
      footer={
        <>
          <SaveStatus error={connect.error ?? disconnect.error} hint={data && !data.available ? (PREVIEW ? previewOff("searchConsole") : m("unavailable")) : undefined} />
          {data?.available ? (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {connected ? (
                <Button variant="ghost" onClick={() => setConfirming(true)}>
                  {m("disconnect")}
                </Button>
              ) : null}
              <Button variant={connected ? "secondary" : "primary"} onClick={connect.start} loading={connect.busy}>
                {connected ? null : <img src={googleLogo} alt="" width={14} height={14} className="size-[14px] rounded-[3px] bg-white" />}
                {connected ? m("reconnect") : m("connect")}
              </Button>
            </div>
          ) : null}
        </>
      }
    >
      {!data ? (
        <Skeleton className="h-20" />
      ) : (
        <dl>
          <div className={ROW}>
            <dt className="text-mute-2">{m("status")}</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <Badge tone={TONES[data.status]} dot>
                {m(data.status)}
              </Badge>
              {data.status === "ready" || data.status === "importing" || data.status === "choose_property" ? (
                <Link to="/sites/$siteId/distribution" params={{ siteId: site.id }} search={(previous) => ({ ...previous, searchConsole: "view" as const })} className="text-12.5 font-medium text-brand-ink hover:underline">
                  {data.status === "choose_property" ? m("choose") : m("view")}
                </Link>
              ) : null}
            </dd>
          </div>
          {connected ? (
            <>
              <div className={ROW}>
                <dt className="text-mute-2">{m("account")}</dt>
                <dd className="min-w-0 truncate text-ink">{data.googleEmail ?? "–"}</dd>
              </div>
              <div className={ROW}>
                <dt className="text-mute-2">{m("property")}</dt>
                <dd className="min-w-0 truncate text-ink">{data.property ?? "–"}</dd>
              </div>
            </>
          ) : null}
        </dl>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!open) {
            setConfirming(false);
            disconnect.reset();
          }
        }}
        title={m("confirmTitle")}
        description={m("confirmBody")}
        confirmLabel={m("disconnect")}
        busy={disconnect.isPending}
        error={disconnect.error}
        onConfirm={() => void disconnect.mutateAsync({ siteId: site.id }).then(() => setConfirming(false), () => {})}
      />
    </SettingsCard>
  );
}
