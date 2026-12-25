import { requireUser } from "@/server/session";
import { BottomNav } from "@/components/BottomNav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <div className="mx-auto max-w-5xl md:flex md:gap-8 md:px-6 md:py-8">
      <aside className="md:sticky md:top-8 md:h-fit md:w-48 md:shrink-0">
        <p className="hidden px-3 pb-4 text-sm font-semibold tracking-widest text-brand md:block">DAYFLOW</p>
        <BottomNav />
      </aside>
      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 md:px-0 md:pt-0 md:pb-8">{children}</main>
    </div>
  );
}
