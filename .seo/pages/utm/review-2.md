# Review: http://localhost:4331/zh-tw/growth/utm/

## Verdict

Verdict: fail

唯一的阻擋項是缺陷 1：在 390 px 的手機上，頁面最核心的兩張表（5 參數表、台灣管道命名表）把讀者要照抄的欄位切在螢幕外，沒有任何捲動提示，brief 的承諾「讀完能自己做出正確的 UTM 連結」在手機上做不到。其餘兩項缺陷不阻擋，但應一併修。沒有來源不明的數字或價格，也沒有父頁面遺失內容。

## Scores

| criterion | score (1-10) | evidence |
|---|---|---|
| Does the searcher's task first | 8 | H1 下方的 dek 與第一段粗體句直接定義「UTM 是加在網址問號後面的一組追蹤參數」，手機第一屏 (844 px) 就看得到定義；接著是範例網址圖解、「先說重點」4 點、跳到產生器的連結。扣分：產生器在手機上位於全頁約 34% 處 (scrollY 4160 / 12079 px)，桌機展開的目錄把正文定義推到第一屏底部 (y 約 800 / 900)。 |
| Matches the format that wins the results page | 8 | 教學長文，9 個 H2 與 brief 的 9 節逐節對上；5 參數表標出必填、命名表、規則、發送前檢查、GA4 報表路徑、FAQ 5 題涵蓋 PAA (縮寫、要錢嗎、SEO、大小寫、短網址) 與 ChatGPT。內文約 5,400 字 (含頁尾)，高於前 10 名的 2,300 到 4,100 字，但每節都回答真實問題，不算灌水。 |
| Proof: real screenshots and data | 6 | 只有 1 張 Tallyo 真實截圖 (來源分析依 utm_campaign 分組、切到營收)，圖說註明「Demo 的模擬數據」，alt 與畫面相符 ((無)、double11、line_oa_weekly、edm_202611 都在圖上)。但 brief 列為缺少的「UTM 產生器畫面」「短連結列表」沒有補，頁面卻大量講這兩個功能；且這張 880 px 的圖在手機上縮成約 350 px，數字小到看不清 (見缺陷 2)。 |
| Something the top 10 does not have | 9 | 內嵌產生器是前 10 名都沒有的。我用瀏覽器逐一測 14 組 source/medium，產生器結果與命名表 12 列全部一致 (line/social 為 Organic Social、facebook/paid_social 為 Paid Social、sms/sms 為 SMS、flyer/qr 為 Unassigned、facebook/fb_ads 為 Organic Social，與頁面文字「fb_ads 會混進免費社群」相符)；分類呼叫的是 ingest/channel.ts 的 classifyChannel。App 內建瀏覽器的說明、依活動看營收也是前 10 名沒有的缺口。 |
| Readable on a phone | 5 | 無橫向溢出，圖解、產生器欄位、字級都正常。但命名表在 390 px 只看得到前 2 欄，utm_medium 被切、utm_content 完全在螢幕外 (表寬 571 px，容器 390 px)；5 參數表的「要不要填」欄與例子欄被切。產生器的結果區在 6 個欄位下方，卡片頂端起算約 660 css px，改 source 或 medium 時結果在可視範圍外。 |
| Internal links | 6 | 進站連結齊全：首頁、/zh-tw/growth/、部落格 google-analytics-alternatives、/zh-tw/features/、頁首與頁尾、sitemap 皆有。features 頁的錨點是「用 UTM、活動、進站頁篩選」，不是 brief 寫的「UTM 是什麼」，但仍描述得出目的地。缺口：本頁講到短連結附 QR code、依來源分析分組、網紅各一條連結，卻沒有連到 /zh-tw/features/links/、/zh-tw/features/sources/、/zh-tw/use-cases/influencers/，這三頁也沒有連回本頁。 |
| Every claim checkable | 8 | Tallyo 的行為都能在 site.md 或程式碼找到來源：App 內建瀏覽器歸 Organic Social (channel-rules.ts)、AI 渠道含 Claude、Gemini (channel-rules.ts 的 ai 清單)、產生器自動轉小寫 (site.md)、方案價格有「2026 年 11 月 29 日查詢」且與 site.md 相符；GA4 報表路徑與參數說明連到 Google 官方頁。無來源的只有低風險敘述：「ChatGPT ... 不用，也沒辦法，因為那些連結是 AI 自己產生的」、「LINE 常常不帶上一頁網址」、「電子報有的算參照連結，有的算直接」。 |

Raw HTML (curl -A Googlebot) 檢查：HTTP 200；1 個 H1；title 與 description 與 brief 一致；canonical 與 hreflang (zh-Hant 自指) 正確，現在是 localhost 是預覽主機的緣故；JSON-LD 有 Article、BreadcrumbList、Organization；已進 sitemap；內文、兩張表、命名表、FAQ、圖說都在無 JavaScript 的 HTML 裡。產生器的輸出與管道欄位在原始碼裡是空的，要靠 JavaScript 填，Google 渲染後看得到，但沒有 JavaScript 的讀者只看到空白結果區。

## Defects

### 1. 手機上兩張核心表把讀者要抄的欄位切在螢幕外

- Where: 第 5 節「台灣常見管道怎麼命名？」的命名表 (欄位：推廣方式 | 會歸到的管道 | utm_source | utm_medium | utm_content 例子)；第 3 節「UTM 有哪 5 個參數？」的參數表 (參數 | 回答的問題 | 例子 | 要不要填)。
- Observation: 390 px 寬時，命名表 `.tbl` 容器寬 390、內容寬 571，欄位位置為 0-104、104-210、210-319、319-434、434-571，所以螢幕上只有「推廣方式」「會歸到的管道」和 utm_source 完整可見，表頭 utm_medium 被切成「utm_med」，「utm_content 例子」整欄看不到。參數表同樣被切，「要不要填」欄在螢幕外，例子欄只露出 `line`、`instagr`。表上沒有漸層或陰影等可左右滑動的提示。另外命名表第 3、4 列之間的分隔線從 x=104 才開始畫，左邊第一欄沒有線。
- Why it matters: 台灣小編多半在手機上讀，這兩張表就是頁面的賣點 (brief 的「Make ours」)。讀者看得到「LINE 官方帳號群發 | Organic Social」，卻看不到 medium 要填什麼，無從照抄，也看不出哪 3 個必填，brief 的承諾「讀完能自己做出正確的 UTM 連結」在手機上落空。
- Smallest fix: 在 600 px 以下把這兩張表改成堆疊卡片：命名表每列一張卡，標題是推廣方式，內容兩行 `utm_source=line`、`utm_medium=social`，右上角放管道標籤，utm_content 範例接在下面；參數表把「必填」或「選填」標籤放進參數儲存格 (例如 `utm_source` 旁加徽章)，把「回答的問題」與例子疊在同一格。保留 HTML 表格 (table 元素) 結構，只用 CSS 重排。順手補上分隔線從 x=0 開始。
- Preserve: 桌機上的表格樣式；12 列命名表每列的 source、medium、管道值 (已和 classifyChannel 逐一對過)；表格仍是真正的 HTML 表格 (table 元素)，爬蟲讀得到；必填與選填的區分。

### 2. 唯一的 Tallyo 截圖在手機上看不清，且產品主張缺少畫面佐證

- Where: 第 8 節「發出去之後去哪裡看成效？」的 Shot 圖；以及第 6 節與 FAQ 中提到團隊共用 UTM 產生器、短連結附 QR code 的段落。
- Observation: 圖片 880 x 641，手機上縮成約 350 px 寬，表格內的活動名與 NT$ 數字約 5 px，無法閱讀，也沒有點開放大。圖說寫「每檔活動帶來多少營收一目了然」，手機讀者其實看不到。頁面說「Tallyo 的 UTM 產生器會把值自動轉成小寫、空格換成底線，並在每個欄位提示團隊用過的寫法」與「每位網紅一條短連結，各自帶來幾筆訂單」，全頁沒有任何一張對應的產品畫面；brief 的 Proof 已列出「UTM 產生器畫面截圖」「短連結列表截圖」是缺項，寫作階段沒有補。
- Why it matters: 站台規則是有真實畫面就用真實畫面；沒有畫面的產品主張，讀者只能相信文字，而且這兩個功能正是註冊的理由。看不清的截圖等於證據沒有送達手機讀者。
- Smallest fix: 為手機提供裁切版 (只留 utm_campaign 排行前 4 到 5 列與欄名，放大字級)，或讓 Shot 點擊後開原尺寸圖；再從公開 Demo 或本機 App 截 1 張 UTM 產生器的欄位提示、1 張短連結列表 (含 QR code)，放在第 6 節與第 8 節對應處，圖說註明「Demo 的模擬數據」。
- Preserve: 現有圖說中的「(Demo 的模擬數據)」；alt 文字與畫面內容一致 (double11、line_oa_weekly、edm_202611)；不使用示意圖冒充真實介面。

### 3. 產生器在欄位未填完時給出誤導的管道，且手機上結果離輸入太遠

- Where: 第 4 節「直接產生 UTM 連結」的產生器。
- Observation: 把 source、medium、campaign 清空後，結果區顯示網址 `https://shop.example.com/winter-sale?utm_content=broadcast_1201`，「會被歸到的管道」顯示「Direct · 直接」，只有下方一行小字提醒 `utm_source、utm_medium、utm_campaign 三個都要填`。手機上 6 個欄位單欄堆疊，「你的 UTM 連結」與管道結果在欄位下方，距卡片頂端約 660 css px，編輯 source 或 medium 時，管道結果不在同一屏，看不到變化。
- Why it matters: 即時告訴你這條連結歸到哪個管道，是 brief 指定的、前 10 名沒有的差異點。未填完卻說「Direct」會讓人誤以為連結沒問題；手機上又看不到回饋，賣點就變成要捲動才找得到的功能。
- Smallest fix: 當 source、medium、campaign 任一個為空時，管道欄顯示「填完三個必填欄位後顯示」之類的待填狀態，而不是呼叫分類結果；手機上把結果區改成黏在產生器容器底部 (position: sticky; bottom: 0)，或把 utm_source 與 utm_medium 兩欄在手機上並排並把結果移到它們正下方。
- Preserve: 呼叫同一個 classifyChannel (結果必須和 Tallyo 報表一致)；所有警告文字；資料只在瀏覽器、不送出；複製按鈕；桌機版版面。

## Parent comparison

no parent。這是新頁面：brief 的 Action 是 create，.seo/inventory.csv 沒有任何 UTM 頁面，Search Console 沒有頁面排名這個字。已確認其他被改動的頁面只多了連到本頁的連結，沒有刪除內容：google-analytics-alternatives.mdx 只在「團隊共用的 UTM 產生器」後加了一個括號連結 (1 行改 1 行)，其餘為導覽、頁尾、首頁與部落格索引新增 Growth 101 入口。
