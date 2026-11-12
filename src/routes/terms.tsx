import { createFileRoute, Link } from "@tanstack/react-router";

import { ContactEmail, LegalList, LegalPage, LegalSection } from "../components/legal.js";

export const Route = createFileRoute("/terms")({
  staticData: {
    description: "Tallyo's terms of service: accounts, plans and billing, acceptable use, data and liability. Public.",
  },
  component: Terms,
});

function Terms() {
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
          <li>新組織可以免費試用 14 天，不需要信用卡。試用結束後，需要訂閱付費方案才能繼續收集資料。</li>
          <li>付費方案按月計費，費用與每月事件量依方案頁面所示，付款由 Polar 處理。</li>
          <li>當月事件量達到方案上限時，本服務會暫停收集新資料，已收集的資料仍可查看；升級方案或進入下個計費週期後會恢復收集。</li>
          <li>試用結束或訂閱結束時，本服務會暫停收集新資料。停止付費 (含扣款失敗) 後，報表在 7 天內仍可查看，之後暫停使用；資料保留 90 天，期滿前沒有恢復付費，組織與所有資料會刪除。</li>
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
