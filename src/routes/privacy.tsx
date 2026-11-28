import { createFileRoute, Link } from "@tanstack/react-router";

import { ContactEmail, LegalList, LegalPage, LegalSection } from "../components/legal.js";
import { locale } from "../i18n/index.js";

export const Route = createFileRoute("/privacy")({
  staticData: {
    description: "Tallyo's privacy policy: what it collects about account holders and, for customers, about their sites' visitors, and how. Public.",
  },
  component: Privacy,
});

function Privacy() {
  return locale === "zh-TW" ? <PrivacyZhTW /> : <PrivacyEn />;
}

function PrivacyZhTW() {
  return (
    <LegalPage
      title="隱私權政策"
      intro={
        <p>
          Tallyo (以下稱「我們」) 提供網站流量與營收分析服務。這份政策說明我們如何蒐集、使用與保護兩種資料：你使用 Tallyo 帳號時的資料，以及你在網站上安裝 Tallyo
          追蹤碼後，我們代你處理的網站訪客資料。使用 Tallyo 即表示你已閱讀並同意這份政策，以及我們的<Link to="/terms" className="text-brand underline decoration-brand-line underline-offset-2">服務條款</Link>。
        </p>
      }
    >
      <LegalSection title="一、兩種角色">
        <p>
          對於<b>你的帳號資料</b>，我們是資料的管理者，依這份政策處理。對於<b>你網站訪客的資料</b>，你是資料的管理者，我們只依你的設定與指示代你處理，用來產生你的報表，不會拿來做其他用途，也不會跨網站串連或出售。
        </p>
      </LegalSection>

      <LegalSection title="二、我們蒐集的帳號資料">
        <LegalList>
          <li>註冊資料：名字、Email、密碼 (只保存雜湊後的值，我們看不到原始密碼) 與你上傳的頭像。</li>
          <li>用 Google 登入時，Google 提供的名字、Email 與頭像。</li>
          <li>你建立的內容：組織、網站、目標、漏斗、儲存的報表、成員與邀請、API 金鑰 (只保存雜湊後的值)。</li>
          <li>登入工作階段：瀏覽器的 User-Agent，用來讓你辨認並登出其他裝置。我們不在工作階段中保存你的 IP 位址。</li>
          <li>帳單：訂閱由 Polar 處理付款，我們只保存方案、訂閱狀態與用量，不保存信用卡號碼。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="三、我們代你處理的網站訪客資料">
        <p>你在網站上安裝追蹤碼後，Tallyo 會處理以下資料：</p>
        <LegalList>
          <li>匿名訪客 ID：首次造訪時隨機產生，存在訪客瀏覽器的 localStorage。若你透過同網域代理並開啟 cookie 選項，也會設定第一方 cookie (tly_id，最長 400 天)。</li>
          <li>造訪內容：頁面網址、來源網站、UTM 參數、搜尋關鍵字、事件名稱與你傳送的事件屬性。</li>
          <li>營收：你傳送的訂單編號、金額與幣別。</li>
          <li>大略位置：由我們的網路服務供應商依連線推得的國家、地區與城市。</li>
          <li>你用 identify 傳送的會員 ID。</li>
        </LegalList>
        <p>為了保護訪客，我們採取以下做法：</p>
        <LegalList>
          <li>IP 位址只在收到請求的當下用來推算大略位置、過濾機器人與你設定排除的 IP，<b>不會被儲存</b>。</li>
          <li>User-Agent 只用來辨識機器人與 App 內建瀏覽器 (例如 LINE)，不保存完整內容。</li>
          <li>事件中的 Email 會在收集端先雜湊再移除原文，我們不保存訪客的 Email。</li>
          <li>你可以開啟同意模式：在訪客同意前，追蹤碼只把資料放在記憶體中，不寫入瀏覽器。</li>
        </LegalList>
        <p>
          依法告知訪客並在需要時取得同意，是網站經營者的責任。請在你網站的隱私權政策中說明你使用 Tallyo 進行網站分析。
        </p>
      </LegalSection>

      <LegalSection title="四、我們如何使用資料">
        <LegalList>
          <li>提供、維護與改善服務，包括產生報表、計算用量與計費。</li>
          <li>寄送與服務相關的通知，例如邀請、用量達到上限與帳單提醒。</li>
          <li>保護帳號與服務安全，偵測與防止濫用。</li>
          <li>遵守法律義務。</li>
        </LegalList>
        <p>我們不會出售你的資料，也不會用你的資料或你訪客的資料投放廣告。</p>
      </LegalSection>

      <LegalSection title="五、協助我們提供服務的廠商">
        <p>我們只把提供服務必要的資料交給以下廠商處理，並要求他們妥善保護：</p>
        <LegalList>
          <li>Cloudflare：網站代管、追蹤資料收集與寄送 Email。</li>
          <li>Amazon Web Services：分析資料庫的主機 (新加坡區域)。</li>
          <li>Neon：帳號與設定資料庫 (新加坡區域)。</li>
          <li>Polar：訂閱付款與發票。</li>
          <li>Google：你選擇用 Google 登入時。</li>
        </LegalList>
        <p>因此你的資料可能會在臺灣以外的地區儲存與處理。</p>
      </LegalSection>

      <LegalSection title="六、AI 助理">
        <p>
          Tallyo 的 AI 助理在你自己的電腦上執行，透過你連結的裝置讀取你有權限看到的資料。我們的伺服器不會把你的資料傳給第三方 AI 服務。你在助理中使用的 AI
          服務，依該服務本身的條款與政策處理資料。
        </p>
      </LegalSection>

      <LegalSection title="七、資料保存">
        <LegalList>
          <li>網站訪客資料在所有方案 (含試用與 Free 方案) 都保存 25 個月，超過期限會自動刪除。Free 方案的報表只顯示最近 6 個月，較早的資料仍在保存期限內。</li>
          <li>試用結束或訂閱取消後，組織會轉為 Free 方案，資料依上述期限繼續保存。扣款失敗且持續 90 天沒有恢復付費或結束訂閱時，組織、網站與所有訪客資料會一併刪除，刪除前 7 天會寄信通知擁有者。</li>
          <li>刪除網站或組織後，相關的訪客資料會一併刪除。</li>
          <li>帳號資料在你使用服務期間保存。你要求刪除帳號後，我們會刪除或去識別化，但依法必須保留的紀錄 (例如交易紀錄) 除外。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="八、你的權利">
        <p>
          依個人資料保護法，你可以查詢、閱覽、複製、補充或更正、要求停止蒐集處理利用，以及要求刪除你的個人資料。大部分資料可以直接在設定頁修改。其他要求請寄信到 <ContactEmail />
          ，我們會在合理期間內回覆。網站訪客若要行使權利，請聯絡該網站的經營者，我們會協助經營者處理。
        </p>
      </LegalSection>

      <LegalSection title="九、安全">
        <p>
          我們以加密連線傳輸資料，密碼與 API 金鑰只保存雜湊值，並依組織隔離每位客戶的資料。不過網路傳輸無法保證絕對安全，若發生影響你資料的安全事件，我們會依法通知你。
        </p>
      </LegalSection>

      <LegalSection title="十、政策變更">
        <p>我們可能會更新這份政策。重大變更會在生效前以 Email 或服務內公告通知你；頁面上方的「最後更新」日期代表目前版本。</p>
      </LegalSection>

      <LegalSection title="十一、聯絡我們">
        <p>
          對這份政策有任何問題，請寄信到 <ContactEmail />。
        </p>
      </LegalSection>
    </LegalPage>
  );
}

function PrivacyEn() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          Tallyo (&ldquo;we&rdquo;) provides website traffic and revenue analytics. This policy explains how we collect, use and protect two kinds of data: data about you when you use a
          Tallyo account, and data about your website&rsquo;s visitors that we process on your behalf once you install the Tallyo snippet on your site. By using Tallyo you confirm that
          you have read and agree to this policy and our <Link to="/terms" className="text-brand underline decoration-brand-line underline-offset-2">Terms of Service</Link>.
        </p>
      }
    >
      <LegalSection title="1. Two roles">
        <p>
          For <b>your account data</b>, we are the controller and handle it under this policy. For <b>your website visitors&rsquo; data</b>, you are the controller; we process it only
          according to your settings and instructions, to produce your reports, and never use it for anything else, link it across sites, or sell it.
        </p>
      </LegalSection>

      <LegalSection title="2. Account data we collect">
        <LegalList>
          <li>Sign-up details: name, email, password (stored only as a hash; we never see the original) and any avatar you upload.</li>
          <li>When you sign in with Google, the name, email and picture Google provides.</li>
          <li>Content you create: organizations, sites, goals, funnels, saved reports, members and invitations, and API keys (stored only as hashes).</li>
          <li>Sign-in sessions: your browser&rsquo;s User-Agent, so you can recognize and sign out other devices. We don&rsquo;t store your IP address in sessions.</li>
          <li>Billing: Polar processes subscription payments; we store only your plan, subscription status and usage, never card numbers.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="3. Visitor data we process on your behalf">
        <p>Once you install the snippet on your site, Tallyo processes the following:</p>
        <LegalList>
          <li>
            An anonymous visitor ID, generated randomly on the first visit and stored in the visitor&rsquo;s browser localStorage. If you proxy through your own domain and turn on the
            cookie option, a first-party cookie (tly_id, up to 400 days) is also set.
          </li>
          <li>Visit details: page URL, referring site, UTM parameters, search keywords, event names and the event properties you send.</li>
          <li>Revenue: the order IDs, amounts and currencies you send.</li>
          <li>Approximate location: country, region and city derived from the connection by our network provider.</li>
          <li>Member IDs you send with identify.</li>
        </LegalList>
        <p>To protect visitors, we:</p>
        <LegalList>
          <li>
            Use IP addresses only at the moment a request arrives, to derive approximate location and filter bots and IPs you exclude. <b>IP addresses are never stored.</b>
          </li>
          <li>Use the User-Agent only to recognize bots and in-app browsers (such as LINE), without storing it in full.</li>
          <li>Hash emails found in events at the collector and drop the original; we never store visitors&rsquo; emails.</li>
          <li>Offer a consent mode: until a visitor consents, the snippet keeps data in memory only and writes nothing to the browser.</li>
        </LegalList>
        <p>
          Informing visitors and obtaining consent where required by law is the website operator&rsquo;s responsibility. Please mention in your site&rsquo;s privacy policy that you use
          Tallyo for website analytics.
        </p>
      </LegalSection>

      <LegalSection title="4. How we use data">
        <LegalList>
          <li>To provide, maintain and improve the service, including producing reports, measuring usage and billing.</li>
          <li>To send service-related notices, such as invitations, usage-limit alerts and billing reminders.</li>
          <li>To keep accounts and the service secure, and to detect and prevent abuse.</li>
          <li>To comply with legal obligations.</li>
        </LegalList>
        <p>We never sell your data, and we never use your data or your visitors&rsquo; data for advertising.</p>
      </LegalSection>

      <LegalSection title="5. Vendors that help us provide the service">
        <p>We share only the data needed to provide the service with these vendors, and require them to protect it:</p>
        <LegalList>
          <li>Cloudflare: hosting, collecting tracking data and sending email.</li>
          <li>Amazon Web Services: hosting the analytics database (Singapore region).</li>
          <li>Neon: the account and settings database (Singapore region).</li>
          <li>Polar: subscription payments and invoices.</li>
          <li>Google: when you choose to sign in with Google.</li>
        </LegalList>
        <p>Your data may therefore be stored and processed outside Taiwan.</p>
      </LegalSection>

      <LegalSection title="6. AI assistant">
        <p>
          Tallyo&rsquo;s AI assistant runs on your own computer and reads only the data you have access to, through the devices you link. Our servers never send your data to
          third-party AI services. The AI services you use in the assistant handle data under their own terms and policies.
        </p>
      </LegalSection>

      <LegalSection title="7. Data retention">
        <LegalList>
          <li>Website visitor data is kept for 25 months on every plan (including the trial and the Free plan) and deleted automatically after that. Reports on the Free plan show the last 6 months; older data is still kept for the same period.</li>
          <li>
            After a trial ends or a subscription is canceled, the organization moves to the Free plan and its data stays under the retention above. When a payment fails and,
            for 90 days, neither resumes nor the subscription ends, the organization, its sites and all visitor data are deleted together; owners are emailed 7 days before deletion.
          </li>
          <li>When a site or organization is deleted, its visitor data is deleted with it.</li>
          <li>
            Account data is kept while you use the service. When you ask us to delete your account, we delete or de-identify it, except records we must keep by law (such as
            transaction records).
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="8. Your rights">
        <p>
          Under Taiwan&rsquo;s Personal Data Protection Act, you may access, review, copy, supplement or correct your personal data, ask us to stop collecting, processing or using it,
          and ask us to delete it. Most data can be changed directly in Settings. For other requests, email <ContactEmail /> and we&rsquo;ll reply within a reasonable time. Website
          visitors who want to exercise their rights should contact the website&rsquo;s operator, and we will help the operator handle the request.
        </p>
      </LegalSection>

      <LegalSection title="9. Security">
        <p>
          We transmit data over encrypted connections, store passwords and API keys only as hashes, and isolate each customer&rsquo;s data by organization. No transmission over the
          internet is perfectly secure, however; if a security incident affects your data, we will notify you as required by law.
        </p>
      </LegalSection>

      <LegalSection title="10. Changes to this policy">
        <p>
          We may update this policy. We&rsquo;ll notify you of material changes by email or in the service before they take effect; the &ldquo;Last updated&rdquo; date at the top
          shows the current version.
        </p>
      </LegalSection>

      <LegalSection title="11. Contact us">
        <p>
          If you have any questions about this policy, email <ContactEmail />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
