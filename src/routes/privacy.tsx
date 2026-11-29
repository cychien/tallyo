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
  return { "zh-TW": <PrivacyZhTW />, "zh-CN": <PrivacyZhCN />, en: <PrivacyEn /> }[locale];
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

function PrivacyZhCN() {
  return (
    <LegalPage
      title="隐私政策"
      intro={
        <p>
          Tallyo（以下简称“我们”）提供网站流量与收入分析服务。本政策说明我们如何收集、使用和保护两类数据：你使用 Tallyo 账号时的数据，以及你在网站上安装 Tallyo
          跟踪代码后，我们代你处理的网站访客数据。使用 Tallyo 即表示你已阅读并同意本政策及我们的<Link to="/terms" className="text-brand underline decoration-brand-line underline-offset-2">服务条款</Link>。
        </p>
      }
    >
      <LegalSection title="一、两种角色">
        <p>
          对于<b>你的账号数据</b>，我们是数据控制者，依据本政策进行处理。对于<b>你网站访客的数据</b>，你是数据控制者，我们仅按照你的设置和指示代你处理，用于生成你的报表，不会用于其他用途，也不会跨网站关联或出售。
        </p>
      </LegalSection>

      <LegalSection title="二、我们收集的账号数据">
        <LegalList>
          <li>注册信息：姓名、邮箱、密码（仅保存哈希值，我们无法看到原始密码）以及你上传的头像。</li>
          <li>使用 Google 登录时，Google 提供的姓名、邮箱和头像。</li>
          <li>你创建的内容：组织、网站、目标、漏斗、已保存的报表、成员与邀请、API 密钥（仅保存哈希值）。</li>
          <li>登录会话：浏览器的 User-Agent，用于让你识别其他设备并将其退出登录。我们不会在会话中保存你的 IP 地址。</li>
          <li>账单：订阅付款由 Polar 处理，我们只保存方案、订阅状态和用量，不保存信用卡号码。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="三、我们代你处理的网站访客数据">
        <p>你在网站上安装跟踪代码后，Tallyo 会处理以下数据：</p>
        <LegalList>
          <li>匿名访客 ID：首次访问时随机生成，存储在访客浏览器的 localStorage 中。如果你通过同域名代理并开启 cookie 选项，还会设置第一方 cookie（tly_id，最长 400 天）。</li>
          <li>访问内容：页面网址、来源网站、UTM 参数、搜索关键词、事件名称以及你发送的事件属性。</li>
          <li>收入：你发送的订单编号、金额和币种。</li>
          <li>大致位置：由我们的网络服务提供商根据连接推断出的国家、地区和城市。</li>
          <li>你通过 identify 发送的会员 ID。</li>
        </LegalList>
        <p>为了保护访客，我们采取以下措施：</p>
        <LegalList>
          <li>IP 地址仅在收到请求时用于推断大致位置、过滤机器人和你设置排除的 IP，<b>不会被存储</b>。</li>
          <li>User-Agent 仅用于识别机器人和 App 内置浏览器（例如微信），不保存完整内容。</li>
          <li>事件中的邮箱地址会在收集端先进行哈希处理并删除原文，我们不保存访客的邮箱地址。</li>
          <li>你可以开启同意模式：在访客同意之前，跟踪代码只将数据保存在内存中，不写入浏览器。</li>
        </LegalList>
        <p>
          依法告知访客并在必要时征得其同意，是网站运营者的责任。请在你网站的隐私政策中说明你使用 Tallyo 进行网站分析。
        </p>
      </LegalSection>

      <LegalSection title="四、我们如何使用数据">
        <LegalList>
          <li>提供、维护和改进服务，包括生成报表、计算用量和计费。</li>
          <li>发送与服务相关的通知，例如邀请、用量达到上限和账单提醒。</li>
          <li>保护账号和服务安全，检测和防止滥用。</li>
          <li>履行法律义务。</li>
        </LegalList>
        <p>我们不会出售你的数据，也不会利用你的数据或你访客的数据投放广告。</p>
      </LegalSection>

      <LegalSection title="五、协助我们提供服务的第三方服务提供商">
        <p>我们仅将提供服务所必需的数据交给以下服务提供商处理，并要求其妥善保护：</p>
        <LegalList>
          <li>Cloudflare：网站托管、跟踪数据收集和邮件发送。</li>
          <li>Amazon Web Services：分析数据库托管（新加坡区域）。</li>
          <li>Neon：账号与设置数据库（新加坡区域）。</li>
          <li>Polar：订阅付款与发票。</li>
          <li>Google：当你选择使用 Google 登录时。</li>
        </LegalList>
        <p>因此，你的数据可能会在台湾以外的地区存储和处理。</p>
      </LegalSection>

      <LegalSection title="六、AI 助手">
        <p>
          Tallyo 的 AI 助手在你自己的电脑上运行，通过你关联的设备读取你有权查看的数据。我们的服务器不会将你的数据发送给第三方 AI 服务。你在助手中使用的 AI
          服务，将依据该服务自身的条款和政策处理数据。
        </p>
      </LegalSection>

      <LegalSection title="七、数据保留">
        <LegalList>
          <li>网站访客数据在所有方案（包括试用和 Free 方案）中均保留 25 个月，超过期限后自动删除。Free 方案的报表只显示最近 6 个月，更早的数据仍在保留期内。</li>
          <li>试用结束或订阅取消后，组织将转为 Free 方案，数据按上述期限继续保留。扣款失败且持续 90 天既未恢复付费也未结束订阅的，组织、网站及所有访客数据将一并删除，删除前 7 天会发送邮件通知所有者。</li>
          <li>删除网站或组织后，相关的访客数据也会一并删除。</li>
          <li>账号数据在你使用服务期间保留。你要求删除账号后，我们会将其删除或去标识化，但依法必须保留的记录（例如交易记录）除外。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="八、你的权利">
        <p>
          依据台湾《个人资料保护法》，你可以查询、查阅、复制、补充或更正你的个人信息，要求停止收集、处理或利用，以及要求删除。大部分信息可以直接在设置页面中修改。其他请求请发送邮件至 <ContactEmail />
          ，我们会在合理期限内回复。网站访客如需行使权利，请联系该网站的运营者，我们会协助运营者处理。
        </p>
      </LegalSection>

      <LegalSection title="九、安全">
        <p>
          我们通过加密连接传输数据，密码和 API 密钥仅保存哈希值，并按组织隔离每位客户的数据。但网络传输无法保证绝对安全，如果发生影响你数据的安全事件，我们会依法通知你。
        </p>
      </LegalSection>

      <LegalSection title="十、政策变更">
        <p>我们可能会更新本政策。重大变更将在生效前通过邮件或服务内公告通知你；页面顶部的“最后更新”日期即为当前版本的日期。</p>
      </LegalSection>

      <LegalSection title="十一、联系我们">
        <p>
          如对本政策有任何疑问，请发送邮件至 <ContactEmail />。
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
          <li>Use the User-Agent only to recognize bots and in-app browsers (such as Instagram or Facebook), without storing it in full.</li>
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
