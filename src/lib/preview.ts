import { messages } from "../i18n/index.js";

/** A pull request's preview build (`PREVIEW=1 parlor build`, .preview/): third parties the browser would reach are off. */
export const PREVIEW: boolean = import.meta.env.VITE_PREVIEW === "true";

/** D6: what a preview switches off says so where it appears. */
export const previewOff = messages({
  "zh-TW": {
    badge: "預覽中關閉",
    revenue: "預覽環境不串接金流平台。",
    support: "預覽環境不開客服聊天。",
    email: "預覽環境不寄 Email，驗證碼、重設密碼與邀請信只寫進伺服器紀錄。",
    collect: "預覽環境不收集事件：追蹤碼指向不存在的收集端點，這裡的資料都是預覽的範例資料。",
    share: "預覽環境沒有公開分享頁，分享連結打不開。",
    embed: "預覽環境不提供嵌入，貼到網站上的程式碼不會顯示。",
    billing: "預覽環境不串接 Polar，無法訂閱或管理方案。",
    demo: "預覽環境不開公開 Demo。",
    google: "預覽環境不開 Google 登入，請用 Email 與密碼。",
    searchConsole: "預覽環境不串接 Google Search Console。",
    push: "預覽環境不送推播通知。",
    linkDomain: "預覽環境不能設定自訂網域。",
  },
  "zh-CN": {
    badge: "预览中关闭",
    revenue: "预览环境不连接支付平台。",
    support: "预览环境不开放客服聊天。",
    email: "预览环境不发送邮件，验证码、重置密码与邀请邮件只写入服务器日志。",
    collect: "预览环境不收集事件：跟踪代码指向不存在的收集端点，这里的数据都是预览的示例数据。",
    share: "预览环境没有公开分享页，分享链接打不开。",
    embed: "预览环境不提供嵌入，贴到网站上的代码不会显示。",
    billing: "预览环境不连接 Polar，无法订阅或管理方案。",
    demo: "预览环境不开放公开 Demo。",
    google: "预览环境不开放 Google 登录，请使用邮箱与密码。",
    searchConsole: "预览环境不连接 Google Search Console。",
    push: "预览环境不发送推送通知。",
    linkDomain: "预览环境不能设置自定义域名。",
  },
  en: {
    badge: "Off in preview",
    revenue: "Previews connect no payment platform.",
    support: "Support chat is off in previews.",
    email: "Previews send no email: codes, password resets and invitations go only to the server log.",
    collect: "Previews collect no events: the snippet points at a collector that does not exist, and the data here is the preview's sample data.",
    share: "Previews have no public share pages, so share links do not open.",
    embed: "Previews serve no embeds, so a pasted snippet shows nothing.",
    billing: "Previews connect no Polar: subscribing and managing the plan are off.",
    demo: "The public demo is off in previews.",
    google: "Google sign-in is off in previews: use email and password.",
    searchConsole: "Previews connect no Google Search Console.",
    push: "Previews send no push notifications.",
    linkDomain: "Custom domains are off in previews.",
  },
});
