import { LegalLayout, LegalSection } from "@/components/legal/LegalLayout";
import { LEGAL_CONFIG } from "@/lib/legal/config";

export const metadata = {
  title: "特定商取引法に基づく表記",
  description: "Novellm の特定商取引法に基づく表記。販売事業者、料金、支払方法、返金についての表記です。",
  alternates: { canonical: "/legal" },
};

export default function LegalPage() {
  return (
    <LegalLayout title="特定商取引法に基づく表記">
      <LegalSection title="販売事業者">
        <p>{LEGAL_CONFIG.operatorName}</p>
      </LegalSection>
      <LegalSection title="所在地">
        <p>{LEGAL_CONFIG.address}</p>
      </LegalSection>
      <LegalSection title="連絡先">
        <p>
          電話: {LEGAL_CONFIG.phone}
          <br />
          メール: {LEGAL_CONFIG.email}
        </p>
      </LegalSection>
      <LegalSection title="販売価格">
        <p>
          各プランの料金はプランページに表示しています(税込)。年払いは月額換算で 2
          か月分お得な価格です。
        </p>
      </LegalSection>
      <LegalSection title="支払方法・支払時期">
        <p>
          クレジットカード決済(Stripe)。申込時に初回決済、以降は選択した周期で自動更新されます。
        </p>
      </LegalSection>
      <LegalSection title="引渡し時期">
        <p>決済完了後、ただちに有料機能をご利用いただけます。</p>
      </LegalSection>
      <LegalSection title="返品・返金">
        <p>
          デジタルサービスの性質上、決済完了後の返金は原則として行いません。
          二重決済や当サービスの重大な障害があった場合は、個別に対応します。
        </p>
      </LegalSection>
      <LegalSection title="解約">
        <p>
          契約管理画面からいつでも解約できます。解約後も契約期間の終了までは有料機能を利用できます。
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
