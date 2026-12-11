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

      <LegalSection title="1. 取得する情報">
        <p>
          メールアドレス、表示名、パスキーの公開鍵、パスワードのハッシュ、作品・設定資料・本文、AI
          プロバイダーの API キー(暗号化して保存)、決済に関する情報(Stripe が管理)、
          アクセスログ・障害ログを取得します。
        </p>
      </LegalSection>

      <LegalSection title="2. 利用目的">
        <p>
          アカウント認証、作品データの保存・同期、AI 機能の提供、課金・契約管理、
          不正利用の防止、障害対応およびサービス改善のために利用します。
        </p>
      </LegalSection>

      <LegalSection title="3. 外部サービスへの委託・送信">
        <p>
          インフラは Cloudflare(Workers / D1)、決済は Stripe を利用します。
          AI 機能の実行時には、利用者が設定したプロバイダーへ本文等が送信されます。
          送信先・保存期間・学習利用の有無は各プロバイダーの規約に従います。
        </p>
      </LegalSection>

      <LegalSection title="4. 公開した作品について">
        <p>
          利用者が公開設定にした作品は、タイトル・作者名・紹介文・本文が誰でも閲覧できる
          状態で表示されます。AI生成度を表示する設定の場合は、公開時点の制作記録の内訳
          (AI 生成・手入力・貼り付け等の割合)もあわせて表示されます。公開を取りやめると、
          以後の閲覧はできなくなります。
        </p>
      </LegalSection>

      <LegalSection title="5. API キーの管理">
        <p>
          API キーは AES-GCM で暗号化して保存し、画面にはマスク表示のみ行います。
          平文のキーをログやレスポンスに含めません。
        </p>
      </LegalSection>

      <LegalSection title="6. Cookie 等">
        <p>
          ログイン状態の維持およびパスキーのチャレンジ検証のために Cookie を使用します。
        </p>
      </LegalSection>

      <LegalSection title="7. 保存期間・削除">
        <p>
          アカウントおよびデータは、利用者の削除操作または退会により削除されます。
          法令上保存が必要な決済情報は、Stripe および法令の定めに従い保存されます。
        </p>
      </LegalSection>

      <LegalSection title="8. 開示・訂正・削除">
        <p>
          利用者は自己の情報の開示・訂正・削除を請求できます。下記の連絡先までご連絡ください。
        </p>
      </LegalSection>

      <LegalSection title="9. 改定">
        <p>本ポリシーは必要に応じて改定し、本ページに掲載します。</p>
      </LegalSection>

      <LegalSection title="10. お問い合わせ">
        <p>
          {legalValue(LEGAL_CONFIG.operatorName)}
          <br />
          メール: {legalValue(LEGAL_CONFIG.email)}
        </p>
      </LegalSection>
    </LegalLayout>
  );
}
