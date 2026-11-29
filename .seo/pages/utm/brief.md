# Brief: utm是什麼

## Target

- Keyword: utm 是什麼 (Google Ads 台灣月搜尋量 390，.seo/raw/20261129T122533-google_ads-historical_metrics-15f64a.json)
- Secondary keywords: utm (3,600，但混了虛擬機、資安等含義)、utm 產生器 (210)、utm 參數 (50)、PAA「UTM 是什麼的縮寫」「UTM 免費嗎」「網址 UTM 是什麼」。關鍵字難度未購買 (DataForSEO $0.132，超過本次 $0.05 預算)；前 10 名有 IG、FB 貼文，競爭判斷為低到中。
- Action: create a new page, because `brief.py context utm` 回報沒有頁面排名或鎖定這個字，Search Console 90 天內 gettallyo.com 只有 5 次曝光 (.seo/raw/20261129T122454-gsc-query_page-ced8fe.json)

## Searcher

台灣的行銷人、電商老闆或小編，準備在 LINE、IG、Threads、網紅合作或廣告發連結，想知道 UTM 是什麼、怎麼加，才能分出哪個管道帶來流量和訂單。

## Page type

guide (教學長文，內嵌一個 UTM 產生器)，because 前 10 名的完整頁面都是 2,300 到 4,100 字的教學文；有 210 人／月直接搜「utm 產生器」，而前 10 名沒有一頁能在頁面上產生網址。

## Promise

讀完能自己做出正確的 UTM 連結，知道它會被歸到哪個管道，並在發出去之後看得到每個管道、每個活動帶來的成效。

Backed by .seo/site.md：Tallyo 有團隊共用 UTM 產生器、附 QR code 的短連結、依 UTM／活動／進站頁篩選來源、依營收或目標排行渠道；收資料時照 GA4 預設管道規則分類 (ingest/channel.ts)，並從 LINE、Facebook、Instagram 的 App 內建瀏覽器認出平台 (ingest/channel-rules.ts)。

## Proof

- Have: 頁面內的 UTM 產生器 (用 ingest/channel.ts 的 classifyChannel 顯示預設管道)；Demo 來源分析截圖 website/src/assets/blog/google-analytics-alternatives/source-analysis-zh-TW.png (依營收排行來源)；公開 Demo https://app.gettallyo.com/demo?lang=zh-TW 可截新圖。
- Missing: Tallyo UTM 產生器畫面截圖、依 utm_campaign 篩選後的來源排行截圖、短連結列表截圖；寫作階段從 Demo 或本機 App 實際截取，標註為模擬數據。

## Title and description

- Title: UTM 是什麼？參數意思、命名表與 UTM 產生器教學
- Description: UTM 是加在網址後面的追蹤參數，讓你分出流量和訂單來自 LINE、IG、網紅還是廣告。5 個參數、台灣管道命名表、發送前檢查，附免費 UTM 產生器。(tech check 2026-11-29：原稿 185 units 超過 160，縮短)

## Sections

1. UTM 是什麼？全名、它長什麼樣子、用來做什麼：一句定義、Urchin Tracking Module、一條 LINE 活動的範例網址，並說明它不會改變頁面內容 (250 words)
2. 沒加 UTM 會怎樣？為什麼 LINE、IG 進來的人常被算成「直接」：參照網址、App 內建瀏覽器、QR code、電子報 (350 words)
3. UTM 有哪 5 個參數？哪些一定要填：參數表 (回答的問題、範例、是否必填)，source 和 medium 的差別，utm_id、utm_source_platform 一句帶過 (400 words)
4. 直接產生 UTM 連結：內嵌 UTM 產生器，輸入後顯示完整網址與會歸到的預設管道；另列 Google Campaign URL Builder 作為替代 (150 words + 工具)
5. 台灣常見管道怎麼命名？命名表：LINE 官方帳號群發、LINE 圖文選單、FB 貼文、FB／IG 廣告、IG 限動、IG 個人簡介、Threads、網紅／團購主、電子報、實體 QR code，每列含 source、medium、預設管道 (600 words)
6. 命名要守哪幾條規則？一律小寫、一個平台一種寫法、medium 用 GA4 認得的字、站內連結不要加、不要放個資、留一份發送紀錄 (400 words)
7. 發出去之前怎麼檢查？無痕視窗點一次、短網址或轉址有沒有保留參數、QR code 實際掃一次、即時報表看得到 (300 words)
8. 發出去之後去哪裡看成效？GA4 流量開發報表路徑；在 Tallyo 依活動篩選來源、依營收排行，每位網紅一條短連結各自算訂單 (400 words)
9. 常見問題：UTM 免費嗎、UTM 會影響 SEO 嗎、大小寫有差嗎、短網址會保留 UTM 嗎、ChatGPT 帶來的流量要加 UTM 嗎 (300 words)

## Internal links

- Linking here: 
  - 新的 Growth 101 總集頁 /zh-tw/growth/ (anchor: UTM 是什麼？參數、命名表與產生器)
  - /zh-tw/blog/google-analytics-alternatives/ Tallyo 優點「團隊共用的 UTM 產生器」 (anchor: UTM 產生器)
  - /zh-tw/features/ 來源分析「用 UTM、活動、進站頁篩選」附近 (anchor: UTM 是什麼)
  - 網站頁首「資源」選單與頁尾新增 Growth 101 (所有頁面經由總集頁連入)
  - /zh-tw/blog/ 文章列表顯示 Growth 101 入口 (anchor: Growth 101)
- Linking out: 公開 Demo 來源分析、免費開始使用 (app.gettallyo.com)、/zh-tw/blog/google-analytics-alternatives/、/zh-tw/pricing/

## Open questions

- 網址結構：Growth 101 總集頁放 /zh-tw/growth/，教學文章放 /zh-tw/growth/{slug}/ (本篇 /zh-tw/growth/utm/)，和 /blog/ 的比較文章分開；頁首「資源」選單加入 Growth 101。這是我的建議，請確認。
- 本篇只做 zh-TW。英文 (what is utm) 和簡中 (utm 是什么) 搜尋者不同，各自需要自己的 brief；在那之前，Growth 101 總集頁只在 zh-TW 出現。
