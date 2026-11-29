# Outline: utm是什麼

頁面：website/src/content/growth/zh-tw/utm.mdx → https://gettallyo.com/zh-tw/growth/utm/ (Growth 101 第一篇)

## Sections

| # | question it answers | words | proof or image | leads into |
|---|---|---|---|---|
| 0 | (開頭) UTM 是什麼？兩三句獨立可引用的答案 + 本文會帶你做什麼 | 150 | Note「先說重點」：定義、3 個必填、產生器在第 4 節 | 為什麼需要它 |
| 1 | UTM 是什麼？全名、長相、它做什麼與不做什麼 | 250 | UtmAnatomy 圖解：一條 LINE 活動網址拆成 5 段，各段標註 | 沒加 UTM 時會發生什麼 |
| 2 | 沒加 UTM 會怎樣？為什麼 LINE、IG 來的人常被算成「直接」 | 350 | 表：LINE 群發、IG 限動／簡介、QR code、電子報、FB 貼文沒加 UTM 時各自被怎麼記；App 內建瀏覽器的說明；Tallyo 認得 LINE、FB、IG 內建瀏覽器 (ingest/channel-rules.ts) | 所以每條站外連結都要帶參數：5 個參數 |
| 3 | UTM 有哪 5 個參數？哪些一定要填 | 400 | 參數表 (回答的問題、例子、必填)；source vs medium 一段；utm_id、utm_source_platform 一句帶過 (GA4 說明頁) | 參數懂了，直接做一條 |
| 4 | 直接產生 UTM 連結 | 150 + 工具 | UtmBuilder 互動元件：即時網址、提醒大小寫與空格、顯示會被歸到的管道 (ingest/channel.ts classifyChannel)；Google Campaign URL Builder 作為替代 | 不知道每個管道該怎麼填：命名表 |
| 5 | 台灣常見管道怎麼命名？ | 600 | 命名表 10 列 (LINE 官方帳號群發、LINE 圖文選單、FB 貼文、FB 廣告、IG 廣告、IG 限動、IG 個人簡介、Threads、網紅／團購主、電子報、實體 QR code)，含 source、medium、content 範例、歸到的管道 | 表要長期一致：命名規則 |
| 6 | 命名要守哪幾條規則？ | 400 | 6 條規則清單；GA4 預設管道群組規則 (support.google.com/analytics/answer/9756891) | 規則定好，發出去前檢查 |
| 7 | 發出去之前怎麼檢查？ | 300 | 4 步檢查清單：無痕點一次、短網址／轉址、QR code 掃一次、即時報表 | 發出去之後去哪看 |
| 8 | 發出去之後去哪裡看成效？ | 400 | GA4 流量開發報表路徑；Tallyo 截圖：UTM 產生器與已存連結；Tallyo 截圖：依活動篩選的來源排行 (Demo 模擬數據)；短連結各自算訂單；AskTallyo 不用 | 常見問題 |
| 9 | 常見問題：UTM 免費嗎、影響 SEO 嗎、大小寫有差嗎、短網址會保留嗎、ChatGPT 帶來的流量要加嗎 | 300 | PAA「UTM 免費嗎」「UTM 是什麼的縮寫」 | 結尾 CTA：Tallyo 免費開始、Demo |

## Images

- UTM 網址的結構，比文字快：inline 元件 UtmAnatomy (HTML，非點陣圖)，website/src/components/growth/UtmAnatomy.astro，aria-label「一條帶 UTM 的網址：網址本身、問號，以及 utm_source、utm_medium、utm_campaign、utm_content 四段參數」，caption「問號前面是頁面本身，後面每一段都是一個 UTM 參數。」
- Tallyo 的 UTM 產生器畫面：真實產品截圖 (本機臨時帳號，4 條範例連結)，website/src/assets/blog/utm/builder-zh-TW.png，alt「Tallyo UTM 產生器：在 utm_source 欄位提示團隊用過的 instagram、line、newsletter，下方的儲存的網址列出每條連結的來源、媒介、活動與內容」，caption「在 utm_source 欄位一點開，就列出團隊用過的寫法；每條複製過的連結都留在下方「儲存的網址」，大家照同一份命名（範例帳號的示範連結）。」
- 依活動篩選的來源排行：真實產品截圖 (Demo 模擬數據)，website/src/assets/blog/utm/campaign-sources-zh-TW.png，alt「Tallyo 來源分析：篩選 utm_campaign 後，依營收排行各來源帶來的營收」，caption「在來源分析篩選一檔活動，再把指標切到營收，就看得出這檔活動裡哪個管道賣得最好（Demo 的模擬數據）。」

## Links

- In: Growth 101 總集頁 /zh-tw/growth/ (UTM 是什麼？參數、命名表與產生器)；/zh-tw/blog/google-analytics-alternatives/ (UTM 產生器)；/zh-tw/features/ 來源分析 (UTM 是什麼)；頁首「資源」選單與頁尾 (Growth 101)；/zh-tw/blog/ (Growth 101)
- Out: 公開 Demo (https://app.gettallyo.com/demo?lang=zh-TW)；免費開始使用 (app.gettallyo.com/sign-up)；/zh-tw/blog/google-analytics-alternatives/；/zh-tw/pricing/；GA4 預設管道群組說明 (support.google.com/analytics/answer/9756891)；Google Campaign URL Builder (ga-dev-tools.google/campaign-url-builder/)
