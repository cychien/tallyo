# Technical check: http://localhost:4331/zh-tw/growth/utm/

Checked 2026-11-29T15:50:15+00:00.

| result | check | evidence |
|---|---|---|
| PASS | HTTP status | 200 for http://localhost:4331/zh-tw/growth/utm/ |
| PASS | indexable | robots: none |
| PASS | title present | UTM 是什麼？參數意思、命名表與 UTM 產生器教學 · Tallyo |
| PASS | title fits a result line | 53 units, limit 60: UTM 是什麼？參數意思、命名表與 UTM 產生器教學 · Tallyo |
| PASS | meta description present | UTM 是加在網址後面的追蹤參數，讓你分出流量和訂單來自 LINE、IG、網紅還是廣告。5 個參數、台灣管道命名表、發送前檢查，附免費 UTM 產生器。 |
| PASS | meta description fits | 128 units, limit 160 |
| PASS | exactly one H1 | 1 H1: UTM 是什麼？參數意思、命名表與 UTM 產生器教學 |
| PASS | keyword in title | utm 是什麼 / UTM 是什麼？參數意思、命名表與 UTM 產生器教學 · Tallyo |
| PASS | keyword in H1 | utm 是什麼 / UTM 是什麼？參數意思、命名表與 UTM 產生器教學 |
| PASS | canonical points to itself | http://localhost:4331/zh-tw/growth/utm/ for http://localhost:4331/zh-tw/growth/utm/ |
| PASS | html lang | zh-Hant |
| PASS | structured data | Organization, Article, BreadcrumbList |
| PASS | images have alt text (alt="" marks a decorative one) | 7 images |
| PASS | content in the raw HTML | 6756 characters of text without JavaScript, minimum 200 |
| PASS | links to other pages of the site | 26 internal links |
| WARN | Google index status | not inspected; run `seo_data.py inspect --url http://localhost:4331/zh-tw/growth/utm/` with this exact URL |

## Mobile audit (2026-11-29, preview http://localhost:4331/zh-tw/growth/utm/)

- Lighthouse mobile: SEO 100, Best Practices 100, Accessibility 92. The remaining color-contrast failures are site-wide `--mute2` text (byline, Shot figcaption, footer, chat widget) and the footer's h5 heading order, all pre-existing outside this page's components; the page's own components pass.
- 390x844, Fast 4G, 4x CPU: CLS 0.000, LCP 596 ms, load 1,185 ms, TTFB 167 ms (local preview server). After repair rounds: no horizontal overflow at 390 px (scrollWidth 390); naming table 1,270 px tall on a phone.
