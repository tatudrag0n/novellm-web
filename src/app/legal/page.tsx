import { LegalLayout, LegalSection } from "@/components/legal/LegalLayout";
import { LEGAL_CONFIG, legalValue } from "@/lib/legal/config";
import { PLANS, PLAN_ORDER, planPrice } from "@/lib/billing/plans";

export const metadata = {
  title: "特定商取引法に基づく表記",
  description: "Novellm の特定商取引法に基づく表記。販売事業者、料金、支払方法、返金についての表記です。",
  alternates: { canonical: "/legal" },
};

export default function LegalPage() {
  const paidPlans = PLAN_ORDER.filter((id) => id !== "free");
  return (
    <LegalLayout title="特定商取引法に基づく表記">
      <LegalSection title="販売事業者">
        <p>{legalValue(LEGAL_CONFIG.operatorName)}</p>
      </LegalSection>
      <LegalSection title="運営責任者">
        <p>{legalValue(LEGAL_CONFIG.representative)}</p>
      </LegalSection>
      <LegalSection title="所在地">
        <p>{legalValue(LEGAL_CONFIG.address)}</p>
      </LegalSection>
      <LegalSection title="連絡先">
        <p>
          電話: {legalValue(LEGAL_CONFIG.phone)}
          <br />
          メール: {legalValue(LEGAL_CONFIG.email)}
        </p>
        <p>
          お問い合わせへの回答は、原則としてメールで行います。電話番号・所在地の開示請求にも
          メールで対応します。
        </p>
      </LegalSection>
      <LegalSection title="販売価格">
        <p>ベータ期間中は有料プランの販売を行っておらず、無料プランのみ提供しています。有料プランの料金は次のとおり予定しています(すべて税込)。</p>
        <table className="mt-2 w-full max-w-md text-left">
          <thead>
            <tr className="border-b border-neutral-700">
              <th className="py-1 pr-3 font-medium">プラン</th>
              <th className="py-1 pr-3 font-medium">月払い</th>
              <th className="py-1 font-medium">年払い</th>
            </tr>
          </thead>
          <tbody>
            {paidPlans.map((id) => (
              <tr key={id} className="border-b border-neutral-800">
                <td className="py-1 pr-3">{PLANS[id].name}</td>
                <td className="py-1 pr-3">¥{planPrice(id, "month").toLocaleString()} / 月</td>
                <td className="py-1">¥{planPrice(id, "year").toLocaleString()} / 年</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2">年払いは月払いの 12 か月分から 2 か月分を割り引いた価格です。</p>
      </LegalSection>
      <LegalSection title="商品代金以外の必要料金">
        <p>
          本サービスの利用に必要なインターネット接続料金・通信料金等は利用者の負担です。
          AI 機能は利用者自身の API キー(BYOK)で動作するため、AI
          プロバイダーの利用料金は利用者と当該プロバイダーとの契約に基づき、別途発生します。
        </p>
      </LegalSection>
      <LegalSection title="支払方法・支払時期">
        <p>
          クレジットカード決済(Stripe)。申込時に初回分を決済します。以降は、解約しない限り
          選択した周期(月払いは 1 か月ごと、年払いは 1 年ごと)で自動更新され、更新時に
          自動で決済されます。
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
          契約管理画面からいつでも解約できます。解約しても契約期間の終了までは有料機能を
          利用でき、期間終了後は自動更新されません。解約に伴う日割り精算・返金はありません。
        </p>
      </LegalSection>
      <LegalSection title="動作環境">
        <p>
          最新版の主要ブラウザ(Chrome / Edge / Firefox / Safari)での利用を推奨します。
          パスキー認証には対応した端末・ブラウザが必要ですが、パスキーが使えない環境では
          メールアドレスとパスワードでもご利用いただけます。
        </p>
      </LegalSection>
      <LegalSection title="特別な条件">
        <p>
          未成年者が有料プランを申し込む場合は、保護者の同意を得てください。
          同意なく申し込まれた場合は、取り消しの対象となることがあります。
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
