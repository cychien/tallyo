import { createFileRoute, Link } from "@tanstack/react-router";

import { ContactEmail, LegalList, LegalPage, LegalSection } from "../components/legal.js";
import { locale } from "../i18n/index.js";

export const Route = createFileRoute("/terms")({
  staticData: {
    description: "Tallyo's terms of service: accounts, plans and billing, acceptable use, data and liability. Public.",
  },
  component: Terms,
});

function Terms() {
  return { "zh-TW": <TermsZhTW />, "zh-CN": <TermsZhCN />, en: <TermsEn /> }[locale];
}

function TermsZhTW() {
  return (
    <LegalPage
      title="服務條款"
      intro={
        <p>
          歡迎使用 Tallyo。這份條款是你與 Tallyo (以下稱「我們」) 之間關於使用 Tallyo 網站分析服務 (以下稱「本服務」) 的約定。建立帳號或使用本服務，即表示你同意這份條款與我們的
          <Link to="/privacy" className="text-brand underline decoration-brand-line underline-offset-2">
            隱私權政策
          </Link>
          。如果你代表公司或組織使用本服務，你保證有權代表該公司或組織同意這份條款。
        </p>
      }
    >
      <LegalSection title="一、帳號">
        <LegalList>
          <li>你需要提供正確的資料註冊，並妥善保管密碼與 API 金鑰。透過你的帳號或金鑰進行的操作，視為你的行為。</li>
          <li>發現帳號或金鑰遭未經授權使用時，請立即變更密碼或撤銷金鑰，並通知我們。</li>
          <li>組織的擁有者與管理員可以邀請或移除成員，並決定成員能看到的網站。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="二、試用、方案與付款">
        <LegalList>
          <li>新組織可以免費試用 Growth 方案 14 天，不需要信用卡。試用結束後會轉為免費的 Free 方案，事件量、網站數、成員數與可使用的功能依方案頁面所示；超出上限的網站與成員，由擁有者選擇要保留的。</li>
          <li>付費方案按月計費，費用與每月事件量依方案頁面所示，付款由 Polar 處理。</li>
          <li>當月事件量達到方案上限時，本服務會暫停收集新資料，已收集的資料仍可查看；升級方案或進入下個計費週期後會恢復收集。</li>
          <li>訂閱結束時，組織會轉為 Free 方案，已收集的資料會保留。扣款失敗後，報表在 7 天內仍可查看，之後暫停使用，直到扣款成功或訂閱結束。</li>
          <li>你可以隨時取消訂閱，取消後於當期結束時生效。除法律另有規定外，已支付的費用不予退還。</li>
          <li>我們調整價格時，會在生效前至少 30 天通知你，新價格從下個計費週期開始適用。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="三、你的資料">
        <LegalList>
          <li>你透過本服務收集的網站資料屬於你。我們只依這份條款與隱私權政策處理，用來提供本服務。</li>
          <li>你負責依適用法律 (包括個人資料保護法) 告知你的網站訪客，並在需要時取得同意。</li>
          <li>請不要透過本服務傳送敏感個人資料，例如身分證字號、病歷、信用卡號碼或密碼。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="四、可接受的使用方式">
        <p>使用本服務時，你同意不會：</p>
        <LegalList>
          <li>在你沒有權限的網站安裝追蹤碼，或收集違法取得的資料。</li>
          <li>干擾、攻擊或試圖未經授權存取本服務、其他客戶的資料或我們的系統。</li>
          <li>傳送大量虛假事件，或以其他方式濫用、規避用量計算。</li>
          <li>將本服務用於任何違法用途，或轉售、出租本服務。</li>
        </LegalList>
        <p>違反時，我們可以暫停或終止你的帳號，並視情況通知你。</p>
      </LegalSection>

      <LegalSection title="五、AI 助理與 API">
        <p>
          你可以透過 AI 助理、MCP 或 API 金鑰存取本服務。這些工具代表你執行操作，其結果與影響由你負責；AI 產生的分析與建議可能不完全正確，請在做出重要決策前自行確認。
        </p>
      </LegalSection>

      <LegalSection title="六、服務變更與可用性">
        <p>
          我們會持續改善本服務，可能新增、調整或移除功能。我們會盡力維持服務穩定，但不保證服務不會中斷或完全沒有錯誤。重大且對你不利的變更，會事先通知你。
        </p>
      </LegalSection>

      <LegalSection title="七、智慧財產權">
        <p>本服務的軟體、介面、商標與內容屬於我們或我們的授權人。除了這份條款允許的使用方式，你不得複製、修改、反向工程或散布本服務。</p>
      </LegalSection>

      <LegalSection title="八、免責與責任限制">
        <LegalList>
          <li>本服務依「現況」提供。在法律允許的範圍內，我們不對特定目的的適用性或資料的完整、精確提供保證。</li>
          <li>在法律允許的範圍內，我們對間接、附帶或衍生性損失 (例如利潤或商機損失) 不負責任；對你的賠償總額，以你在損害發生前 12 個月內支付給我們的費用為上限。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="九、終止">
        <LegalList>
          <li>你可以隨時停止使用本服務，並刪除你的網站或組織。</li>
          <li>帳號終止後，你的資料會依隱私權政策刪除。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="十、條款變更">
        <p>我們可能會更新這份條款。重大變更會在生效前以 Email 或服務內公告通知你；變更生效後繼續使用本服務，即表示你同意更新後的條款。</p>
      </LegalSection>

      <LegalSection title="十一、準據法與管轄">
        <p>這份條款以中華民國法律為準據法。因本服務產生的爭議，雙方同意以臺灣臺北地方法院為第一審管轄法院。</p>
      </LegalSection>

      <LegalSection title="十二、聯絡我們">
        <p>
          對這份條款有任何問題，請寄信到 <ContactEmail />。
        </p>
      </LegalSection>
    </LegalPage>
  );
}

function TermsZhCN() {
  return (
    <LegalPage
      title="服务条款"
      intro={
        <p>
          欢迎使用 Tallyo。本条款是你与 Tallyo（以下简称“我们”）之间就使用 Tallyo 网站分析服务（以下简称“本服务”）达成的协议。创建账号或使用本服务，即表示你同意本条款及我们的
          <Link to="/privacy" className="text-brand underline decoration-brand-line underline-offset-2">
            隐私政策
          </Link>
          。如果你代表公司或组织使用本服务，你保证有权代表该公司或组织同意本条款。
        </p>
      }
    >
      <LegalSection title="一、账号">
        <LegalList>
          <li>注册时你需要提供准确的信息，并妥善保管密码和 API 密钥。通过你的账号或密钥进行的操作，均视为你本人的行为。</li>
          <li>如发现账号或密钥被未经授权使用，请立即修改密码或撤销密钥，并通知我们。</li>
          <li>组织的所有者和管理员可以邀请或移除成员，并决定成员可以查看哪些网站。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="二、试用、方案与付款">
        <LegalList>
          <li>新组织可免费试用 Growth 方案 14 天，无需绑定信用卡。试用结束后将转为免费的 Free 方案，事件量、网站数、成员数及可用功能以方案页面所示为准；超出上限的网站和成员，由所有者选择保留哪些。</li>
          <li>付费方案按月计费，费用和每月事件量以方案页面所示为准，付款由 Polar 处理。</li>
          <li>当月事件量达到方案上限时，本服务将暂停收集新数据，已收集的数据仍可查看；升级方案或进入下一个计费周期后将恢复收集。</li>
          <li>订阅结束时，组织将转为 Free 方案，已收集的数据会被保留。扣款失败后，报表在 7 天内仍可查看，之后将暂停使用，直至扣款成功或订阅结束。</li>
          <li>你可以随时取消订阅，取消将于当期结束时生效。除法律另有规定外，已支付的费用不予退还。</li>
          <li>我们调整价格时，将在生效前至少 30 天通知你，新价格自下一个计费周期起适用。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="三、你的数据">
        <LegalList>
          <li>你通过本服务收集的网站数据归你所有。我们仅依据本条款和隐私政策处理这些数据，用于提供本服务。</li>
          <li>你有责任依据适用法律（包括个人信息保护相关法律）告知你的网站访客，并在必要时征得其同意。</li>
          <li>请勿通过本服务发送敏感个人信息，例如身份证号码、病历、信用卡号码或密码。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="四、使用规范">
        <p>使用本服务时，你同意不会：</p>
        <LegalList>
          <li>在未获授权的网站上安装跟踪代码，或收集以违法方式获取的数据。</li>
          <li>干扰、攻击或试图未经授权访问本服务、其他客户的数据或我们的系统。</li>
          <li>发送大量虚假事件，或以其他方式滥用、规避用量计算。</li>
          <li>将本服务用于任何违法用途，或转售、出租本服务。</li>
        </LegalList>
        <p>如有违反，我们可以暂停或终止你的账号，并视情况通知你。</p>
      </LegalSection>

      <LegalSection title="五、AI 助手与 API">
        <p>
          你可以通过 AI 助手、MCP 或 API 密钥访问本服务。这些工具代表你执行操作，其结果和影响由你负责；AI 生成的分析和建议可能不完全准确，请在做出重要决策前自行核实。
        </p>
      </LegalSection>

      <LegalSection title="六、服务变更与可用性">
        <p>
          我们会持续改进本服务，可能新增、调整或移除功能。我们会尽力保持服务稳定，但不保证服务不会中断或完全没有错误。对你不利的重大变更，我们会事先通知你。
        </p>
      </LegalSection>

      <LegalSection title="七、知识产权">
        <p>本服务的软件、界面、商标和内容归我们或我们的许可方所有。除本条款允许的使用方式外，你不得复制、修改、反向工程或分发本服务。</p>
      </LegalSection>

      <LegalSection title="八、免责声明与责任限制">
        <LegalList>
          <li>本服务按“现状”提供。在法律允许的范围内，我们不对特定用途的适用性或数据的完整性、准确性作任何保证。</li>
          <li>在法律允许的范围内，我们不对间接、附带或后果性损失（例如利润或商业机会损失）承担责任；我们对你的赔偿总额，以你在损害发生前 12 个月内向我们支付的费用为上限。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="九、终止">
        <LegalList>
          <li>你可以随时停止使用本服务，并删除你的网站或组织。</li>
          <li>账号终止后，你的数据将依据隐私政策删除。</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="十、条款变更">
        <p>我们可能会更新本条款。重大变更将在生效前通过邮件或服务内公告通知你；变更生效后你继续使用本服务，即表示你同意更新后的条款。</p>
      </LegalSection>

      <LegalSection title="十一、适用法律与争议管辖">
        <p>本条款适用中华民国（台湾）法律。因本服务产生的争议，双方同意以台湾台北地方法院为第一审管辖法院。</p>
      </LegalSection>

      <LegalSection title="十二、联系我们">
        <p>
          如对本条款有任何疑问，请发送邮件至 <ContactEmail />。
        </p>
      </LegalSection>
    </LegalPage>
  );
}

function TermsEn() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          Welcome to Tallyo. These terms are the agreement between you and Tallyo (&ldquo;we&rdquo;) for using the Tallyo website analytics service (the &ldquo;Service&rdquo;). By
          creating an account or using the Service, you agree to these terms and our{" "}
          <Link to="/privacy" className="text-brand underline decoration-brand-line underline-offset-2">
            Privacy Policy
          </Link>
          . If you use the Service on behalf of a company or organization, you confirm that you are authorized to accept these terms on its behalf.
        </p>
      }
    >
      <LegalSection title="1. Accounts">
        <LegalList>
          <li>You must sign up with accurate information and keep your password and API keys safe. Anything done through your account or keys is treated as done by you.</li>
          <li>If you find your account or a key being used without permission, change your password or revoke the key right away, and let us know.</li>
          <li>Owners and admins of an organization can invite or remove members and decide which sites they can see.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="2. Trial, plans and payment">
        <LegalList>
          <li>New organizations get a free 14-day trial of the Growth plan, no credit card required. After the trial, the organization moves to the Free plan, whose event, site and member limits and included features are shown on the plans page; owners choose which sites and members to keep when there are more than it allows.</li>
          <li>Paid plans are billed monthly, with prices and monthly event allowances as shown on the plans page. Payments are processed by Polar.</li>
          <li>
            When a month&rsquo;s events reach the plan&rsquo;s limit, the Service pauses collecting new data while existing data stays readable; collection resumes when you upgrade or
            the next billing period begins.
          </li>
          <li>
            When a subscription ends, the organization moves to the Free plan and the data already collected is kept. After a failed charge, reports stay readable for 7 days and
            are then paused until the charge succeeds or the subscription ends.
          </li>
          <li>You can cancel anytime; cancellation takes effect at the end of the current period. Except as required by law, fees paid are non-refundable.</li>
          <li>If we change prices, we&rsquo;ll notify you at least 30 days in advance, and new prices apply from the next billing period.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="3. Your data">
        <LegalList>
          <li>The website data you collect through the Service belongs to you. We process it only under these terms and the Privacy Policy, to provide the Service.</li>
          <li>You are responsible for informing your website&rsquo;s visitors and obtaining consent where required by applicable law (including personal data protection laws).</li>
          <li>Please don&rsquo;t send sensitive personal data through the Service, such as national ID numbers, medical records, credit card numbers or passwords.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="4. Acceptable use">
        <p>When using the Service, you agree not to:</p>
        <LegalList>
          <li>Install the snippet on sites you aren&rsquo;t authorized to, or collect data obtained unlawfully.</li>
          <li>Interfere with, attack, or attempt unauthorized access to the Service, other customers&rsquo; data or our systems.</li>
          <li>Send large volumes of fake events, or otherwise abuse or circumvent usage metering.</li>
          <li>Use the Service for any unlawful purpose, or resell or rent out the Service.</li>
        </LegalList>
        <p>If you do, we may suspend or terminate your account, and will notify you where appropriate.</p>
      </LegalSection>

      <LegalSection title="5. AI assistant and API">
        <p>
          You can access the Service through the AI assistant, MCP or API keys. These tools act on your behalf, and you are responsible for their results and effects; analyses and
          suggestions produced by AI may not be fully accurate, so please verify them before making important decisions.
        </p>
      </LegalSection>

      <LegalSection title="6. Changes and availability">
        <p>
          We keep improving the Service and may add, change or remove features. We do our best to keep the Service stable, but don&rsquo;t guarantee it will be uninterrupted or
          error-free. We&rsquo;ll notify you in advance of material changes that work against you.
        </p>
      </LegalSection>

      <LegalSection title="7. Intellectual property">
        <p>
          The Service&rsquo;s software, interface, trademarks and content belong to us or our licensors. Except as these terms allow, you may not copy, modify, reverse engineer or
          distribute the Service.
        </p>
      </LegalSection>

      <LegalSection title="8. Disclaimers and limitation of liability">
        <LegalList>
          <li>
            The Service is provided &ldquo;as is&rdquo;. To the extent permitted by law, we make no warranties of fitness for a particular purpose or of the completeness or accuracy
            of data.
          </li>
          <li>
            To the extent permitted by law, we are not liable for indirect, incidental or consequential losses (such as lost profits or opportunities); our total liability to you is
            capped at the fees you paid us in the 12 months before the damage occurred.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="9. Termination">
        <LegalList>
          <li>You can stop using the Service at any time and delete your sites or organization.</li>
          <li>Once an account is terminated, your data is deleted according to the Privacy Policy.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="10. Changes to these terms">
        <p>
          We may update these terms. We&rsquo;ll notify you of material changes by email or in the Service before they take effect; continuing to use the Service after a change takes
          effect means you accept the updated terms.
        </p>
      </LegalSection>

      <LegalSection title="11. Governing law and jurisdiction">
        <p>
          These terms are governed by the laws of the Republic of China (Taiwan). Both parties agree that the Taiwan Taipei District Court has jurisdiction as the court of first
          instance for disputes arising from the Service.
        </p>
      </LegalSection>

      <LegalSection title="12. Contact us">
        <p>
          If you have any questions about these terms, email <ContactEmail />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
