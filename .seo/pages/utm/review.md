# Review: http://localhost:4331/zh-tw/growth/utm/

## Verdict

Verdict: pass

## Scores

| criterion | score (1-10) | evidence |
|---|---|---|
| Does the searcher's task first | 9 | 手機 390 px 第一屏就是 H1、說明、作者，往下約 500 px 處（目錄已預設收合）是粗體定義「UTM 是加在網址問號後面的一組追蹤參數，用來告訴網站分析工具：這位訪客是從哪個平台、哪種管道、哪一檔活動點進來的」，接著「先說重點」框寫全名、3 個必填、小寫規則，並指向產生器。爬蟲拿到的原始 HTML 同樣先出現這段，不靠 JavaScript。產生器在全文約 40% 處（桌面 y=4,600 of 11,211），要做連結的人有「往下到 UTM 產生器」的錨點。扣 1 分：「UTM」單字的混義（虛擬機、資安）只靠 title 的「是什麼」和第一句的「追蹤參數」區隔，沒有一句明講「這裡不談統一威脅管理」。 |
| Matches the format that wins the results page | 9 | serp.md 的勝出形式是 2,300 到 4,100 字的教學長文：定義加範例網址、5 參數表、命名規則、發送前檢查、GA4 報表位置、FAQ。本頁 9 個 H2 全部對上，含 serp.md 的 Keep 清單（必填標示、小寫、自己點一次、QR code 掃一次、免費嗎／SEO／短網址三題 FAQ）。本頁約 7 分鐘閱讀，沒有灌水。title 53 單位、description 128 單位，H1 一個，canonical 指向自己，Article 加 BreadcrumbList 結構化資料。 |
| Proof: real screenshots and data | 7 | 有兩張真實 Demo 截圖並註明模擬數據（「示範帳號的模擬資料，非真實客戶」「Demo 的模擬數據」），alt 具體；產生器是真的可操作，我實測：Facebook 大寫會出現小寫提醒、「fb ads」出現空格提醒、flyer/qr 顯示 Unassigned 並解釋、清空 campaign 會顯示「填完 3 個必填欄位後顯示」。扣分：(1) 兩張截圖原寬 880 px，手機縮到約 350 px，表格與欄位文字約 4 到 5 px，讀不到，圖說也沒有「點圖放大」的提示；(2) brief 的 Missing 清單要的短連結列表與 QR code 畫面沒有截圖，頁面卻有一整段在講短連結與 QR code。 |
| Something the top 10 does not have | 9 | serp.md Gaps 的四項都補了：能即時顯示「會被歸到哪個預設管道」的內嵌產生器（前 10 名沒有任何一頁有互動工具）、12 列台灣管道命名表（LINE 群發、圖文選單、IG 簡介、Threads、網紅、簡訊、QR code）、LINE／IG 內建瀏覽器為什麼變成「直接」、依活動看營收與每位網紅各算訂單。沒有客戶見證或編造數字。 |
| Readable on a phone | 7 | emulate 390x844 後 scrollWidth 等於 390，沒有橫向捲動；三張表在手機都改成直式卡片，命名表 1,270 px 長但每列清楚；產生器欄位雙欄排列、長網址會換行；底部聊天小工具沒有蓋住內容。扣分：截圖在手機上不可讀（見上）；第一張「沒加 UTM」表每一列都重複印一次「沒加 UTM 時常見的結果」六次，佔掉約三分之一的列高；LINE 群發與圖文選單兩列填法完全相同。 |
| Internal links | 7 | 進站連結齊全：首頁與 /zh-tw/features/ 來源分析的標籤「用 UTM、活動、進站頁篩選」、Growth 101 總集頁、blog 列表入口、google-analytics-alternatives 文內括號，以及頁首資源選單與頁尾；sitemap 也收了本頁。扣分：本頁正文沒有連到任何產品功能頁（/zh-tw/features/sources/、/zh-tw/features/links/、/zh-tw/use-cases/influencers/），只連 Demo、註冊、價格、GA 替代方案文；回到 Growth 101 總集頁也只有頁首頁尾與結構化資料裡的 breadcrumb，頁面上沒有可見的麵包屑。 |
| Every claim checkable | 7 | 產品面的主張都對得上 site.md 或程式：App 內建瀏覽器歸到 Organic Social（ingest/channel-rules.ts）、短連結帶 UTM 轉址、來源分析可依 utm_campaign 與短連結分組（src/features/sources/search.ts RANKED_DIMENSIONS 含 link 與 campaign）、AI 管道含 Claude 與 Gemini（channel-rules.ts）、價格有查詢日期。沒有編造的數字、客戶或測試。扣分：第 2 節「沒加 UTM 時各管道怎麼被記」整張表，以及第 6 節「一定要帶 paid」，是對 GA4 行為的斷言，頁面上沒有來源、沒有實測，而且表內互相矛盾（見缺失 1）。 |

## Defects

### 1. 「沒加 UTM 會怎樣」表格的斷言沒有來源且互相矛盾

- Where: 第 2 節表格第 2 列與第 4 列；第 5 節「幾個值得注意的地方」第 2 點；第 6 節第 3 點。
- Observation: 第 2 列寫「IG 限時動態、個人簡介連結 / 一樣在 App 內建瀏覽器打開，常變成直接流量」，第 4 列卻寫「網紅、團購主的貼文 / 五位網紅都記成 instagram.com，混在同一列」。同一個 IG 的連結，一列說算直接，一列說算 instagram.com，沒有來源，也沒有說這是哪個工具、哪個條件下的結果。FB 那列「都只看得到 facebook.com」同樣沒有依據。第 5 節寫「廣告的 medium 一定要帶 paid」，但第 6 節與產生器都說 cpc 也算付費。
- Why it matters: 這張表是本頁相對前 10 名的差異點（serp.md 寫只有 ethorx 帶過一句），也是 Google AI Overview 最可能引用的段落；讀者會把它當成事實去對照自己的報表，對不上時就失去對整頁的信任。house rule 要求沒有來源的比較不寫。
- Smallest fix: 表頭或表上方補一句限定，例如「以下是常見情況，實際會因 App 版本與分析工具而異；你可以在報表的來源欄對照自己的資料」；第 4 列改成不和第 2 列衝突的說法（例如「來源多半只顯示平台網域，分不出是哪一位網紅」，不指定 instagram.com）；第 5 節那一點改成「廣告的 medium 要用 paid 開頭或含 cp 的字（如 paid_social、cpc）」。若能用 Tallyo 本機實測一次 LINE 與 IG 內建瀏覽器並把結果寫成一句，更好。
- Preserve: 表的六列推廣方式、LINE 與 IG 內建瀏覽器被算成直接流量的整體論點、Tallyo 會從內建瀏覽器認出平台但分不出活動的那一段（有程式為證）。

### 2. 兩張產品截圖在手機上讀不到

- Where: 第 6 節「UTM 產生器」截圖（builder-zh-TW）與第 8 節「來源分析」截圖（campaign-sources-zh-TW）。
- Observation: 兩張都是 880 px 寬的整個畫面，390 px 手機上顯示寬度約 350 px，欄位名稱、表頭與數字約 4 到 5 px。圖說寫「每檔活動帶來多少營收一目了然」，但手機上看不到任何一個營收數字；圖說也沒有提示可以點開看大圖。
- Why it matters: 這兩張是本頁「看得到每個管道、每個活動帶來的成效」這個承諾的唯一畫面證據；台灣讀者多半用手機讀，證據在手機上等於不存在。
- Smallest fix: 來源分析那張裁成只含表格前 4 欄（utm_campaign、訪客、營收、較前期）與前 5 列，以 2x 重新截圖，讓手機上文字約 10 px 以上；產生器那張裁成「utm_source 下拉提示」一區；兩張圖說結尾加「點圖看大圖」。截圖仍要來自 Demo 並保留「Demo 的模擬數據」。
- Preserve: 真實產品畫面、模擬數據的註明、具體的 alt 文字、點圖開原圖的連結、lazy loading 與固定寬高（CLS 目前 0）。

### 3. 正文沒有把讀者帶到對應的產品功能頁

- Where: 第 8 節「發出去之後去哪裡看成效」中「在 Tallyo 的來源分析」「UTM 產生器切到短連結」「每位網紅一個 QR code」三處；以及頁面頂部沒有回到 Growth 101 的可見連結。
- Observation: 全文 26 個內部連結，除了導覽與頁尾，正文只有 /zh-tw/blog/google-analytics-alternatives/ 與 /zh-tw/pricing/；來源分析、短連結、網紅的功能頁都沒有連（頁尾那份是共用列表，不帶錨點文字）。回到 /zh-tw/growth/ 只有頁首「資源」選單、頁尾，與只在 JSON-LD 裡的 BreadcrumbList。
- Why it matters: 讀者讀到「來源分析依營收排行」「附 QR code 的短連結」想多了解時沒有下一步，只能直接註冊或打開 Demo；Google 也少了從本頁連到功能頁的上下文連結，那些頁面與「UTM」這個主題的關聯只能靠首頁一個標籤。
- Smallest fix: 第 8 節三處各加一個正文連結：「來源分析」連 /zh-tw/features/sources/、「短連結」連 /zh-tw/features/links/、「每位網紅」連 /zh-tw/use-cases/influencers/；文章頂部在作者列上方加一行可見的麵包屑「Growth 101 / UTM 是什麼」連 /zh-tw/growth/。
- Preserve: 現有的 Demo、免費開始、價格與 GA 替代方案文連結及其錨點文字；不要在第 1 到 7 節加產品連結，那裡要先把 UTM 本身講完。

## Parent comparison

no parent。本頁是新頁，沒有被取代或複製的頁面，不需逐塊比對。順帶檢查本頁同次改動碰到的既有頁面，沒有失去內容：google-analytics-alternatives.mdx 只在「內建短連結產生器」那一點末尾加了一個括號連結，其餘不變，該頁的 hreflang（zh-Hant、zh-Hans、en、x-default）與 BlogPosting 結構化資料都還在；ArticlePage 的目錄改成可收合的 details 並在原始 HTML 保持展開；Nav 與 Footer 只新增 Growth 101 入口；本頁只有繁中版，所以 hreflang 只列 zh-Hant 且不輸出 x-default，與 brief「本篇只做 zh-TW」一致。
