/**
 * Ilustraciones e iconos propios de DAYFLOW (SVG en línea: sin descargas, ligeros y nítidos en cualquier pantalla).
 * Todo es decorativo (aria-hidden): la información siempre está también en texto.
 */

export type Tone = "brand" | "sky" | "peach" | "rose" | "violet" | "sun";

export const TONES: Record<Tone, { bg: string; fg: string }> = {
  brand: { bg: "bg-brand-soft", fg: "text-brand" },
  sky: { bg: "bg-sky-soft", fg: "text-sky" },
  peach: { bg: "bg-peach-soft", fg: "text-peach" },
  rose: { bg: "bg-rose-soft", fg: "text-rose" },
  violet: { bg: "bg-violet-soft", fg: "text-violet" },
  sun: { bg: "bg-sun-soft", fg: "text-sun" },
};

const ICONS = {
  check: "M5 12.5 9.5 17 19 7.5",
  tasks: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  calendar: "M8 3v3m8-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3 8h2m4 0h2m-8 4h2",
  meal: "M7 3v8m-2-8v5a2 2 0 0 0 4 0V3M7 11v10m10-18c-2 1.5-3 4-3 7h3v11",
  fridge: "M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm-1 7h12M9 6v2m0 5v3",
  wallet: "M4 7a2 2 0 0 1 2-2h12v4M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2Zm12 6h.01",
  sparkle: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Zm6 11 .8 2.2 2.2.8-2.2.8L18 20l-.8-2.2L15 17l2.2-.8L18 14Z",
  camera: "M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Zm8 8a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  dumbbell: "M6 7v10M3 9v6m15-8v10m3-8v6M6 12h12",
  sync: "M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5m5 3a8 8 0 0 1-13.7 5.6L4 15m0 5v-5h5",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4a2 2 0 0 0 4 0",
  home: "M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.5Z",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 20a8 8 0 0 1 16 0",
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name, className = "size-5", strokeWidth = 1.8 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Insignia redonda de color con icono (cabeceras de tarjeta). */
export function Badge({ icon, tone = "brand", size = "md" }: { icon: IconName; tone?: Tone; size?: "md" | "lg" }) {
  const t = TONES[tone];
  return (
    <span aria-hidden className={`inline-grid shrink-0 place-items-center rounded-xl ${t.bg} ${t.fg} ${size === "lg" ? "size-14 rounded-2xl" : "size-9"}`}>
      <Icon name={icon} className={size === "lg" ? "size-7" : "size-[18px]"} />
    </span>
  );
}

/** Escena principal: el día fluye por un camino hasta casa. Pensada para ir sobre el degradado de marca. */
export function HeroScene({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 320 180" className={className} fill="none">
      <circle cx="248" cy="52" r="26" fill="#ffd27a" />
      <circle cx="248" cy="52" r="38" fill="#ffd27a" opacity=".18" />
      <g fill="#fff" opacity=".9">
        <rect x="150" y="34" width="56" height="14" rx="7" />
        <rect x="166" y="26" width="28" height="14" rx="7" />
        <rect x="270" y="88" width="40" height="10" rx="5" opacity=".7" />
      </g>
      <path d="M0 132c40-26 86-34 130-22s84 6 120-16 56-20 70-14v100H0z" fill="#9fd6bd" opacity=".55" />
      <path d="M0 150c52-22 104-24 156-10s100 10 164-18v58H0z" fill="#6fbf9c" />
      <path d="M96 180c10-18 40-26 70-30s52-14 62-30" stroke="#fff6e3" strokeWidth="10" strokeLinecap="round" />
      <path d="M96 180c10-18 40-26 70-30s52-14 62-30" stroke="#f3dfb8" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" />
      {/* casa */}
      <rect x="214" y="92" width="44" height="34" rx="3" fill="#fffaf2" />
      <path d="M208 95 236 72l28 23z" fill="#ec8a62" />
      <rect x="230" y="106" width="12" height="20" rx="2" fill="#2f6f5e" />
      <rect x="219" y="100" width="8" height="8" rx="1.5" fill="#ffd27a" />
      <rect x="246" y="100" width="8" height="8" rx="1.5" fill="#ffd27a" />
      {/* árboles */}
      <rect x="61" y="116" width="4" height="18" rx="2" fill="#7a5a43" />
      <circle cx="63" cy="110" r="14" fill="#3f9a77" />
      <rect x="283" y="112" width="3" height="16" rx="1.5" fill="#7a5a43" />
      <circle cx="284.5" cy="107" r="10" fill="#3f9a77" />
      {/* globos de tareas */}
      <g>
        <rect x="24" y="40" width="74" height="26" rx="13" fill="#fff" />
        <circle cx="38" cy="53" r="7" fill="#2f6f5e" />
        <path d="m34.8 53.2 2.2 2.2 4-4.2" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="50" y="49" width="38" height="4" rx="2" fill="#cfe5da" />
        <rect x="50" y="56" width="24" height="3" rx="1.5" fill="#e6efe9" />
      </g>
      <g>
        <rect x="104" y="76" width="64" height="24" rx="12" fill="#fff" opacity=".95" />
        <circle cx="117" cy="88" r="6.5" fill="#ec8a62" />
        <rect x="128" y="84" width="32" height="4" rx="2" fill="#f6d8c9" />
        <rect x="128" y="91" width="20" height="3" rx="1.5" fill="#fbe9e0" />
      </g>
    </svg>
  );
}

/** Ilustración para las pantallas de entrada (login / registro). */
export function WelcomeArt({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 360 260" className={className} fill="none">
      <circle cx="180" cy="130" r="118" fill="#e3efe9" />
      <circle cx="268" cy="58" r="22" fill="#ffd27a" />
      {/* tarjeta calendario */}
      <g transform="rotate(-6 120 110)">
        <rect x="58" y="62" width="120" height="104" rx="16" fill="#fff" />
        <rect x="58" y="62" width="120" height="26" rx="16" fill="#5b9bd5" />
        <rect x="58" y="76" width="120" height="12" fill="#5b9bd5" />
        <g fill="#dbe8f5">
          <rect x="72" y="100" width="18" height="14" rx="4" /><rect x="96" y="100" width="18" height="14" rx="4" />
          <rect x="120" y="100" width="18" height="14" rx="4" /><rect x="144" y="100" width="18" height="14" rx="4" />
          <rect x="72" y="120" width="18" height="14" rx="4" /><rect x="120" y="120" width="18" height="14" rx="4" />
          <rect x="144" y="120" width="18" height="14" rx="4" /><rect x="72" y="140" width="18" height="14" rx="4" />
        </g>
        <rect x="96" y="120" width="18" height="14" rx="4" fill="#5b9bd5" />
      </g>
      {/* tarjeta lista */}
      <g transform="rotate(5 240 150)">
        <rect x="186" y="96" width="116" height="110" rx="16" fill="#fff" />
        <g strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="206" cy="122" r="8" fill="#2f6f5e" /><path d="m202.5 122 2.5 2.5 4.5-4.5" stroke="#fff" />
          <circle cx="206" cy="150" r="8" fill="#2f6f5e" /><path d="m202.5 150 2.5 2.5 4.5-4.5" stroke="#fff" />
          <circle cx="206" cy="178" r="7" stroke="#cfd8d3" />
        </g>
        <rect x="222" y="118" width="62" height="7" rx="3.5" fill="#cfe5da" />
        <rect x="222" y="146" width="46" height="7" rx="3.5" fill="#cfe5da" />
        <rect x="222" y="174" width="56" height="7" rx="3.5" fill="#eef2ef" />
      </g>
      {/* plato */}
      <circle cx="104" cy="196" r="30" fill="#fff" />
      <circle cx="104" cy="196" r="20" fill="#fde3d6" />
      <circle cx="98" cy="192" r="6" fill="#ec8a62" /><circle cx="110" cy="200" r="5" fill="#6fbf9c" /><circle cx="108" cy="189" r="3.5" fill="#ffd27a" />
      {/* destellos */}
      <path d="M300 120l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#9b87d9" />
      <path d="M52 52l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ec8a62" />
    </svg>
  );
}

/** Mini ilustración para estados vacíos: icono dentro de una burbuja de color con destellos. */
export function EmptyArt({ icon, tone = "brand" }: { icon: IconName; tone?: Tone }) {
  const t = TONES[tone];
  return (
    <span aria-hidden className="relative mx-auto mb-2 block size-14">
      <span className={`absolute inset-0 rounded-[18px] ${t.bg} rotate-6`} />
      <span className={`absolute inset-0 grid place-items-center rounded-[18px] ${t.bg} ${t.fg}`}>
        <Icon name={icon} className="size-7" strokeWidth={1.6} />
      </span>
      <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-sun" />
    </span>
  );
}

/** Logotipo: marca + nombre. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg aria-hidden viewBox="0 0 512 512" className="size-7">
        <defs><linearGradient id="lg-logo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3f9a77" /><stop offset="1" stopColor="#2f6f5e" /></linearGradient></defs>
        <rect width="512" height="512" rx="128" fill="url(#lg-logo)" />
        <path d="M150 140h110a116 116 0 0 1 0 232H150z" fill="none" stroke="#fff" strokeWidth="44" strokeLinejoin="round" />
        <circle cx="346" cy="256" r="26" fill="#ffd27a" />
      </svg>
      <span className="text-[15px] font-bold tracking-[0.18em] text-ink">DAYFLOW</span>
    </span>
  );
}
