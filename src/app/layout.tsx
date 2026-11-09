import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { getThemeBootstrapScript } from "@/lib/theme";

const TITLE = "Novellm — 日本語小説の執筆環境";
const DESCRIPTION =
  "ルビ・圏点の本文エディタ、人物設定、世界観、表現集、設定資料の AI 自動振り分けをひとつに。AI は BYOK で、使うモデルと費用を選べます。";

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
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
  verification: {
    google: "E3iiQAN9i7dKmejVcbTKu6jdO44FIRnxZBj8HHJiQys",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: getThemeBootstrapScript() }} />
      </head>
      <body className="min-h-full flex flex-col bg-neutral-950 text-neutral-100">
        {children}
      </body>
    </html>
  );
}
