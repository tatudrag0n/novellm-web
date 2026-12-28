import type { Metadata } from "next";
import type { ReactNode } from "react";
import { connection } from "next/server";
import "./globals.css";
import { getSiteSettings } from "@/lib/site-settings/store";
import { getThemeBootstrapScript } from "@/lib/theme";
import { auth } from "@/auth";
import { isBetaTester } from "@/lib/beta";
import { AppDialogHost } from "@/components/ui/AppDialog";

const TITLE = "Novellm — AIがエディタの中で動く小説執筆エディタ";
const DESCRIPTION =
  "AIはエディタの中で直接動く小説執筆エディタ。設定資料は貼ればAIが人物・用語・年表に分け、本文の設定矛盾をAIが拾う。キャラクター同士の会話シミュレーション、レイアウト編集と着せ替え、制作記録に基づくAI生成度の判定つき。原稿はカクヨム記法・なろう記法で書き出せる。AIはBYOKで主要プロバイダーに対応。ベータ版公開中。";

export const metadata: Metadata = {
  metadataBase: new URL("https://novellm.mct-official.com"),
  title: {
    default: TITLE,
    template: "%s | Novellm",
  },
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "ja_JP",
    url: "https://novellm.mct-official.com",
    siteName: "Novellm",
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Novellm — AIがエディタの中で動く小説執筆エディタ",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.png"],
  },
  verification: {
    google: "E3iiQAN9i7dKmejVcbTKu6jdO44FIRnxZBj8HHJiQys",
  },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // サイト設定は管理画面の保存を即座にサイト全体へ反映させたいので、必ずリクエスト時に読む。
  // （connection() が無いと、認証を使わないページはビルド時に静的化され、
  //   ビルド時点の設定が焼き付いてしまう）
  await connection();
  const [settings, session] = await Promise.all([getSiteSettings(), auth()]);
  // ベータテスター限定テーマの対象判定はサーバー側で確定させ、bootstrap へ渡す
  const betaTester = await isBetaTester(session?.user?.id);
  return (
    <html lang="ja" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* ユーザーが選んだテーマ(localStorage)が最優先。未選択のときだけサイト既定テーマを使う */}
        <script
          dangerouslySetInnerHTML={{
            __html: getThemeBootstrapScript(settings.themeDefault, { betaTester }),
          }}
        />
        {/* スクロール出現アニメーションの初期状態を描画前に決める。
            観測側（RevealObserver）が起動しなければ数秒で全表示へ倒す */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "document.documentElement.classList.add('motion-ready');" +
              "setTimeout(function(){var d=document.documentElement;" +
              "if(!d.classList.contains('motion-observed'))d.classList.add('motion-fallback')},3000);",
          }}
        />
        {/* Cloudflare Web Analytics（type="module" は仕様上 deferred 実行される） */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script
          type="module"
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={'{"token": "2ebbe5653b6d48cbb2184d3127fb109c"}'}
        />
      </head>
      <body
        className="min-h-full flex flex-col bg-neutral-950 text-neutral-100"
        data-site-name={settings.siteName}
      >
        {children}
        <AppDialogHost />
      </body>
    </html>
  );
}
