import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { type FormEvent, type ReactNode, useState } from "react";

import type { RevenueConnectionStatus } from "../../../../actions/revenue.js";
import type { SiteDetail } from "../../../../actions/sites.js";
import polarLogo from "../../../assets/clients/polar.png";
import teachableLogo from "../../../assets/clients/teachable.png";
import { Badge } from "../../../components/ui/badge.js";
import { Button } from "../../../components/ui/button.js";
import { CollapsibleSettingsCard, FooterEnd } from "../../../components/ui/card.js";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.js";
import { CodeBlock } from "../../../components/ui/feedback.js";
import { Segmented } from "../../../components/ui/choice.js";
import { Field, PasswordInput } from "../../../components/ui/field.js";
import { messages } from "../../../i18n/index.js";
import { errorMessage } from "../../../lib/format.js";
import { PREVIEW, previewOff } from "../../../lib/preview.js";
import { SaveStatus } from "../save-status.js";

const m = messages({
  "zh-TW": {
    status: "狀態",
    connected: "已連接",
    revoked: "需重新連接",
    disconnect: "中斷連接",
    unavailable: "這個環境還沒設定應用程式密鑰，暫時無法串接。",
    headCode: "Head code",
    headCodeBody: "到 Teachable 的 Settings → Code Snippets，貼進 Head code。之前貼過 Tallyo 追蹤碼的話，換成這段。",
    polarCases: "你怎麼建立結帳？",
    polarLink: "結帳連結",
    polarApi: "Checkout API",
    polarStepConnect: "連接 Polar",
    polarToken: "Organization Access Token",
    polarTokenHint: "在 Polar 的 Settings → Access Tokens 建立，勾選 {write} 和 {read}。可以先用 Sandbox 的 token 測試。",
    polarConnect: "連接",
    organization: "組織",
    sandbox: "Sandbox",
    polarStepApi: "建立結帳時帶上訪客",
    polarStepApiBody: "在你的伺服器建立結帳時，把訪客的 {cookie} cookie 放進 {metadata}：",
    polarStepApiCode: "建立結帳",
    polarStepApiSkip: "已經把你的使用者 ID 放進 {external}，網站登入後也用同一個 ID 呼叫 {identify} 的話，這步可以略過。",
    polarConfirmTitle: "中斷和 Polar 的連接？",
    polarConfirmBody: "Tallyo 會移除在 Polar 建立的 webhook，之後的訂單不再記成營收。已記錄的營收會保留。",
    teachableCases: "學校的方案",
    teachableGrowth: "Growth 以上",
    teachableBasic: "Growth 以下",
    teachableStepConnect: "連接 Teachable",
    teachableKey: "API key",
    teachableKeyHint: "在 Teachable 學校後台的 Settings → API 建立。",
    teachableConnect: "連接",
    teachableStepIdentify: "貼上 Head code，把學生的造訪接上他的購買",
    teachableStepPurchase: "貼上 Head code，從付款確認頁記錄營收",
    teachableRetrying: "上次讀取沒有完成，幾分鐘後會再試一次。",
    teachableConfirmTitle: "中斷和 Teachable 的連接？",
    teachableConfirmBody: "Tallyo 會刪除這組 API key，之後的訂單不再記成營收。已記錄的營收會保留。",
    aiTitle: "自己架站或其他金流",
    aiDescription: "複製這段指示給你的 AI 助手（ChatGPT、Claude、Cursor 等），它會幫你在網站加上購買追蹤。",
    aiPrompt: "給 AI 的指示",
  },
  "zh-CN": {
    status: "状态",
    connected: "已连接",
    revoked: "需重新连接",
    disconnect: "断开连接",
    unavailable: "当前环境尚未配置应用密钥，暂时无法连接。",
    headCode: "Head code",
    headCodeBody: "在 Teachable 的 Settings → Code Snippets 中粘贴到 Head code。如果之前粘贴过 Tallyo 跟踪代码，请替换为这段。",
    polarCases: "你如何创建结账？",
    polarLink: "结账链接",
    polarApi: "Checkout API",
    polarStepConnect: "连接 Polar",
    polarToken: "Organization Access Token",
    polarTokenHint: "在 Polar 的 Settings → Access Tokens 中创建，勾选 {write} 和 {read}。可以先用 Sandbox 的 token 测试。",
    polarConnect: "连接",
    organization: "组织",
    sandbox: "Sandbox",
    polarStepApi: "创建结账时传入访客信息",
    polarStepApiBody: "在你的服务器上创建结账时，把访客的 {cookie} cookie 放入 {metadata}：",
    polarStepApiCode: "创建结账",
    polarStepApiSkip: "如果你已将用户 ID 放入 {external}，并在网站登录后用同一个 ID 调用 {identify}，可以跳过这一步。",
    polarConfirmTitle: "断开与 Polar 的连接？",
    polarConfirmBody: "Tallyo 会移除在 Polar 创建的 webhook，之后的订单不再计入收入。已记录的收入会保留。",
    teachableCases: "学校的方案",
    teachableGrowth: "Growth 以上",
    teachableBasic: "Growth 以下",
    teachableStepConnect: "连接 Teachable",
    teachableKey: "API key",
    teachableKeyHint: "在 Teachable 学校后台的 Settings → API 中创建。",
    teachableConnect: "连接",
    teachableStepIdentify: "粘贴 Head code，将学生的访问与购买关联起来",
    teachableStepPurchase: "粘贴 Head code，在付款确认页记录收入",
    teachableRetrying: "上次读取未完成，几分钟后会自动重试。",
    teachableConfirmTitle: "断开与 Teachable 的连接？",
    teachableConfirmBody: "Tallyo 会删除这个 API key，之后的订单不再计入收入。已记录的收入会保留。",
    aiTitle: "自建网站或其他支付服务",
    aiDescription: "把这段指令复制给你的 AI 助手（ChatGPT、Claude、Cursor 等），它会帮你在网站上添加购买跟踪。",
    aiPrompt: "给 AI 的指令",
  },
  en: {
    status: "Status",
    connected: "Connected",
    revoked: "Connect again",
    disconnect: "Disconnect",
    unavailable: "The app secret isn't set here yet, so payments can't be connected.",
    headCode: "Head code",
    headCodeBody: "In Teachable, go to Settings → Code Snippets and paste this into Head code. If you pasted the Tallyo snippet there before, replace it with this.",
    polarCases: "How do you create checkouts?",
    polarLink: "Checkout links",
    polarApi: "Checkout API",
    polarStepConnect: "Connect Polar",
    polarToken: "Organization Access Token",
    polarTokenHint: "Create one in Polar under Settings → Access Tokens with the {write} and {read} scopes. You can test with a Sandbox token first.",
    polarConnect: "Connect",
    organization: "Organization",
    sandbox: "Sandbox",
    polarStepApi: "Carry the visitor into the checkout",
    polarStepApiBody: "When your server creates a checkout, put the visitor's {cookie} cookie in {metadata}:",
    polarStepApiCode: "Create a checkout",
    polarStepApiSkip: "If you already set {external} to your user ID and call {identify} with the same ID after sign-in, you can skip this step.",
    polarConfirmTitle: "Disconnect Polar?",
    polarConfirmBody: "Tallyo removes the webhook it created in Polar, and new orders stop counting as revenue. Revenue already recorded stays.",
    teachableCases: "School's plan",
    teachableGrowth: "Growth and up",
    teachableBasic: "Below Growth",
    teachableStepConnect: "Connect Teachable",
    teachableKey: "API key",
    teachableKeyHint: "Create one in your Teachable school under Settings → API.",
    teachableConnect: "Connect",
    teachableStepIdentify: "Paste the head code, so a student's visits join their purchases",
    teachableStepPurchase: "Paste the head code, to record revenue from the purchase confirmation page",
    teachableRetrying: "The last read didn't finish; it's tried again in a few minutes.",
    teachableConfirmTitle: "Disconnect Teachable?",
    teachableConfirmBody: "Tallyo deletes this API key, and new orders stop counting as revenue. Revenue already recorded stays.",
    aiTitle: "Your own site or another provider",
    aiDescription: "Copy these instructions into your AI assistant (ChatGPT, Claude, Cursor and others), and it adds purchase tracking to your site.",
    aiPrompt: "Instructions for your AI",
  },
});

const INLINE_CODE = "rounded-xs bg-well px-[5px] py-px font-mono text-12 text-ink-2";
const ROW = "grid items-center gap-x-3.5 gap-y-1 border-t border-line-2 py-3 text-13 first:border-t-0 first:pt-0 last:pb-0 @2xl/main:grid-cols-[120px_minmax(0,1fr)]";

function useRevenue(siteId: string) {
  return useActionSuspenseQuery("getRevenueConnections", { siteId }).data;
}

function Brand({ logo, name }: { readonly logo: string; readonly name: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src={logo} alt="" width={22} height={22} className="size-[22px] rounded-[6px]" />
      {name}
    </span>
  );
}

function StatusBadge({ status }: { readonly status: RevenueConnectionStatus }) {
  return (
    <Badge tone={status === "connected" ? "green" : "red"} dot>
      {m(status)}
    </Badge>
  );
}

function StatusRow({ status }: { readonly status: RevenueConnectionStatus }) {
  return (
    <div className={ROW}>
      <dt className="text-mute-2">{m("status")}</dt>
      <dd>
        <StatusBadge status={status} />
      </dd>
    </div>
  );
}

/** The secret a disconnected (or refused) platform asks for; cleared once it connects. */
function useCredentialForm(connect: { readonly mutate: (secret: string, done: () => void) => void; readonly error: unknown; readonly busy: boolean }) {
  const [secret, setSecret] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    connect.mutate(secret.trim(), () => setSecret(""));
  };
  return { secret, setSecret, submit, error: connect.error, busy: connect.busy };
}

function DisconnectDialog({ open, onClose, title, body, provider, siteId }: { readonly open: boolean; readonly onClose: () => void; readonly title: string; readonly body: string; readonly provider: "polar" | "teachable"; readonly siteId: string }) {
  const disconnect = useActionMutation("disconnectRevenue");
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          disconnect.reset();
        }
      }}
      title={title}
      description={body}
      confirmLabel={m("disconnect")}
      busy={disconnect.isPending}
      error={disconnect.error}
      onConfirm={() => void disconnect.mutateAsync({ siteId, provider }).then(onClose, () => {})}
    />
  );
}

/** One step of a platform's setup, numbered when there are several. */
function Step({ n, title, children }: { readonly n?: number | undefined; readonly title: ReactNode; readonly children?: ReactNode }) {
  return (
    <div className="grid gap-2.5">
      <div className="flex items-center gap-2.5 text-13.5 font-medium text-ink">
        {n === undefined ? null : <span className="grid size-5 shrink-0 place-items-center rounded-full bg-well text-12 font-medium text-ink-2 tabular-nums">{n}</span>}
        {title}
      </div>
      {children ? <div className={n === undefined ? "grid gap-2.5" : "grid gap-2.5 pl-[30px]"}>{children}</div> : null}
    </div>
  );
}

/** The secret field with its connect button beside it; the error or the hint below. */
function CredentialForm({ form, formId, label, placeholder, hint, button, available }: { readonly form: ReturnType<typeof useCredentialForm>; readonly formId: string; readonly label: string; readonly placeholder?: string; readonly hint: ReactNode; readonly button: string; readonly available: boolean }) {
  return (
    <form id={formId} onSubmit={form.submit}>
      <Field label={label} hint={available ? hint : PREVIEW ? previewOff("revenue") : m("unavailable")} error={form.error ? errorMessage(form.error) : undefined} htmlFor={`${formId}-secret`}>
        <div className="flex gap-2">
          <PasswordInput id={`${formId}-secret`} value={form.secret} onChange={(event) => form.setSecret(event.target.value)} placeholder={placeholder} autoComplete="off" spellCheck={false} disabled={!available} className="flex-1" />
          <Button type="submit" variant="primary" disabled={!available || form.secret.trim().length === 0} loading={form.busy}>
            {button}
          </Button>
        </div>
      </Field>
    </form>
  );
}

function DisconnectFooter({ onDisconnect, note }: { readonly onDisconnect: () => void; readonly note?: ReactNode }) {
  return (
    <>
      <SaveStatus hint={note} />
      <FooterEnd>
        <Button variant="ghost" onClick={onDisconnect}>
          {m("disconnect")}
        </Button>
      </FooterEnd>
    </>
  );
}

const POLAR_CHECKOUT = (cookie: string) => `const checkout = await polar.checkouts.create({
  products: [productId],
  metadata: { reference_id: cookies.get("${cookie}") ?? "" },
});`;

export function PolarSection({ site }: { readonly site: SiteDetail }) {
  const revenue = useRevenue(site.id);
  const connect = useActionMutation("connectPolar");
  const form = useCredentialForm({ mutate: (token, done) => connect.mutate({ siteId: site.id, token }, { onSuccess: done }), error: connect.error, busy: connect.isPending });
  const [confirming, setConfirming] = useState(false);
  const [checkout, setCheckout] = useState<"link" | "api">("link");
  const polar = revenue.polar;
  const linked = polar?.status === "connected";
  const cookie = `tly_${site.publicKey}`;
  const code = (text: string) => <code className={INLINE_CODE}>{text}</code>;
  return (
    <CollapsibleSettingsCard
      title={<Brand logo={polarLogo} name="Polar" />}
      aside={polar ? <StatusBadge status={polar.status} /> : null}
      footer={linked ? <DisconnectFooter onDisconnect={() => setConfirming(true)} /> : undefined}
    >
      <Segmented label={m("polarCases")} value={checkout} onChange={setCheckout} options={[{ value: "link", label: m("polarLink") }, { value: "api", label: m("polarApi") }]} />
      <Step n={checkout === "api" ? 1 : undefined} title={m("polarStepConnect")}>
        {polar ? (
          <dl>
            <StatusRow status={polar.status} />
            <div className={ROW}>
              <dt className="text-mute-2">{m("organization")}</dt>
              <dd className="flex min-w-0 items-center gap-2 text-ink">
                <span className="truncate">{polar.organization}</span>
                {polar.environment === "sandbox" ? <Badge tone="amber">{m("sandbox")}</Badge> : null}
              </dd>
            </div>
          </dl>
        ) : null}
        {linked ? null : (
          <CredentialForm
            form={form}
            formId={`polar-${site.id}`}
            label={m("polarToken")}
            placeholder="polar_oat_…"
            hint={m.rich("polarTokenHint", { write: code("webhooks:write"), read: code("organizations:read") })}
            button={m("polarConnect")}
            available={revenue.available}
          />
        )}
      </Step>
      {checkout === "api" ? (
        <Step n={2} title={m("polarStepApi")}>
          <p className="text-13 leading-relaxed text-mute">{m.rich("polarStepApiBody", { cookie: code(cookie), metadata: code("metadata.reference_id") })}</p>
          <CodeBlock title={m("polarStepApiCode")} value={POLAR_CHECKOUT(cookie)} />
          <p className="text-12.5 leading-relaxed text-mute-2">{m.rich("polarStepApiSkip", { external: code("external_customer_id"), identify: code("tallyo.identify()") })}</p>
        </Step>
      ) : null}
      <DisconnectDialog open={confirming} onClose={() => setConfirming(false)} title={m("polarConfirmTitle")} body={m("polarConfirmBody")} provider="polar" siteId={site.id} />
    </CollapsibleSettingsCard>
  );
}

export function TeachableSection({ site }: { readonly site: SiteDetail }) {
  const revenue = useRevenue(site.id);
  const connect = useActionMutation("connectTeachable");
  const form = useCredentialForm({ mutate: (apiKey, done) => connect.mutate({ siteId: site.id, apiKey }, { onSuccess: done }), error: connect.error, busy: connect.isPending });
  const [confirming, setConfirming] = useState(false);
  const [plan, setPlan] = useState<"growth" | "basic">("growth");
  const teachable = revenue.teachable;
  const linked = teachable?.status === "connected";
  const growth = plan === "growth";
  return (
    <CollapsibleSettingsCard
      title={<Brand logo={teachableLogo} name="Teachable" />}
      aside={teachable ? <StatusBadge status={teachable.status} /> : null}
      footer={linked && growth ? <DisconnectFooter onDisconnect={() => setConfirming(true)} note={teachable.lastError ? m("teachableRetrying") : undefined} /> : undefined}
    >
      <Segmented label={m("teachableCases")} value={plan} onChange={setPlan} options={[{ value: "growth", label: m("teachableGrowth") }, { value: "basic", label: m("teachableBasic") }]} />
      {growth ? (
        <>
          <Step n={1} title={m("teachableStepConnect")}>
            {teachable ? (
              <dl>
                <StatusRow status={teachable.status} />
              </dl>
            ) : null}
            {linked ? null : (
              <CredentialForm form={form} formId={`teachable-${site.id}`} label={m("teachableKey")} hint={m("teachableKeyHint")} button={m("teachableConnect")} available={revenue.available} />
            )}
          </Step>
          <Step n={2} title={m("teachableStepIdentify")}>
            <p className="text-13 leading-relaxed text-mute">{m("headCodeBody")}</p>
            <CodeBlock title={m("headCode")} value={revenue.teachableHeadCode} wrap />
          </Step>
        </>
      ) : (
        <Step n={1} title={m("teachableStepPurchase")}>
          <p className="text-13 leading-relaxed text-mute">{m("headCodeBody")}</p>
          <CodeBlock title={m("headCode")} value={revenue.teachablePurchaseCode} wrap className="[&_pre]:max-h-64 [&_pre]:overflow-y-auto" />
        </Step>
      )}
      <DisconnectDialog open={confirming} onClose={() => setConfirming(false)} title={m("teachableConfirmTitle")} body={m("teachableConfirmBody")} provider="teachable" siteId={site.id} />
    </CollapsibleSettingsCard>
  );
}

export function AiPromptSection({ site }: { readonly site: SiteDetail }) {
  const prompt = aiPrompt(site);
  return (
    <CollapsibleSettingsCard title={m("aiTitle")}>
      <p className="text-13 leading-relaxed text-mute">{m("aiDescription")}</p>
      <CodeBlock title={m("aiPrompt")} value={prompt} wrap className="[&_pre]:max-h-72 [&_pre]:overflow-y-auto [&_pre]:font-sans [&_pre]:text-13 [&_pre]:break-normal" />
    </CollapsibleSettingsCard>
  );
}

const prompts = messages({
  "zh-TW": {
    prompt: `請幫我在我的網站（{domain}）加上 Tallyo 的購買追蹤：每筆訂單付款成功時記成營收，Tallyo 會把它歸到帶來這位訪客的來源。

1. 確認網站每一頁的 <head> 都有這段 Tallyo 追蹤碼，沒有的話加上：
{snippet}

2. 找到訂單付款成功的地方，依網站的做法擇一：
   A. 付款完成後會回到我網站的頁面（感謝頁、訂單完成頁）：在那一頁執行
      tallyo.revenue({ orderId: "訂單編號", amount: 1990, currency: "TWD" });
      amount 用一般單位（NT$1,990 寫 1990），currency 用 ISO 代碼（TWD、USD 等）。同一個訂單編號只會算一次，重新整理頁面也沒關係。
   B. 付款結果是金流用 webhook 通知我的伺服器：改用 Tallyo 的伺服器 SDK（npm install @tallyo/server，說明：https://www.npmjs.com/package/@tallyo/server）。
      建立訂單時，在訪客的請求裡呼叫 tallyo.browser(request)，把結果和訂單存在一起；
      webhook 確認付款後呼叫 tallyo.revenue({ distinctId: 使用者或訂單的 ID, orderId, amount, currency, browser: 剛才存的值 })。
      伺服器金鑰從環境變數 TALLYO_SERVER_KEY 讀取，我會到 Tallyo 的「網站設定 → 安裝 → 伺服器 API」產生。

3. 如果網站有會員登入，在登入後執行 tallyo.identify("使用者 ID")，同一個人換裝置購買也能接回他當初的來源。

4. 不要改動原本的付款流程與金額計算。完成後告訴我改了哪些檔案，以及各自改了什麼。`,
  },
  "zh-CN": {
    prompt: `请帮我在我的网站（{domain}）上添加 Tallyo 购买跟踪：每笔订单支付成功时记为收入，Tallyo 会将其归因到带来这位访客的来源。

1. 确认网站每个页面的 <head> 中都有这段 Tallyo 跟踪代码，没有的话请加上：
{snippet}

2. 找到订单支付成功的位置，根据网站的实现方式选择其一：
   A. 支付完成后会跳回我网站的页面（感谢页、订单完成页）：在该页面运行
      tallyo.revenue({ orderId: "订单号", amount: 199, currency: "CNY" });
      amount 使用常规货币单位（¥199 写作 199），currency 使用 ISO 代码（CNY、USD 等）。同一个订单号只会计算一次，刷新页面也没关系。
   B. 支付结果由支付服务通过 webhook 通知我的服务器：改用 Tallyo 的服务器 SDK（npm install @tallyo/server，文档：https://www.npmjs.com/package/@tallyo/server）。
      创建订单时，在访客的请求中调用 tallyo.browser(request)，并把结果与订单一起保存；
      webhook 确认支付后调用 tallyo.revenue({ distinctId: 用户或订单的 ID, orderId, amount, currency, browser: 之前保存的值 })。
      服务器密钥从环境变量 TALLYO_SERVER_KEY 读取，我会在 Tallyo 的“网站设置 → 安装 → 服务器 API”中生成。

3. 如果网站有会员登录，请在登录后运行 tallyo.identify("用户 ID")，这样同一个人换设备购买时也能关联到最初的来源。

4. 不要改动原有的支付流程与金额计算。完成后告诉我修改了哪些文件，以及各自改了什么。`,
  },
  en: {
    prompt: `Please add Tallyo purchase tracking to my website ({domain}): record every successfully paid order as revenue, and Tallyo credits it to the source that brought the visitor.

1. Make sure every page's <head> has this Tallyo snippet, and add it where it's missing:
{snippet}

2. Find where an order's payment succeeds, and use whichever fits the site:
   A. After paying, the buyer returns to a page on my site (a thank-you or order-complete page): on that page run
      tallyo.revenue({ orderId: "the order ID", amount: 49, currency: "USD" });
      amount is in the currency's unit (49 for $49), currency an ISO code (USD, EUR and so on). Each order ID counts once, so reloading the page is fine.
   B. The payment provider tells my server about the payment with a webhook: use Tallyo's server SDK instead (npm install @tallyo/server, docs: https://www.npmjs.com/package/@tallyo/server).
      When the order is created, call tallyo.browser(request) in the visitor's request and store the result with the order;
      once the webhook confirms the payment, call tallyo.revenue({ distinctId: the user's or order's ID, orderId, amount, currency, browser: the stored value }).
      Read the server key from the TALLYO_SERVER_KEY environment variable; I'll generate it in Tallyo under Site settings → Install → Server API.

3. If the site has sign-in, run tallyo.identify("the user ID") after a person signs in, so a purchase on another device still joins the source that first brought them.

4. Don't change the existing payment flow or how amounts are calculated. When done, tell me which files changed and what each change does.`,
  },
});

function aiPrompt(site: SiteDetail): string {
  return prompts("prompt", { domain: site.domain, snippet: site.install.snippet });
}
