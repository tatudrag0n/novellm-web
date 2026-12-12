import { LegalLayout, LegalSection } from "@/components/legal/LegalLayout";
import { LEGAL_CONFIG, legalValue } from "@/lib/legal/config";

export const metadata = {
  title: "プライバシーポリシー",
  description: "Novellm における個人情報の取り扱いについて。取得する情報、利用目的、保管方法を定めています。",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalLayout title="プライバシーポリシー">
      <p>
        {LEGAL_CONFIG.serviceName}(以下「本サービス」)における個人情報の取り扱いを定めます。
      </p>

      <LegalSection title="1. 個人情報取扱事業者">
        <p>
          本サービスにおける個人情報取扱事業者は、{legalValue(LEGAL_CONFIG.operatorName)} です。
          所在地は、請求があれば遅滞なく開示します。連絡先は末尾のお問い合わせ先をご覧ください。
        </p>
      </LegalSection>

      <LegalSection title="2. 取得する情報">
        <p>
          メールアドレス、表示名、パスキーの公開鍵、パスワードのハッシュ、作品・設定資料・本文、AI
          プロバイダーの API キー(暗号化して保存)、決済に関する情報(Stripe が管理)、
          アクセスログ・障害ログを取得します。
        </p>
      </LegalSection>

      <LegalSection title="3. 利用目的">
        <p>
          アカウント認証、作品データの保存・同期、AI 機能の提供、課金・契約管理、
          不正利用の防止、障害対応およびサービス改善のために利用します。
        </p>
      </LegalSection>

      <LegalSection title="4. 外部サービスへの委託・送信">
        <p>
          インフラは Cloudflare(Workers / D1)、決済は Stripe を利用します。
          これらはいずれも海外事業者であり、利用者の情報は日本国外のサーバーで
          処理・保存される場合があります。
          AI 機能の実行時には、利用者が設定したプロバイダーへ本文等が送信されます。
          AI プロバイダーも海外事業者である場合があり、送信先・保存期間・学習利用の有無は
          各プロバイダーの規約に従います。
        </p>
      </LegalSection>

      <LegalSection title="5. 公開した作品について">
        <p>
          利用者が公開設定にした作品は、タイトル・作者名・紹介文・本文が誰でも閲覧できる
          状態で表示されます。AI生成度を表示する設定の場合は、公開時点の制作記録の内訳
          (AI 生成・手入力・貼り付け等の割合)もあわせて表示されます。公開を取りやめると、
          以後の閲覧はできなくなります。
        </p>
      </LegalSection>

      <LegalSection title="6. API キーの管理">
        <p>
          API キーは AES-GCM で暗号化して保存し、画面にはマスク表示のみ行います。
          平文のキーをログやレスポンスに含めません。
        </p>
      </LegalSection>

      <LegalSection title="7. Cookie 等">
        <p>
          ログイン状態の維持およびパスキーのチャレンジ検証のために Cookie を使用します。
        </p>
      </LegalSection>

      <LegalSection title="8. 保存期間・削除">
        <p>
          取得した情報は、アカウントが存続する間、利用目的の達成に必要な範囲で保存します。
          アカウントを削除すると、作品・設定資料・本文・API キー・感想・評価等のデータは
          あわせて削除されます。アクセスログ・障害ログは、障害対応および不正利用の防止に
          必要な期間保存した後、削除または匿名化します。
          法令上保存が必要な決済情報は、Stripe および法令の定めに従い保存されます。
        </p>
      </LegalSection>

      <LegalSection title="9. 開示・訂正・削除の請求">
        <p>
          利用者は、自己の個人情報の開示・訂正・削除・利用停止を請求できます。
          末尾のお問い合わせ先メールアドレスまでご連絡ください。本人確認を行ったうえで、
          法令の定めに従い対応します。アカウントの削除は、設定画面から利用者自身でも行えます。
        </p>
      </LegalSection>

      <LegalSection title="10. 改定">
        <p>本ポリシーは必要に応じて改定し、本ページに掲載します。</p>
      </LegalSection>

      <LegalSection title="11. お問い合わせ">
        <p>
          {legalValue(LEGAL_CONFIG.operatorName)}
          <br />
          メール: {legalValue(LEGAL_CONFIG.email)}
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
