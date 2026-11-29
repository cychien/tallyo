# Review: http://localhost:4331/zh-tw/growth/utm/

## Verdict

Verdict: fail

理由：頁面有兩處沒有來源的第三方行為宣稱（電子報開信歸類、ChatGPT 流量「沒辦法」加 UTM），其中 ChatGPT 那句與本站自己的程式碼矛盾；另有一張 Demo 截圖的圖說沒有依 site.md 規則註明「模擬數據」。這些都是小修，修完即可再審。其餘（搜尋任務優先、內嵌產生器、命名表、內部連結）品質很高，不需要重寫。

## Scores

| criterion | score (1-10) | evidence |
|---|---|---|
| Does the searcher's task first | 8 | 手機 390 寬第一屏就看到 H1、說明和粗體定義句「UTM 是加在網址問號後面的一組追蹤參數」，同屏之後接「先說重點」，且明說是行銷追蹤參數；產生器在第 4 節，離頁首約 4,880px（手機約 5.8 屏），但「先說重點」和目錄都有直達連結，可接受。扣分：dek 與 meta description 完全相同，佔掉手機第一屏約三分之一。 |
| Matches the format that wins the results page | 9 | 教學長文，章節順序與 serp.md 的 Recurring sections 一致（定義、沒加會怎樣、5 參數、產生、命名、檢查、報表、FAQ）；9 個 H2 加 6 個 H3，單一 H1，Article 與 BreadcrumbList 結構化資料齊全。 |
| Proof: real screenshots and data | 6 | 有 2 張真實 Tallyo 介面截圖（builder-zh-TW.png、campaign-sources-zh-TW.png），來源分析那張圖說有「Demo 的模擬數據」；產生器那張圖說只寫「範例帳號的示範連結」，沒註明模擬數據，圖中還露出「19 秒前」「1 分鐘前」這類現場建立的痕跡。沒有 GA4 報表截圖，而前 10 名普遍有；「報表→獲客→流量開發」只有文字。短連結與 QR code 在內文大篇幅描述，截圖裡只看得到頂端的分頁。 |
| Something the top 10 does not have | 9 | 內嵌產生器在無 JavaScript 的原始 HTML 就有欄位與預設結果，互動時即時算出管道；我用 ingest/channel.ts 的 classifyChannel 逐列核對命名表 12 列（line/social、facebook/paid_social、flyer/qr 為 Unassigned、sms/sms 為 SMS、newsletter/email 為 Email、facebook/fb_ads 為 Organic Social 等），與頁面全部一致。台灣管道命名表、App 內建瀏覽器解釋、依活動看營收，都是 serp.md 列出的缺口。 |
| Readable on a phone | 6 | 390 寬沒有橫向捲動（scrollWidth 390），表單、複製鈕、結果區排版整齊。但命名表在手機被拆成 12 張卡片，每張重複「會歸到的管道／utm_source／utm_medium／utm_content 例子」四列標籤，該節 H2 到下一個 H2 高 2,664px，占全頁 14,408px 的 18%；而這是讀者最需要複製、比較的表。 |
| Internal links | 8 | 原始 HTML 內連到 /zh-tw/growth/、/zh-tw/blog/google-analytics-alternatives/、/zh-tw/pricing/、公開 Demo、註冊；被連入：首頁、/features/、舊比較文、Growth 總集頁、頁首「資源」、頁尾、blog 列表，且出現在 sitemap（含 lastmod）。缺口：/zh-tw/use-cases/influencers/ 和 /zh-tw/features/links/、/features/sources/ 只連到總集頁，沒有直接連到本文，而網紅與短連結正是本文的賣點。 |
| Every claim checkable | 5 | Tallyo 功能（內建瀏覽器歸 Organic Social、短連結 302 帶 UTM、小寫與底線正規化、Free 1 萬事件與 Growth 14 天，附 2026 年 11 月 29 日）都對得上 site.md 與程式碼。但下列沒有來源：電子報「有的算參照連結，有的算直接」；FAQ「ChatGPT 帶來的流量……不用，也沒辦法，因為那些連結是 AI 自己產生的」（ingest/channel-rules.ts 第 169 行把 utm_source 的 chatgpt、chatgpt.com、claude、perplexity 列為 AI 來源，表示這些連結常自帶 UTM，與頁面說法矛盾）；GA4 報表路徑與欄位名只有敘述。 |

## Defects

### 1. 兩處第三方行為宣稱沒有來源，其中一處與本站程式碼矛盾

- Where: 第 2 節表格「電子報」列；第 9 節 FAQ「ChatGPT 帶來的流量也要自己加 UTM 嗎？」
- Observation: 「看收件人用哪個信箱 App 開信，有的算參照連結，有的算直接」；「不用，也沒辦法，因為那些連結是 AI 自己產生的。」
- Why it matters: house rules 規定沒有來源的比較、說法不寫。ChatGPT 那句讀者會照字面理解成「AI 流量不可能帶 UTM」，但 channel-rules.ts 把 utm_source=chatgpt 等當成可辨識的來源，等於本站自己的產品就預期這些連結會帶 UTM；說「沒辦法」若不正確，會損傷整頁（尤其是自稱 Tallyo 規則與 GA4 一致）的可信度，也是 AI Overview 可能引用的一段。
- Smallest fix: FAQ 改成只陳述有來源的部分，例如「不需要自己加。Tallyo 會把從 ChatGPT、Perplexity、Claude、Gemini 這類 AI 工具點進來的訪客歸到獨立的 AI 管道，不論連結有沒有帶 UTM」，並確認 ingest/channel-rules.ts 的 ai 網域清單（claude.ai、gemini.google.com 等）與 SOURCE_NAMES.ai 後再寫；電子報那一列改成「各信箱 App 帶不帶上一頁網址不一定，常被算成直接」，或刪掉「參照連結」那半句，除非能附上來源連結。
- Preserve: FAQ 的問題標題與「Tallyo 歸到獨立 AI 管道」這個有程式碼依據的事實；表格其他列與欄位結構。

### 2. 命名表在手機變成 2,664px 的重複卡片

- Where: 第 5 節「台灣常見管道怎麼命名？」12 列命名表（手機 390 寬）
- Observation: 每列被拆成卡片，如「LINE 官方帳號群發 / 會歸到的管道 Organic Social / utm_source line / utm_medium social / utm_content 例子 broadcast_1201」，12 張共約 2,664px，占全頁 18%；讀者要比較 Facebook 免費與付費只能一路往下捲。
- Why it matters: 手機是台灣 LINE、IG、小編的主要閱讀場景，也是本頁最想被複製與比較的內容；過長的捲動讓人看不到全貌，也拖低停留與完讀。
- Smallest fix: 在 Table 元件的窄螢幕樣式中，這張表改成每列兩行（第一行列名加管道，第二行 source / medium 並排顯示），或讓這張表在手機保持表格並橫向捲動；utm_content 例子欄在手機可隱藏，因為同一段已說明 content 的寫法。目標是 12 列控制在約 1,200px 內。
- Preserve: 桌面版五欄表格、12 列的內容與順序、每個值的 code 樣式、與 classifyChannel 一致的管道標示；其他頁面使用 Table 元件的樣子不能被這個調整改壞（先看 blog 比較文的表）。

### 3. 產生器截圖的圖說沒註明模擬數據，圖中有現場建立的痕跡

- Where: 第 6 節 Shot「utm/builder」圖說
- Observation: 圖說寫「（範例帳號的示範連結）」；圖中「儲存的網址」顯示「19 秒前」「1 分鐘前」與機構名「小森生活」，欄位全空且下拉選單蓋住媒介欄。
- Why it matters: site.md 規定「Demo 截圖一律註明是模擬數據」，且沒有客戶資料可引用；讀者可能把「小森生活」當成真實客戶案例。截圖也沒有展示正文強調的「短連結」與 QR code 的結果畫面，所以這張圖證明的只是欄位提示，不是團隊共用的命名。
- Smallest fix: 圖說改成「……（Demo 的模擬數據，非真實客戶）」；重截一張把來源欄填好（例如 instagram）、「短連結」分頁開著並顯示 QR code 的畫面，儲存列表的時間用較舊的資料，alt 同步更新。
- Preserve: 圖片檔名與 `of="utm/builder"` 路徑、解析度 880px 與 lazy loading、alt 中對提示值（instagram、line、newsletter）的描述（若新圖仍有就保留）。

## Parent comparison

no parent。這是新頁，brief 的 Action 為 create，沒有被取代或複製的頁面，無遺失內容。唯一被改動的既有頁是 website/src/content/blog/zh-tw/google-analytics-alternatives.mdx，只在「團隊共用的 UTM 產生器」那句後多加一個連到本頁的括號，原句其餘文字不變（git diff 僅 1 行變動），沒有掉東西。
