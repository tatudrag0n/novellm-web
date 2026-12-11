import type { ReactNode } from "react";

export const metadata = {
  title: "ログイン・新規登録",
  description:
    "Novellm へのログイン・新規登録。パスキー（推奨）またはメールアドレスとパスワードで利用できます。",
  alternates: { canonical: "/signin" },
};

export default function SignInLayout({ children }: { children: ReactNode }) {
  return children;
}
