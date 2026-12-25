export const metadata = { title: "Sin conexión" };
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto max-w-sm px-4 py-16 text-center">
      <p className="mb-6 text-sm font-semibold tracking-widest text-brand">DAYFLOW</p>
      <h1 className="h1 mb-3">Sin conexión</h1>
      <p className="muted">No hay conexión a internet. Tus datos están a salvo en el servidor; vuelve a intentarlo cuando recuperes la conexión.</p>
    </main>
  );
}
