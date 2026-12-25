export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-8">
        <p className="text-sm font-semibold tracking-widest text-brand">DAYFLOW</p>
        <p className="muted mt-1">Tu día, tu casa y tu familia, en un solo lugar.</p>
      </div>
      {children}
    </main>
  );
}
