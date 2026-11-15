import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { PasskeySettings } from "@/components/security/PasskeySettings";
import { PasswordSettings } from "@/components/security/PasswordSettings";
import { getCurrentUser } from "@/lib/auth";

export default async function SecurityPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/signin");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-4">
          <h1 className="text-lg font-bold">セキュリティ</h1>
          <p className="mt-1 text-[11px] text-neutral-500">
            パスキー・パスワード・復旧コードを管理します。
          </p>
        </div>
        <PasskeySettings />
        <PasswordSettings />
      </main>
    </div>
  );
}
