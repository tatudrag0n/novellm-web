import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/AppHeader";
import { AccountDangerZone } from "@/components/account/AccountDangerZone";
import { getCurrentUser } from "@/lib/auth";
import { getSubscription } from "@/lib/billing/store";

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/signin");
  const subscription = await getSubscription(user.id);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-6">
        <div className="mb-4">
          <h1 className="text-lg font-bold">アカウント</h1>
          <p className="mt-1 text-[11px] text-neutral-500">{user.email}</p>
        </div>
        <AccountDangerZone
          email={user.email}
          hasSubscription={Boolean(subscription.stripeSubscriptionId)}
        />
      </main>
    </div>
  );
}
