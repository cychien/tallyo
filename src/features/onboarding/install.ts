import { intlLocale, messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": {
    promptIntro: "請幫我在網站 {domain} 安裝 Tallyo 的追蹤碼。",
    promptPaste: "把下面這段 <script> 原封不動加進網站每一頁的 <head> 裡：",
    promptHow: "做法：",
    promptStep1: "1. 找到所有頁面共用的版型 (例如 index.html、layout、theme 或 template 的 <head>)，只加一次，不要在個別頁面重複加。",
    promptStep2: "2. 不要改動 data-site 的值，也不要拿掉 defer。",
    promptStep3: "3. 單頁應用 (React、Vue、Next.js 等) 一樣放在根版型的 <head>，換頁會自動記錄，不需要另外呼叫。",
    promptStep4Collector: "4. 如果網站有 Content Security Policy，把 {collector} 加進 script-src 和 connect-src。",
    promptStep4: "4. 如果網站有 Content Security Policy，把追蹤碼的網域加進 script-src 和 connect-src。",
    promptVerifyCollector: "完成後部署，打開 {domain} 任一頁，確認瀏覽器開發者工具的 Network 裡有載入 t.js，並且有送出事件到 {collector} 的請求。最後告訴我你改了哪些檔案。",
    promptVerify: "完成後部署，打開 {domain} 任一頁，確認瀏覽器開發者工具的 Network 裡有載入 t.js，並且有送出事件的請求。最後告訴我你改了哪些檔案。",
    emailHi: "嗨，",
    emailAsk: "可以幫忙在 {domain} 每一頁的 <head> 裡加上這段 Tallyo 追蹤碼嗎？",
    emailOnce: "放在所有頁面共用的版型裡加一次就好，不用改裡面的內容。加好之後 Tallyo 會自動偵測到第一位訪客。",
    emailThanks: "謝謝！",
    emailSubject: "幫忙在 {domain} 加上 Tallyo 追蹤碼",
  },
  "zh-CN": {
    promptIntro: "请帮我在网站 {domain} 安装 Tallyo 的跟踪代码。",
    promptPaste: "把下面这段 <script> 原样加到网站每个页面的 <head> 里：",
    promptHow: "做法：",
    promptStep1: "1. 找到所有页面共用的模板（例如 index.html、layout、theme 或 template 的 <head>），只加一次，不要在单个页面重复添加。",
    promptStep2: "2. 不要修改 data-site 的值，也不要去掉 defer。",
    promptStep3: "3. 单页应用（React、Vue、Next.js 等）同样放在根模板的 <head> 里，切换页面会自动记录，无需额外调用。",
    promptStep4Collector: "4. 如果网站有 Content Security Policy，把 {collector} 加进 script-src 和 connect-src。",
    promptStep4: "4. 如果网站有 Content Security Policy，把跟踪代码的域名加进 script-src 和 connect-src。",
    promptVerifyCollector: "完成后部署，打开 {domain} 的任意页面，确认浏览器开发者工具的 Network 面板里加载了 t.js，并且有向 {collector} 发送事件的请求。最后告诉我你改了哪些文件。",
    promptVerify: "完成后部署，打开 {domain} 的任意页面，确认浏览器开发者工具的 Network 面板里加载了 t.js，并且有发送事件的请求。最后告诉我你改了哪些文件。",
    emailHi: "你好，",
    emailAsk: "能帮忙在 {domain} 每个页面的 <head> 里加上这段 Tallyo 跟踪代码吗？",
    emailOnce: "在所有页面共用的模板里加一次就行，不用改动里面的内容。加好之后 Tallyo 会自动检测到第一位访客。",
    emailThanks: "谢谢！",
    emailSubject: "请帮忙在 {domain} 加上 Tallyo 跟踪代码",
  },
  en: {
    promptIntro: "Please install Tallyo's tracking snippet on the site {domain}.",
    promptPaste: "Add this <script> exactly as is into the <head> of every page on the site:",
    promptHow: "How:",
    promptStep1: "1. Find the layout every page shares (e.g. the <head> of index.html, a layout, theme or template) and add it once there; don't repeat it on individual pages.",
    promptStep2: "2. Don't change the data-site value, and keep defer.",
    promptStep3: "3. Single-page apps (React, Vue, Next.js and so on) go in the root layout's <head> too; page changes are recorded automatically, with no extra calls.",
    promptStep4Collector: "4. If the site has a Content Security Policy, add {collector} to script-src and connect-src.",
    promptStep4: "4. If the site has a Content Security Policy, add the snippet's domain to script-src and connect-src.",
    promptVerifyCollector: "Then deploy, open any page on {domain}, and check in the browser devtools' Network tab that t.js loads and that events are sent to {collector}. Finally, tell me which files you changed.",
    promptVerify: "Then deploy, open any page on {domain}, and check in the browser devtools' Network tab that t.js loads and that events are sent. Finally, tell me which files you changed.",
    emailHi: "Hi,",
    emailAsk: "Could you add this Tallyo tracking snippet to the <head> of every page on {domain}?",
    emailOnce: "Adding it once to the layout all pages share is enough; no need to change anything in it. Once it's in, Tallyo detects the first visitor automatically.",
    emailThanks: "Thanks!",
    emailSubject: "Please add the Tallyo snippet to {domain}",
  },
});

/** The collector's origin, which a Content Security Policy has to allow. */
function collectorOf(snippet: string): string | null {
  const src = /\ssrc="([^"]+)"/.exec(snippet)?.[1];
  try {
    return src ? new URL(src).origin : null;
  } catch {
    return null;
  }
}

/** A prompt a coding agent can follow on its own to install the snippet and check it works. */
export function installPrompt(domain: string, snippet: string): string {
  const collector = collectorOf(snippet);
  return [
    m("promptIntro", { domain }),
    "",
    m("promptPaste"),
    "",
    snippet,
    "",
    m("promptHow"),
    m("promptStep1"),
    m("promptStep2"),
    m("promptStep3"),
    collector ? m("promptStep4Collector", { collector }) : m("promptStep4"),
    "",
    collector ? m("promptVerifyCollector", { domain, collector }) : m("promptVerify", { domain }),
  ].join("\n");
}

/**
 * The email that asks whoever runs the site to paste the snippet, with its mailto link. The page also
 * copies the body: a mailto opens nothing where no mail app is set up (webmail only), and the body can then be pasted.
 */
export function engineerEmail(domain: string, snippet: string): { readonly body: string; readonly mailto: string } {
  const body = [
    m("emailHi"),
    "",
    m("emailAsk", { domain }),
    "",
    snippet,
    "",
    m("emailOnce"),
    "",
    m("emailThanks"),
  ].join("\n");
  return { body, mailto: `mailto:?subject=${encodeURIComponent(m("emailSubject", { domain }))}&body=${encodeURIComponent(body)}` };
}

const REGIONS = new Intl.DisplayNames([intlLocale], { type: "region" });

/** "台北 · /products/tumbler": where a first visit came from and where it landed. */
export function visitSummary(visit: { readonly city: string | null; readonly country: string | null; readonly page: string | null } | null): string {
  if (!visit) return "";
  let place = visit.city;
  if (!place && visit.country) {
    try {
      place = REGIONS.of(visit.country) ?? visit.country;
    } catch {
      place = visit.country;
    }
  }
  return [place, visit.page].filter(Boolean).join(" · ");
}
