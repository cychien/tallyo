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
    `請幫我在網站 ${domain} 安裝 Tallyo 的追蹤碼。`,
    "",
    "把下面這段 <script> 原封不動加進網站每一頁的 <head> 裡：",
    "",
    snippet,
    "",
    "做法：",
    "1. 找到所有頁面共用的版型 (例如 index.html、layout、theme 或 template 的 <head>)，只加一次，不要在個別頁面重複加。",
    "2. 不要改動 data-site 的值，也不要拿掉 defer。",
    "3. 單頁應用 (React、Vue、Next.js 等) 一樣放在根版型的 <head>，換頁會自動記錄，不需要另外呼叫。",
    collector ? `4. 如果網站有 Content Security Policy，把 ${collector} 加進 script-src 和 connect-src。` : "4. 如果網站有 Content Security Policy，把追蹤碼的網域加進 script-src 和 connect-src。",
    "",
    `完成後部署，打開 ${domain} 任一頁，確認瀏覽器開發者工具的 Network 裡有載入 t.js，並且有送出事件${collector ? `到 ${collector}` : ""} 的請求。最後告訴我你改了哪些檔案。`,
  ].join("\n");
}

/**
 * The email that asks whoever runs the site to paste the snippet, with its mailto link. The page also
 * copies the body: a mailto opens nothing where no mail app is set up (webmail only), and the body can then be pasted.
 */
export function engineerEmail(domain: string, snippet: string): { readonly body: string; readonly mailto: string } {
  const body = [
    "嗨，",
    "",
    `可以幫忙在 ${domain} 每一頁的 <head> 裡加上這段 Tallyo 追蹤碼嗎？`,
    "",
    snippet,
    "",
    "放在所有頁面共用的版型裡加一次就好，不用改裡面的內容。加好之後 Tallyo 會自動偵測到第一位訪客。",
    "",
    "謝謝！",
  ].join("\n");
  return { body, mailto: `mailto:?subject=${encodeURIComponent(`幫忙在 ${domain} 加上 Tallyo 追蹤碼`)}&body=${encodeURIComponent(body)}` };
}

const REGIONS = new Intl.DisplayNames(["zh-TW"], { type: "region" });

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
