# Review: http://localhost:4331/zh-tw/growth/utm/

## Verdict

Verdict: pass

沒有缺陷觸發失敗條件：brief 的承諾做得到 (我在瀏覽器裡實測產生器，並用 classifyChannel 對過命名表)，定義與範例網址在手機第一屏，Tallyo 的行為與價格都能在 site.md 或程式碼找到來源，這是新頁面所以沒有遺失父頁面內容。下面 3 個缺陷都不阻擋上線，但第 1 個會讓讀者對頁面自己的建議產生懷疑，建議先修。

## Scores

| criterion | score (1-10) | evidence |
|---|---|---|
| Does the searcher's task first | 8 | 390 px 手機第一屏 (844 px) 已出現 H1、dek 和粗體定義「UTM 是加在網址問號後面的一組追蹤參數」，接著是範例網址圖解與「先說重點」，其中一點直接連到產生器 (#直接產生-utm-連結)。扣分：產生器在手機上約在全頁 34% 處 (scrollY 4860 / 14182)，dek 與 meta description 逐字重複，占掉第一屏約 4 行。 |
| Matches the format that wins the results page | 8 | 教學長文，9 個 H2 逐節對上 brief；5 參數表標出必填、命名表 12 列、規則 7 條、發送前檢查 4 步、GA4 報表路徑、FAQ 6 題 (縮寫、要錢嗎、SEO、大小寫、短網址、ChatGPT) 涵蓋 PAA。內文約 3,700 個中文字，落在前 10 名 2,300 到 4,100 字的範圍內。 |
| Proof: real screenshots and data | 7 | 2 張真實 App 截圖：UTM 產生器 (欄位提示團隊用過的 instagram、line、newsletter，下方「儲存的網址」) 與來源分析依 utm_campaign 分組、切到營收；alt 與畫面一致 (double11、line_oa_weekly、edm_202611)，第 2 張圖說註明「Demo 的模擬數據」。扣分：第 1 張圖說只寫「範例帳號的示範連結」，沒有 site.md 規定的「模擬數據」；畫面右上有「QR code」「短連結」分頁，頁面卻沒有任何短連結或 QR code 的畫面 (見缺陷 3)。 |
| Something the top 10 does not have | 9 | 內嵌產生器是前 10 名都沒有的。我在頁面上用 JavaScript 改欄位實測：line/social 為 Organic Social，flyer/qr 為 Unassigned，source 填 Facebook、medium 填「fb ads」會同時跳出大小寫與空格警告，三個必填欄位清空後管道欄顯示「填完 3 個必填欄位後顯示」，網址中的 #top 與既有參數保留。另外用 ingest/channel.ts 的 classifyChannel 逐列驗證命名表 (含 sms/sms 為 SMS、facebook/fb_ads 為 Organic Social)，全部與頁面文字一致。App 內建瀏覽器、依活動看營收是 SERP 分析列出的缺口，頁面都補了。 |
| Readable on a phone | 8 | 390 px 無橫向溢出 (scrollWidth 390)；3 張表在手機都改成堆疊卡片，欄位完整可見；產生器欄位 2 欄並排、結果區與管道在同一張卡片內；字級正常。扣分：命名表 12 張卡片共約 1,984 px 高，每張重複 4 行標籤，掃描比桌機表格慢；第 1 張表的每張卡片都重複「沒加 UTM 時常見的結果」標籤。 |
| Internal links | 7 | 進站：首頁 (Pillars 的標籤)、/zh-tw/features/ (「用 UTM、活動、進站頁篩選」)、google-analytics-alternatives 部落格、/zh-tw/growth/ 總集頁，並在 sitemap.xml 內；頁首「資源」與頁尾有入口。出站只有 GA 替代方案文、價格、Demo、註冊。缺口：頁面講到短連結附 QR code、依短連結分組、網紅各一條連結，卻沒有連到 /zh-tw/features/links/、/zh-tw/features/sources/、/zh-tw/use-cases/influencers/，這 3 頁也沒有連回本頁 (用 curl 檢查，只有 /zh-tw/growth/ 總集頁連結)。 |
| Every claim checkable | 8 | 價格與方案「Free 方案每月 1 萬個事件、註冊後先免費試用 Growth 方案 14 天，不用信用卡 (2026 年 11 月 29 日查詢)」與 site.md 相符；App 內建瀏覽器歸 Organic Social、AI 渠道含 Claude 與 Gemini 在 ingest/channel-rules.ts；來源分析可依 link、utm_content 分組在 src/features/sources/search.ts 的 RANKED_DIMENSIONS；GA4 參數與預設管道群組、重複網址都連到 Google 官方說明頁；頁面沒有客戶見證或沒來源的數字。無來源但低風險的敘述：「電子報看收件人用哪個信箱 App 開信，有的算參照連結，有的算直接」、「Google Campaign URL Builder 不會告訴你歸到哪個管道、medium 寫錯也不會提醒」、「五位網紅都記成 instagram.com」(舉例)。 |

Raw HTML (curl -A Googlebot) 檢查：HTTP 200；1 個 H1；title 與 description 和 brief 一致；canonical 與 zh-Hant hreflang 自指 (預覽主機是 localhost，上線後要確認改為 gettallyo.com)；JSON-LD 有 Organization、Article、BreadcrumbList；已進 sitemap；3 張表、命名表、FAQ 與圖說都在不執行 JavaScript 的 HTML 裡；圖片有 alt。產生器的輸出網址與管道欄在原始碼裡是空的 (見缺陷 2)。

## Defects

### 1. 產生器對頁面自己推薦的傳單 QR code 寫法發出「有問題」的警告

- Where: 第 4 節產生器的 Unassigned 提示，對照第 5 節命名表的「傳單、包裝 QR code」列與命名表下方第 3 個重點。
- Observation: 命名表列出 `flyer` / `qr`，並說「QR code 落在 Unassigned 是正常的」。但在產生器填入 source `flyer`、medium `qr` 後，管道欄是紅色的「Unassigned · 未分配」，並跳出警告：「這個 medium 對不上任何預設管道，管道報表會放進 Unassigned，但看 utm_source、utm_medium 仍分得出來。如果這是社群、廣告或電子報，照下方命名表改寫 medium。」
- Why it matters: 讀者照命名表填，卻被工具告知應該改寫，會懷疑表上的建議是錯的，在實體 QR code 這個台灣讀者很常用的情境裡，頁面前後說法互相打架。
- Smallest fix: 把 Unassigned 的提示改成中性說法：說明這個 medium 對不上 GA4 預設管道，報表的管道欄會是 Unassigned，但仍可在來源與媒介欄分辨；若這是社群、廣告或電子報才改寫 medium，若是傳單、QR code 這類實體管道可以保留，並連到命名表那一列。
- Preserve: 呼叫同一個 classifyChannel；三個必填欄位未填完時的待填狀態；大小寫與空格警告；資料只在瀏覽器、不送出；命名表 12 列的值。

### 2. 內嵌產生器的結果在沒有 JavaScript 時是空的，也看不到範例結果

- Where: 第 4 節產生器的 output 元素 (data-url) 與 b 元素 (data-channel)。
- Observation: 原始 HTML 裡，output 元素 (data-url，aria-live 為 polite) 與 b 元素 (data-channel) 的內容都是空字串，同一段卻寫著「填好之後，下面會即時組出網址，並告訴你這條連結會被歸到哪個管道」。輸入框有預設值 line、social、winter_sale，但沒有任何結果文字。
- Why it matters: 這是頁面與前 10 名最大的差異點，爬蟲拿到的第一份 HTML 與沒有 JavaScript 的讀者只看到空白結果區，頁面對產生器的主張在這份 HTML 裡沒有佐證。
- Smallest fix: 在伺服器端用預設值算出結果，直接輸出預設網址與「Organic Social · 自然社群」，JavaScript 載入後再接手更新；或在原始 HTML 加入對應預設值的範例結果，並在 noscript 中說明需要 JavaScript。
- Preserve: 預設值 line、social、winter_sale、broadcast_1201；產生器仍用同一個 classifyChannel；`aria-live` 行為；手機與桌機版面。

### 3. 短連結與 QR code 的做法只被提到，沒有說明、沒有畫面、也沒有連結

- Where: 第 7 節「發出去之前怎麼檢查」第 2、3 點，第 8 節最後一段「直接依短連結分組，看每位網紅那條連結各帶來幾筆訂單」，以及產生器截圖的圖說。
- Observation: 命名表告訴讀者「網紅放在 content，不放在 source」，第 8 節卻改說「依短連結分組，看每位網紅那條連結」，兩種做法並存，沒有說哪種適合什麼情況，也沒有說怎麼建立短連結或 QR code。產生器截圖右上方有「短連結」與「QR code」按鈕，內文沒有解釋。第 1 張截圖圖說是「範例帳號的示範連結」，沒有 site.md 要求的「模擬數據」。
- Why it matters: brief 的承諾裡「每位網紅一條附 QR code 的短連結，各自帶來的訂單分開算」是 Tallyo 最能對應註冊的功能，頁面卻讓它停在一句話；讀者不知道下一步，頁面也少了通往 /zh-tw/features/links/ 的內部連結。
- Smallest fix: 在第 8 節「分組依據也可以換成⋯」那段，用 2 到 3 句說明「想不依賴 content、讓每位網紅有自己的 QR code 與訂單數，在 Tallyo 的產生器切到『短連結』」，連到 /zh-tw/features/links/ 與 /zh-tw/use-cases/influencers/；並把第 1 張圖說改成「(範例帳號的模擬數據)」。
- Preserve: 命名表「網紅放在 content」的建議與其理由；Demo 連結與免費開始使用的 CTA；既有圖說對畫面的描述；沒有真實畫面的功能不用示意圖代替，若要加短連結畫面就從 Demo 或本機 App 另外截。

## Parent comparison

no parent。這是新頁面：brief 的 Action 是 create，Search Console 沒有頁面排名這個字。其他被改動的頁面只新增了連到本頁或 Growth 101 的入口，沒有刪除內容；google-analytics-alternatives.mdx 只在「內建短連結產生器」那一點之後加了一個括號連結。
