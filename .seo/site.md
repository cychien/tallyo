# Tallyo (gettallyo.com)

## Business

- Offer: 簡單直覺的網站流量分析工具，GA 的替代品：打開就有整理好的趨勢、渠道、訪客歷程與漏斗報表，加上內建 AI 助理「問 Tallyo」(source: https://gettallyo.com/zh-tw/)
- Audience: 品牌官網、電商、線上課程、SaaS 和 indie hacker；不想學 GA、但想知道最近表現、最佳渠道和漏斗卡在哪的人 (source: https://gettallyo.com/zh-tw/, /zh-tw/pricing/ FAQ)
- Goal: 註冊 (免費開始使用)，每個頁面的主要按鈕都導向註冊 (source: 網站 CTA；目標未經使用者確認)
- Market: 台灣，繁體中文 (.seo/config.json: location 2158, zh-TW)；網站另有 /zh-cn 簡體與根目錄英文版，每個語言是各自的頁面
- Competitors: analytics.google.com (GA4)、plausible.io、usefathom.com、umami.is、matomo.org、posthog.com、clarity.microsoft.com、Cloudflare Web Analytics (source: website/src/content/blog/zh-tw/google-analytics-alternatives.mdx)

## Product facts

- Does: 趨勢總覽：當期與前期比較，可選營收、訪客、轉換率或自訂目標；今天到全部時間、每分鐘到每月的時間細度、最近 30 分鐘即時訪客 (source: https://gettallyo.com/zh-tw/features/)
- Does: 來源分析：依營收、付費轉換率或任何目標排行渠道，3 種歸因模型可切換，最多 6 個來源並排比較，可用 UTM、活動、進站頁篩選 (source: /zh-tw/features/)
- Does: 訪客歷程：跨裝置合併同一個人，每位訪客的來源、瀏覽頁面、下單依時間排成一條時間軸；可依付費、跳出、正在線上分群 (source: /zh-tw/features/)
- Does: 漏斗分析 (付費方案)、目標、短連結產生器附 QR code、團隊共用 UTM 產生器、推播通知 (營收新高、流量暴衝、短連結新訂單) (source: /zh-tw/pricing/, google-analytics-alternatives.mdx)
- Does: 台灣常見來源歸到正確渠道：LINE、Threads、Dcard、PTT、Mobile01，以及 ChatGPT、Perplexity 等 AI 搜尋 (source: google-analytics-alternatives.mdx)
- Does: AI 助理「問 Tallyo」讀得到帳號全部資料，用你電腦上的 Claude Code 或 Codex，不用 API key；也能透過 MCP 操作 App 每個功能 (source: google-analytics-alternatives.mdx, README.md)
- Does: 擋廣告外掛的訪客也收得到；貼一行程式碼就能安裝；介面有繁中、簡中、英文；資料保存 25 個月 (source: google-analytics-alternatives.mdx, /zh-tw/pricing/)
- Does: UTM 產生器把值自動轉成小寫、空格換成底線，並在每個欄位提示團隊用過的值；可輸出長網址或短連結 (source: src/features/utm/utm-input.tsx, links/utm.ts normalizeUtmValue, actions/links.ts utmValues)
- Does: 短連結以 302 轉到帶 UTM 的目的地網址，每條短連結的點擊和帶來的訂單分開算 (source: workers/link/link.ts, google-analytics-alternatives.mdx)
- Does: 收資料時照 GA4 預設管道群組規則分類渠道，另有 AI 渠道；LINE、Facebook、Instagram 的 App 內建瀏覽器沒帶上一頁網址時，仍會認出平台並歸到 Organic Social (source: ingest/channel.ts, ingest/channel-rules.ts IN_APP_BROWSERS)
- Does not: 不開源、不能自架 (source: google-analytics-alternatives.mdx)
- Does not: 沒有熱點圖和工作階段錄影，需要時建議搭配 Microsoft Clarity (source: google-analytics-alternatives.mdx)
- Does not: Free 方案只能看最近 6 個月、每站最多 3 個目標、沒有漏斗 (source: /zh-tw/pricing/)
- Pricing: Free NT$0 (每月 1 萬事件、2 個網站)；Starter NT$290／US$9 (5 萬事件)；Growth NT$890／US$29 (30 萬事件)；Scale NT$2,490／US$79 (200 萬事件)；超過另行報價；註冊先免費試用 Growth 14 天，不用信用卡 (checked 2026-11-29, source: https://gettallyo.com/zh-tw/pricing/；網站價格讀 billing/plans.ts)

## Voice

- Tone: 白話、友善、直接，對讀者稱「你」，作者以「我們」介紹 Tallyo；先給結論，再說理由；不誇大，會寫出 Tallyo 的缺點 (source: google-analytics-alternatives.mdx)
- Say: 品牌名固定寫 Tallyo；「問 Tallyo」；GA4、GA；網站流量分析工具；事件、目標、漏斗、歸因、UTM；台灣讀者的例子 (LINE、Threads、Dcard、NT$) (source: 首頁與既有文章)
- Avoid: 大陸用語 (zh-TW 頁面不寫視頻、用戶、數據庫之類)；沒有來源的數字或比較；貶低競品；em dash「—」(source: 使用者全域規則)

## Proof assets

- Demo 真實介面截圖 (模擬數據，需註明「Demo 的模擬數據」)：website/src/assets/blog/google-analytics-alternatives/source-analysis-zh-TW.png、journey-zh-TW.png
- 公開 Demo，不用註冊：https://app.gettallyo.com/demo?lang=zh-TW (可截新圖)
- 插圖：website/src/assets/illustrations/*.webp (趨勢、漏斗、渠道、訪客、短連結、AI)
- 作者照片：website/src/assets/avatar-justin.jpg
- 沒有客戶見證或客戶數據可引用

## Calls to action

- Primary: 免費開始使用 → https://app.gettallyo.com (連結由 website/src/lib/links.ts 產生)
- Secondary: 打開公開 Demo → https://app.gettallyo.com/demo?lang=zh-TW；預約諮詢 (zh-TW 走 LINE)

## Stack and publishing

- Framework: Astro 7 + @astrojs/mdx，靜態網站，部署在 Cloudflare Workers static assets (source: website/package.json, website/astro.config.mjs, website/wrangler.jsonc)
- Pages live in: 部落格文章是 website/src/content/blog/{zh-tw|zh-cn|en}/{slug}.mdx，Growth 101 教學是 website/src/content/growth/{zh-tw|zh-cn|en}/{slug}.mdx (只在寫了的語言出現，hreflang 與語言切換自動只列有翻譯的語言)，frontmatter: title (頁面 title 標籤)、headline (H1)、description、publishedAt、updatedAt (website/src/content.config.ts)；網址 /zh-tw/blog/{slug}/、/zh-cn/blog/{slug}/、/blog/{slug}/ (website/src/lib/blog.ts)
- Model page: website/src/content/blog/zh-tw/google-analytics-alternatives.mdx；MDX 元件不用 import，可用 Note、Facts、Shot、AskTallyo、TallyoPrice、TallyoEvents、Table、ChooserFlow、PositioningMap (website/src/components/blog/)
- Images go in: 截圖放 website/src/assets/blog/{slug}/{name}-{zh-TW|zh-CN|en}.png，文章裡用 Shot 元件：of="{slug}/{name}"、alt、子元素是圖說，自動轉 webp 880px 1x/2x
- Share image: 每篇文章 (blog 和 Growth 101) 的 og:image 由 `pnpm website:og` 產生：把 headline 放進 website/src/assets/og/post-template.png，輸出到 website/public/og/{section}/{語言資料夾}/{slug}.jpg；新增文章或改 headline 後要跑，`src/lib/og.spec.ts` 會擋下缺少或過期的圖。Growth 101 每篇必須有 cover (frontmatter `cover: ../../../assets/growth/{slug}-cover.jpg`，16:9、寬至少 1200px，只出現在總集頁)，用 image-gen skill 生成：藝術風格和既有 cover 一致 (以 website/src/assets/growth/utm-cover.jpg 為風格參考：手繪紙質紋理、深色底、彎曲的彩色路徑、溫暖的光)，色彩可以不同；沒有 cover 的教學無法 build
- Preview: `pnpm website:build`，再以背景工作執行 `python3 -m http.server 4331 --bind 127.0.0.1 -d website/dist` → http://localhost:4331/zh-tw/growth/{slug}/ (或 /zh-tw/blog/{slug}/)。不要用使用者自己的 `pnpm website:dev` (新增檔案後可能 stale，且 Astro 一個專案只允許一個 dev server)，也不要用會自行 daemonize 的 `astro preview`
- Publish: 提交並 push 到 main，再在 repo 根目錄執行 `pnpm website:deploy` (astro build && wrangler deploy)
- Sitemap: website/src/pages/sitemap.xml.ts 產生 https://gettallyo.com/sitemap.xml，自動包含所有文章與 hreflang；placeholder 頁面 (links.ts UPCOMING_KEYS) 是 noindex、不進 sitemap

## House rules

- Every keyword, volume, and position comes from seo-data, never from memory.
- Never invent a feature, price, test, customer, or number; a slot with no real proof stays empty.
- One page answers one search intent.
- Read the top 10 results before choosing a page's format.
- Answer what the searcher came for first; every section answers a question searchers actually ask.
- Every price carries the date it was checked.
- Use a real screenshot where one exists, never a stock image of it.
- A page is done when its checks pass and a fresh review signs it off, not when it is live.
- 文字不使用 em dash「—」，改用「-」或全形標點 (使用者規則)。
- Demo 截圖一律註明是模擬數據。
