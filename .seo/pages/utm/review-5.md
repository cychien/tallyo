# Review: http://localhost:4331/zh-tw/growth/utm/

## Verdict

Verdict: pass

附帶條件：下面三個缺陷都是小修，沒有一個破壞 brief 的承諾；第 1 項建議在發布前改掉，因為它是頁面上唯一一句和產品實測行為對不上的比較。

## Scores

| criterion | score (1-10) | evidence |
|---|---|---|
| Does the searcher's task first | 8 | 手機 390 寬第一屏（約 515 到 680 CSS px）就出現粗體定義「UTM 是加在網址問號後面的一組追蹤參數...」，緊接「先說重點」（全名 Urchin Tracking Module、3 個必填、小寫、連到產生器的錨點），範例網址圖在 H2「UTM 是什麼？」下方約 1,250 px。扣分：範例網址與產生器都不在第一屏，產生器在手機約第 5 屏（y=4,605）才出現；有「先說重點」的錨點連結補上，所以只扣 2 分。 |
| Matches the format that wins the results page | 9 | guide 長文，H1 一個，9 個 H2 對應 brief 的 9 節，順序同競品（定義、沒加會怎樣、5 參數、產生、命名、規則、檢查、報表、FAQ）。FAQ 6 題涵蓋 PAA 的「UTM 是什麼的縮寫」「UTM 免費嗎」（頁面寫成「UTM 要錢嗎？」）。7 分鐘閱讀，長度落在前 10 名 2,300 到 4,100 字的範圍。扣分：FAQ 沒有 FAQPage 結構化資料（JSON-LD 只有 Organization、Article、BreadcrumbList），非必要，不算缺陷。 |
| Proof: real screenshots and data | 7 | 兩張真實 Demo 截圖：builder-zh-TW.png（UTM 產生器，欄位提示團隊用過的 instagram、line、newsletter，下方「儲存的網址」）與 campaign-sources-zh-TW.png（依 utm_campaign 分組、營收排行），圖說都註明「模擬資料／Demo 的模擬數據」，符合 site.md 規則。缺：brief 自己列的「短連結列表截圖」沒有，頁面卻寫「每條短連結帶來幾筆訂單」「每位網紅一個 QR code」，沒有畫面佐證（見缺陷 3）。 |
| Something the top 10 does not have | 9 | 前 10 名沒有任何互動工具，本頁有；產生器在原始 HTML 就預先渲染（預設值 line / social 會顯示「Organic Social」），不靠 JS 也讀得到。實測輸入 Facebook、fb_ads 後即時改寫網址與管道。台灣 12 列命名表（LINE 群發、LINE 圖文選單、IG 限動、IG 簡介、Threads、網紅、簡訊、QR code 等）每列附管道，並對照 ingest/channel.ts 與 channel-rules.ts：sms、newsletter、threads、line 的歸類都與程式一致。「LINE、IG 為什麼變直接」用 App 內建瀏覽器解釋，是 serp.md 列的缺口。 |
| Readable on a phone | 7 | 390 寬、DPR 2 實測：scrollWidth = 390，沒有橫向捲動，產生器欄位兩欄排列、輸入框夠大、網址結果區可換行。扣分：12 列命名表在手機變成 12 張卡片，從 y=5,882 到 7,832 共約 1,950 px；每張卡的 source、medium、content 是自由換行的 chip，位置每列不同（缺陷 2）。範例網址圖的「?」「&」在窄螢幕會落在行尾，可接受。 |
| Internal links | 8 | 原始 HTML 內有：頁首「資源」選單與頁尾的 /zh-tw/growth/、/zh-tw/pricing/、公開 Demo、註冊連結、/zh-tw/blog/google-analytics-alternatives/。反向連入：/zh-tw/growth/（總集頁）、/zh-tw/features/、/zh-tw/、google-analytics-alternatives 文章（git diff 已加「不熟 UTM 的話，可以先看...」）都已出現 /zh-tw/growth/utm/；sitemap 已含本頁。扣分：brief 規定的 /zh-tw/blog/ 列表頁與 /zh-tw/features/sources/ 沒有連入（blog 列表沒有，features/sources、features/links 兩頁實測也沒有），來源分析與短連結功能頁正是最相關的反向連結。 |
| Every claim checkable | 7 | 產品事實都能對到 site.md 的來源：App 內建瀏覽器認出 LINE、FB、IG（channel-rules.ts IN_APP_BROWSERS）、AI 管道含 Claude、Gemini（channel-rules.ts 第 148、169 行）、短連結 302 帶 UTM、可依 link 維度分組（src/features/sources/search.ts RANKED_DIMENSIONS 含 "link"）。價格、Free 1 萬事件、14 天試用都附「2026 年 11 月 29 日查詢」。Google 的說明連結 3 個。沒來源的：「UTM 的值有分大小寫」「少了任何一個，報表對應欄位就會顯示 (not set)」兩句是 GA4 行為，頁面沒有附說明頁；「LINE 用 App 內建瀏覽器...常常不帶上一頁網址」已用「常常」保留餘地。另一句比較見缺陷 1。沒有客戶見證，也沒有編造數字。 |

## Defects

### 1. 產生器的比較宣稱超過實測行為

- Where: 第 4 節「直接產生 UTM 連結」最後一段，以及第 5 節「廣告的 medium 一定要帶 paid」。
- Observation: 「你也可以用 Google 的 Campaign URL Builder，欄位是一樣的；差別在它不會告訴你連結最後會被歸到哪個管道，medium 寫錯也不會提醒。」實測在頁面產生器填 utm_source = `Facebook`、utm_medium = `fb_ads`：結果只顯示「Organic Social · 自然社群」加一行「建議全部用小寫」，網址仍是 `utm_source=Facebook&utm_medium=fb_ads`，沒有任何 medium 寫錯的提醒；而同一頁第 5 節明說 `fb_ads` 是錯的，會讓廣告混進免費社群。產生器只在管道落到 Unassigned 時才提示改 medium。
- Why it matters: 讀者會以為工具會替他擋下「付費廣告被記成免費社群」這個最常見的錯，結果最常見的錯法剛好沒被擋；這句和實測對不上，是頁面最大的信任風險，也是與 Google 工具唯一的對比。
- Smallest fix: 把那句改成只說有證據的差別，例如「差別在它不會告訴你連結會被歸到哪個管道」，刪掉「medium 寫錯也不會提醒」；或在產生器對 medium 含 ads、ad、fb_ads 這類字但管道是 Organic Social 時加一行提示（需改 UtmBuilder 的規則，並以測試固定）。
- Preserve: 產生器用 ingest/channel.ts 的 classifyChannel 的事實與「和 Tallyo 收資料時用的是同一套程式」那句；大小寫提醒；預先渲染預設結果。

### 2. 命名表在手機變成 12 張卡片，核心欄位難以橫向比較

- Where: 第 5 節「台灣常見管道怎麼命名？」手機版（y=5,882 到 7,832）。
- Observation: 每列是「標題 / 會歸到的管道 Organic Social  utm_source line / utm_medium social / utm_content 例子 broadcast_1201」，chip 自由換行，例如「會歸到的管道 Organic Social」與「utm_source line」在同一行，「utm_medium」與「utm_content 例子」換到第二行；Facebook 廣告那列又因為 `paid_social` 較長，換行位置和上一列不同。
- Why it matters: 搜尋者要的是「我要發 IG 限動，source、medium 填什麼」，需要在手機上快速掃讀並複製兩個值；現在每列排版不同，約 2,000 px 的捲動中很難一眼對齊 source 與 medium，這是本頁最有差異化的內容，卻在占多數的手機流量上最難用。
- Smallest fix: 手機卡片改成固定兩列排版：第一列標題加管道標籤；第二列 `source` 與 `medium` 兩個等寬格；content 放第三列一行小字。或在卡片內用 grid 固定三欄標籤。不要改桌機表格。
- Preserve: 桌機 5 欄表格（實測 1440 寬排版整齊）；12 列內容與管道；表格在原始 HTML 內仍是 table 元素。

### 3. 短連結與每位網紅的成效沒有畫面佐證

- Where: 第 8 節「發出去之後去哪裡看成效？」第 3 到 4 段。
- Observation: 「想再多給每位網紅一個 QR code，可以在 Tallyo 的 UTM 產生器切到『短連結』...來源分析也能直接依短連結分組，看每條連結各帶來幾筆訂單。」「分組依據也可以換成 utm_source、utm_medium 或 utm_content，比較同一檔活動裡每位網紅帶來的營收。」這兩段後面沒有截圖；唯一的成效圖是依 utm_campaign 分組。brief 的 Missing 清單已列「短連結列表截圖」，寫作階段沒補上。
- Why it matters: brief 的承諾是「發出去之後看得到每個管道、每個活動帶來的成效」，並把「每位網紅一條短連結各自算訂單」當作競品沒有的內容；現在這部分只有文字，讀者看不到產品真的做得到，也與 site.md「Use a real screenshot where one exists」不一致。文字內容本身有來源（site.md、search.ts 的 "link" 維度），所以不是失實，是證據不足。
- Smallest fix: 從 Demo 截一張來源分析依「短連結」或 utm_content 分組、指標為營收的圖，圖說註明「Demo 的模擬數據」，放在「分組依據也可以換成...」那段後面。
- Preserve: 現有兩張截圖與圖說中的模擬資料註記；「Demo 不用註冊」的連結。

## Parent comparison

no parent。這是新頁（brief 的 Action: create a new page，Search Console 90 天內只有 5 次曝光，沒有頁面排名或鎖定這個字），沒有被取代或複製的頁面，所以沒有遺失的區塊。一併確認被改動的既有頁面沒有退步：google-analytics-alternatives.mdx 的 git diff 只在「內建短連結產生器」那一條多加了一個連到本頁的括號說明，原有文字與連結全部保留。
