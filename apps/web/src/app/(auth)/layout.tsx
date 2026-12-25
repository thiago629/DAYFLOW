import { Logo, WelcomeArt } from "@/components/art";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#2f6f5e] via-[#3a8670] to-[#6fbf9c] p-10 text-white md:flex md:flex-col">
        <div className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-32 -right-20 size-96 rounded-full bg-white/10" />
        <div className="relative rounded-2xl bg-white/95 px-3 py-2 self-start"><Logo /></div>
        <div className="relative my-auto">
          <WelcomeArt className="mx-auto w-full max-w-md drop-shadow-xl" />
          <h2 className="mt-6 text-3xl font-bold leading-tight">Tu día, tu casa y tu familia, en un solo lugar.</h2>
          <ul className="mt-4 space-y-1.5 text-white/85">
            <li>• Tareas, calendario y comidas que se coordinan solos</li>
            <li>• Listas compartidas e inventario de casa</li>
            <li>• Presupuesto y entrenos, sin complicaciones</li>
          </ul>
        </div>
      </aside>
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
        <div className="mb-8 md:hidden">
          <Logo />
          <WelcomeArt className="mx-auto mt-4 w-full max-w-[280px]" />
          <p className="muted mt-2 text-center">Tu día, tu casa y tu familia, en un solo lugar.</p>
        </div>
        {children}
      </main>
    </div>
  );
}
