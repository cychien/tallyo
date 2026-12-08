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
  },
  "zh-CN": {
    badge: "预览中关闭",
    revenue: "预览环境不连接支付平台。",
    support: "预览环境不开放客服聊天。",
    email: "预览环境不发送邮件，验证码、重置密码与邀请邮件只写入服务器日志。",
  },
  en: {
    badge: "Off in preview",
    revenue: "Previews connect no payment platform.",
    support: "Support chat is off in previews.",
    email: "Previews send no email: codes, password resets and invitations go only to the server log.",
  },
});
