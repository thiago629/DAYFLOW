"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { justTellAction, type AssistantState } from "@/server/ai-actions";

type H = { id: string; name: string }[];

function ScopeField({ households }: { households: H }) {
  if (!households.length) return <input type="hidden" name="scope" value="personal" />;
  return (
    <select name="scope" className="input" aria-label="Para quién" defaultValue={households[0]!.id}>
      <option value="personal">Solo para mí</option>
      {households.map((h) => <option key={h.id} value={h.id}>Hogar · {h.name}</option>)}
    </select>
  );
}

function Result({ state }: { state: AssistantState }) {
  if (state.error) return <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>;
  if (!state.reply) return null;
  return (
    <p aria-live="polite" className="rounded-xl bg-paper px-3 py-2 text-sm">
      {state.reply}
      {state.proposalId && <> <a className="link" href={`#p-${state.proposalId}`}>Ver propuesta</a></>}
    </p>
  );
}

/**
 * Dictado por voz con el reconocimiento del propio navegador (Chrome, Edge, Safari) cuando existe.
 * Es una mejora opcional: el texto siempre está disponible y es la vía completa.
 */
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
function useDictation(onText: (t: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const rec = useRef<Rec | null>(null);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);
  const toggle = () => {
    if (listening) { rec.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    const r = new C();
    r.lang = "es-ES"; r.interimResults = false; r.continuous = false;
    r.onresult = (e) => { const t = Array.from(e.results).map((x) => x[0]!.transcript).join(" "); if (t) onText(t); };
    r.onend = () => setListening(false);
    r.onerror = (e) => { setListening(false); setError(e.error === "not-allowed" ? "Permiso de micrófono denegado." : "No se ha podido escuchar. Escríbelo si lo prefieres."); };
    rec.current = r; setError(""); setListening(true); r.start(); // el permiso lo pide el navegador al pulsar
  };
  return { supported, listening, error, toggle };
}

export function JustTellForm({ households }: { households: H }) {
  const [state, action, pending] = useActionState<AssistantState, FormData>(justTellAction, {});
  const [text, setText] = useState("");
  const voice = useDictation((t) => setText((prev) => (prev ? `${prev} ${t}` : t).slice(0, 500)));
  return (
    <form action={action} className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <label className="label" htmlFor="jt-text">Dímelo como se lo dirías a alguien</label>
        {voice.supported && (
          <button type="button" onClick={voice.toggle} aria-pressed={voice.listening}
            className={`btn-ghost py-1 ${voice.listening ? "border-rose bg-rose-soft text-rose" : ""}`}>
            {voice.listening ? "● Escuchando… (pulsa para parar)" : "🎙️ Dictar"}
          </button>
        )}
      </div>
      {voice.error && <p className="text-sm text-danger">{voice.error}</p>}
      <textarea id="jt-text" name="text" className="input min-h-24" required minLength={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)}
        placeholder="p. ej. «Mañana a las 10 dentista, comprar leche y pan, y he gastado 23,40 en el súper»" />
      <div className="flex flex-wrap gap-2"><div className="flex-1"><ScopeField households={households} /></div>
        <button className="btn" disabled={pending}>{pending ? "Interpretando…" : "Proponer"}</button></div>
      <Result state={state} />
    </form>
  );
}

/** Reduce la foto en el móvil antes de subirla (máx. 1600 px, JPEG): menos datos y más rápido. */
async function compress(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch { return file; } // formatos que el navegador no sabe abrir (p. ej. HEIC en escritorio): se envía tal cual
}

type Phase = { k: "idle" } | { k: "compress" } | { k: "upload"; pct: number } | { k: "analyze" } | { k: "done"; state: AssistantState };

export function ScanForm({ households }: { households: H }) {
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const xhr = useRef<XMLHttpRequest | null>(null);
  const router = useRouter();
  const busy = phase.k === "compress" || phase.k === "upload" || phase.k === "analyze";

  const pick = (f: File | undefined) => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(f ?? null); setPreview(f ? URL.createObjectURL(f) : null); setPhase({ k: "idle" });
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData(e.currentTarget);
    fd.delete("camera"); fd.delete("gallery");
    setPhase({ k: "compress" });
    const blob = await compress(file);
    if (blob.size > 5 * 1024 * 1024) { setPhase({ k: "done", state: { error: "La foto supera 5 MB incluso reducida." } }); return; }
    fd.set("photo", blob, blob === file ? file.name : "foto.jpg");
    const req = new XMLHttpRequest();
    xhr.current = req;
    req.open("POST", "/api/scan");
    req.upload.onprogress = (ev) => ev.lengthComputable && setPhase({ k: "upload", pct: Math.round((ev.loaded / ev.total) * 100) });
    req.upload.onload = () => setPhase({ k: "analyze" });
    req.onload = () => {
      let body: { error?: string; reply?: string; proposalId?: string | null } = {};
      try { body = JSON.parse(req.responseText); } catch { body = { error: "Respuesta inesperada del servidor." }; }
      setPhase({ k: "done", state: body.error ? { error: body.error } : { reply: body.reply, proposalId: body.proposalId } });
      if (!body.error) router.refresh();
    };
    req.onerror = () => setPhase({ k: "done", state: { error: navigator.onLine ? "No se pudo enviar la foto. Inténtalo de nuevo." : "Sin conexión: el escaneo necesita internet." } });
    req.onabort = () => setPhase({ k: "idle" });
    req.send(fd);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select name="mode" className="input w-auto" aria-label="Qué vas a escanear">
          <option value="pantry">Nevera o despensa</option>
          <option value="receipt">Ticket de compra</option>
        </select>
        <div className="flex-1"><ScopeField households={households} /></div>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="btn-ghost cursor-pointer">
          📷 Hacer foto
          <input name="camera" type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} disabled={busy} />
        </label>
        <label className="btn-ghost cursor-pointer">
          🖼️ Elegir de la galería
          <input name="gallery" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} disabled={busy} />
        </label>
      </div>
      {preview && <img src={preview} alt="Foto elegida" className="max-h-56 rounded-xl border border-line object-contain" />}
      <div className="flex items-center gap-2">
        <button className="btn" disabled={!file || busy}>{busy ? "Procesando…" : "Analizar foto"}</button>
        {(phase.k === "upload" || phase.k === "analyze") && <button type="button" className="btn-ghost" onClick={() => xhr.current?.abort()}>Cancelar</button>}
      </div>
      {phase.k === "compress" && <p className="muted" aria-live="polite">Reduciendo la foto…</p>}
      {phase.k === "upload" && (
        <div aria-live="polite"><p className="muted mb-1">Enviando… {phase.pct}%</p>
          <div className="h-2 rounded-full bg-paper" role="progressbar" aria-valuenow={phase.pct} aria-valuemin={0} aria-valuemax={100}><div className="h-2 rounded-full bg-brand" style={{ width: `${phase.pct}%` }} /></div></div>
      )}
      {phase.k === "analyze" && <p className="muted" aria-live="polite">Analizando con IA… (puede tardar unos segundos)</p>}
      {phase.k === "done" && <Result state={phase.state} />}
      <p className="text-xs text-muted">La foto se reduce en tu móvil, se envía al proveedor de IA para analizarla y no se guarda en DAYFLOW.</p>
    </form>
  );
}
