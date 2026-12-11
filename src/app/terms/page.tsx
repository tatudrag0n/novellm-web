import { LegalLayout, LegalSection } from "@/components/legal/LegalLayout";
import { LEGAL_CONFIG, legalValue } from "@/lib/legal/config";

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
          本サービスはパスキー(WebAuthn)による認証を基本とし、パスキーが使えない環境向けに
          メールアドレスとパスワードによる認証も提供します。利用者は自己の責任で認証情報を管理するものとし、
          端末の紛失等による利用不能について運営者は責任を負いません。
        </p>
      </LegalSection>

      <LegalSection title="第3条(料金および支払い)">
        <p>
          有料プランの料金はプランページに表示する金額(税込)とします。支払いは Stripe
          を通じたクレジットカード決済によります。有料プランは、利用者が解約しない限り、
          選択した周期で自動更新され、更新時に自動で決済されます。解約は契約管理画面から
          行え、解約後も期間終了まで利用できます。解約に伴う日割り精算・返金は行いません。
          デジタルサービスの性質上、決済完了後の返金は原則として行いません(二重決済や
          本サービスの重大な障害があった場合を除きます)。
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

      <LegalSection title="第7条(公開機能とAI生成度の表示)">
        <p>
          利用者は、自身の作品を公開設定にすることで、本サービス上に作品を公開できます。
          公開した作品は、誰でも閲覧できる状態になります。公開する内容について権利処理等の
          責任は利用者が負うものとし、運営者は、法令または本規約に違反する公開作品を
          予告なく非公開化または削除できます。
        </p>
        <p>
          公開ページに表示される「AI生成度」は、本サービス内での制作記録(AI の生成・手入力・
          貼り付け等の経路の記録)に基づく来歴表示であり、外部で作成された文章に対する
          判定結果ではありません。制作記録の性質上、表示が実際の執筆過程と異なる場合が
          あり得ることを利用者は承諾するものとします。
        </p>
      </LegalSection>

      <LegalSection title="第8条(未成年者)">
        <p>
          未成年者が有料プランを申し込む場合は、保護者の同意を得るものとします。
          同意なく申し込まれた有料プランは、取り消しの対象となることがあります。
        </p>
      </LegalSection>

      <LegalSection title="第9条(サービスの変更・停止)">
        <p>
          運営者は、事前の告知なく本サービスの内容を変更し、または提供を停止することがあります。
          これにより利用者に生じた損害について、運営者は責任を負いません。
        </p>
      </LegalSection>

      <LegalSection title="第10条(免責)">
        <p>
          運営者は、本サービスの完全性・正確性・可用性を保証しません。データの消失に備え、
          利用者は必要に応じてエクスポート機能等でバックアップを行うものとします。
        </p>
      </LegalSection>

      <LegalSection title="第11条(準拠法・管轄)">
        <p>本規約は日本法に準拠し、運営者の所在地を管轄する裁判所を第一審の専属的合意管轄とします。</p>
      </LegalSection>

      <LegalSection title="第12条(お問い合わせ)">
        <p>
          {legalValue(LEGAL_CONFIG.operatorName)}
          <br />
          メール: {legalValue(LEGAL_CONFIG.email)}
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
