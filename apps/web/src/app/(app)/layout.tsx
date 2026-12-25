import { requireUser } from "@/server/session";
import { getDb } from "@/server/db";
import { isEmailVerified } from "@/core/auth";
import { resendVerificationAction } from "@/server/actions";
import { BottomNav } from "@/components/BottomNav";
import { LiveRefresh } from "@/components/LiveRefresh";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const userId = await requireUser();
  const verified = await isEmailVerified(await getDb(), userId);
  return (
    <div className="mx-auto max-w-5xl md:flex md:gap-8 md:px-6 md:py-8">
      <aside className="md:sticky md:top-8 md:h-fit md:w-48 md:shrink-0">
        <p className="hidden px-3 pb-4 text-sm font-semibold tracking-widest text-brand md:block">DAYFLOW</p>
        <BottomNav />
        <LiveRefresh />
      </aside>
      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 md:px-0 md:pt-0 md:pb-8">
        {!verified && (
          <form action={resendVerificationAction} className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
            <span className="flex-1">Confirma tu email para poder recuperar la cuenta si olvidas la contraseña.</span>
            <button className="underline">Reenviar enlace</button>
          </form>
        )}
        {children}
      </main>
    </div>
  );
}
