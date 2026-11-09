import { LegalLayout, LegalSection } from "@/components/legal/LegalLayout";
import { LEGAL_CONFIG } from "@/lib/legal/config";

export const metadata = {
  title: "利用規約",
  description: "Novellm の利用規約。サービスの利用条件、禁止事項、アカウントの削除について定めています。",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalLayout title="利用規約">
      <p>
        この利用規約(以下「本規約」)は、{LEGAL_CONFIG.serviceName}(以下「本サービス」)の
        利用条件を定めるものです。利用者は本規約に同意のうえ本サービスを利用するものとします。
      </p>

      <LegalSection title="第1条(適用)">
        <p>本規約は、利用者と運営者との間の本サービスの利用に関わる一切の関係に適用されます。</p>
      </LegalSection>

      <LegalSection title="第2条(アカウント)">
        <p>
          本サービスはパスキー(WebAuthn)による認証を行います。利用者は自己の責任で認証情報を管理するものとし、
          端末の紛失等による利用不能について運営者は責任を負いません。
        </p>
      </LegalSection>

      <LegalSection title="第3条(料金および支払い)">
        <p>
          有料プランの料金はプランページに表示する金額(税込)とします。支払いは Stripe
          を通じたクレジットカード決済によります。解約は契約管理画面から行え、期間終了まで利用できます。
        </p>
      </LegalSection>

      <LegalSection title="第4条(BYOK・外部AIサービス)">
        <p>
          AI 機能は、利用者自身が契約する外部 AI プロバイダーの API キー(BYOK)を用いて提供されます。
          AI の利用料金・利用条件・出力の取り扱いは、利用者と当該プロバイダーとの間の契約に従います。
          運営者は AI の出力内容について保証しません。
        </p>
      </LegalSection>

      <LegalSection title="第5条(禁止事項)">
        <p>
          利用者は、法令違反、他者の権利侵害、本サービスの運営を妨害する行為、不正アクセス、
          過度な負荷をかける行為、その他運営者が不適切と判断する行為を行ってはなりません。
        </p>
      </LegalSection>

      <LegalSection title="第6条(コンテンツの権利)">
        <p>
          利用者が本サービスに入力・保存した文章等の著作権は利用者に帰属します。
          運営者は、サービスの提供・保守に必要な範囲でのみこれを取り扱います。
        </p>
      </LegalSection>

      <LegalSection title="第7条(サービスの変更・停止)">
        <p>
          運営者は、事前の告知なく本サービスの内容を変更し、または提供を停止することがあります。
          これにより利用者に生じた損害について、運営者は責任を負いません。
        </p>
      </LegalSection>

      <LegalSection title="第8条(免責)">
        <p>
          運営者は、本サービスの完全性・正確性・可用性を保証しません。データの消失に備え、
          利用者は必要に応じてエクスポート機能等でバックアップを行うものとします。
        </p>
      </LegalSection>

      <LegalSection title="第9条(準拠法・管轄)">
        <p>本規約は日本法に準拠し、運営者の所在地を管轄する裁判所を第一審の専属的合意管轄とします。</p>
      </LegalSection>

      <LegalSection title="第10条(お問い合わせ)">
        <p>
          {LEGAL_CONFIG.operatorName}
          <br />
          メール: {LEGAL_CONFIG.email}
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
