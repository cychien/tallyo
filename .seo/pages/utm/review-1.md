# Review: http://localhost:4331/zh-tw/growth/utm/

## Verdict

Verdict: pass

這是新頁面 (brief 的 action 是 create，沒有 parent)，所以沒有被丟掉的內容。四項會判定為 fail 的條件都沒有觸發：沒有數字、價格、測試或客戶見證缺來源；定義和範例網址在第一屏就出現；brief 承諾的「做出正確連結、知道歸到哪個管道、發出去後看得到成效」都兌現。下面三個缺陷要在發布前修，但都不改變結論。

## Scores

| criterion | score (1-10) | evidence |
|---|---|---|
| Does the searcher's task first | 8 | 桌面版 H1 後馬上是粗體定義句「UTM 是加在網址問號後面的一組追蹤參數…」，接著 Note「先說重點」和範例網址圖解。手機 390 寬時 H1、副標、作者列、9 項目錄佔滿第一屏，正文定義句從約 842px 才開始 (螢幕高 844)，只靠副標的定義撐住 (缺陷 3)。 |
| Matches the format that wins the results page | 9 | serp.md 的贏家是 2,300 到 4,100 字的教學長文，章節順序 (定義、沒加會怎樣、5 參數、產生、命名、規則、檢查、看成效、FAQ) 與 brief 的 9 節一致，FAQ 涵蓋 PAA 的「縮寫」「免費嗎」。頁面約 7 分鐘閱讀，6,345 字元，原始 HTML 就有內文 (tech.md)。 |
| Proof: real screenshots and data | 6 | 有一張真實 Demo 截圖 campaign-sources-zh-TW.png (依 utm_campaign 分組、指標營收，圖說註明「Demo 的模擬數據」，alt 與畫面相符)。但 outline 承諾的 builder-zh-TW.png (Tallyo UTM 產生器畫面) 沒有做，src/assets/blog/utm/ 只有一個檔案；頁面談到的團隊共用已存連結、自動轉小寫、短連結各自算訂單都沒有畫面佐證 (缺陷 2)。 |
| Something the top 10 does not have | 9 | 內嵌的 UtmBuilder 用 ingest/channel.ts 的 classifyChannel 即時顯示會歸到的管道 (我在頁面上看到預設值顯示 Organic Social · 自然社群)，serp.md 指出前 10 名沒有任何互動工具；另有 12 列台灣管道命名表 (含 LINE 圖文選單、IG 簡介、Threads、簡訊、QR code)、App 內建瀏覽器的解釋、依活動看營收。表中 12 列的歸類我對照 classifyChannel 的規則逐列核對，都一致 (例如 sms 與 flyer/qr 分別是 SMS 與 Unassigned)。 |
| Readable on a phone | 6 | 390 寬沒有橫向捲動 (scrollWidth 390)，產生器欄位與按鈕易點，CLS 0。扣分：命名表在手機要橫向捲動，最重要的「會歸到的管道」欄在螢幕外 (缺陷 1)；產生器要往下捲 6 個欄位才看得到管道結果；目錄佔掉第一屏 (缺陷 3)。 |
| Internal links | 8 | 進來：/zh-tw/growth/ 總集頁、頁首「資源」選單和頁尾 (我抓到 Growth 101 連結)、/zh-tw/blog/google-analytics-alternatives/ (3 處含新加的 UTM 說明)、/zh-tw/features/ (「用 UTM、活動、進站頁篩選」)、sitemap 含本頁與 hreflang。出去：公開 Demo、sign-up、價格、GA 替代方案文章、GA4 與 Google 官方說明。小差異：brief 要 /zh-tw/features/ 的 anchor 是「UTM 是什麼」，實際是「用 UTM、活動、進站頁篩選」；/zh-tw/blog/ 只連到總集頁，沒直達本頁 (brief 允許)。 |
| Every claim checkable | 7 | Tallyo 功能句 (小寫與底線轉換、短連結帶完整 UTM 轉址、LINE/FB/IG 內建瀏覽器歸 Organic Social、AI 管道含 ChatGPT、Perplexity、Claude、Gemini) 都對得上 site.md 與 ingest 程式碼 (channel-rules.ts 的 ai 清單含 claude、gemini)；Free 每月 1 萬事件與 14 天試用對得上 site.md 的價格段；SEO 與 GA4 的說法附 Google 官方連結；頁面沒有客戶見證或無來源數字。扣分：幾句 GA4 行為沒來源，例如「少了任何一個…報表上對應的欄位就會顯示 (not set)」、「UTM 的值有分大小寫」、「電子報…有的算參照連結，有的算直接」、「ChatGPT…不用，也沒辦法」；Free 方案額度寫在結尾但沒標查證日期 (house rules 要求價格附日期)。 |

## Defects

### 1. 手機上命名表看不到最重要的「會歸到的管道」欄

- Where: 第 5 節「台灣常見管道怎麼命名？」的 5 欄表格，欄序為推廣方式、utm_source、utm_medium、utm_content 例子、會歸到的管道。
- Observation: 390px 寬時表格寬 560 到 571px，容器裡橫向捲動；我截圖看到只露出「推廣方式、utm_source、utm_medium」和被切掉的「utm_co」，「會歸到的管道」欄完全在螢幕外，也沒有捲動提示。序言卻寫「照著填就會歸到正確的管道」。
- Why it matters: serp.md 的缺口就是「沒有一頁告訴讀者這條連結會歸到哪個管道」，手機讀者 (小編、老闆多半在手機上看) 看這張表時拿不到這個差異點，只剩一般的命名建議。
- Smallest fix: 手機寬度下把「會歸到的管道」放到第 2 欄 (或把管道名稱併進第一欄的第二行)，讓 source、medium 與管道在不橫向捲動時同屏；桌面欄序不變。
- Preserve: 12 列內容與歸類結果 (已對照 classifyChannel 確認)、第一欄固定與橫向捲動的行為、桌面版版面。

### 2. 缺 Tallyo UTM 產生器的真實截圖，團隊共用與短連結的說法沒有畫面佐證

- Where: 第 4 節與第 6 節「如果不想自己維護試算表，Tallyo 的 UTM 產生器會把值自動轉成小寫…」，以及第 8 節「依短連結分組，看每位網紅那條連結各帶來幾筆訂單」。
- Observation: outline.md 的 Images 段承諾 website/src/assets/blog/utm/builder-zh-TW.png (「Tallyo 的 UTM 產生器，整個團隊共用同一份已存連結」)，檔案不存在；brief 的 Missing 清單 (產生器畫面、短連結列表) 只補了一張依活動篩選的來源排行。site.md 的規則是「Use a real screenshot where one exists」，這兩個畫面在 App 與 Demo 都能截。
- Why it matters: 頁面最後一半是在說服讀者「用 Tallyo 管理 UTM 與短連結」，但這些功能只有文字；整頁唯一的 Tallyo 介面圖是來源排行，產生器和短連結看不到，也沒有網紅一條連結各算訂單的畫面。
- Smallest fix: 從公開 Demo 或本機 App 截 Tallyo 的 UTM 產生器 (含團隊已存連結與值的提示)，放在第 6 節規則清單後面或第 8 節，用 Shot 元件，alt 與圖說照 outline，圖說註明模擬數據；若短連結列表也有畫面，加在第 8 節「依短連結分組」那句旁。
- Preserve: 現有來源排行截圖與圖說、「Demo 的模擬數據」標註、不在圖中放任何無來源數字、alt 文字描述畫面實際內容。

### 3. 手機第一屏被目錄佔滿，正文定義句落在第一屏邊緣

- Where: 頁首 H1、副標、作者列與「目錄」區塊，位於粗體定義句 (正文第一段) 之前。
- Observation: 390x844 時，H1 兩行、四行副標、作者與日期、9 項目錄 (其中第 2 項折兩行) 合計約 815px，「UTM 是加在網址問號後面的一組追蹤參數…」的粗體定義句從約 842px 才開始，剛好在螢幕外；範例網址圖解與「先說重點」在更下面。
- Why it matters: house rules 與 brief 都要求第一段就給定義與範例網址 (AI Overview 也這樣答)；手機讀者第一屏看到的是目錄，要捲動才見到答案，且「utm」這個字混了虛擬機與資安的意思，越早出現「行銷追蹤參數」越能留住人。
- Smallest fix: 在手機寬度把目錄預設收合成一行「目錄」摘要 (用 details)，或在所有寬度讓定義段與「先說重點」排在目錄前面；兩個做法擇一，不改標題與錨點。
- Preserve: 副標 (meta description 同文)、9 個錨點連結與 toc 的 aria-labelledby、桌面版版面與 7 分鐘閱讀的資訊。

## Parent comparison

no parent。brief 的 Action 是 create (Search Console 90 天內只有 5 次曝光，沒有頁面排名或鎖定這個字)，log.md 與 page.json 也記 url 為 null。其他被修改的檔案我只核對與本頁相關的部分：google-analytics-alternatives.mdx 只多了一句連到本頁的說明，沒有丟掉原有內容；Nav、Footer 只是新增 Growth 101 連結與語言切換，Table.astro 的調整讓 5 欄以下的表格在桌面回到文字欄寬，也沒有改壞既有的 6 欄以上表格行為。
