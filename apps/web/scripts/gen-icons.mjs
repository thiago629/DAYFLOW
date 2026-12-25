// Genera los iconos PNG de la PWA a partir del logotipo vectorial de DAYFLOW.
// Uso: node scripts/gen-icons.mjs   (sharp viene con Next.js; no hace falta red)
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const mark = (stroke = 44, scale = 1) => {
  // El trazo "D" + punto solar, centrado en 512×512 y escalable (para la zona segura de los maskable).
  const t = (256 * (1 - scale)).toFixed(1);
  return `<g transform="translate(${t} ${t}) scale(${scale})">
    <path d="M150 140h110a116 116 0 0 1 0 232H150z" fill="none" stroke="#fff" stroke-width="${stroke}" stroke-linejoin="round"/>
    <circle cx="346" cy="256" r="26" fill="#ffd27a"/></g>`;
};
const grad = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3f9a77"/><stop offset="1" stop-color="#2f6f5e"/></linearGradient></defs>`;
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${grad}<rect width="512" height="512" rx="112" fill="url(#g)"/>${mark()}</svg>`;
// Maskable: fondo a sangre completa y el símbolo dentro del 60 % central (zona segura del 80 %).
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${grad}<rect width="512" height="512" fill="url(#g)"/>${mark(44, 0.72)}</svg>`;
// Apple: sin transparencia ni esquinas (iOS las redondea).
const apple = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${grad}<rect width="512" height="512" fill="url(#g)"/>${mark(44, 0.82)}</svg>`;

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icon.svg", rounded);
writeFileSync("public/icons/maskable.svg", maskable);
const out = [
  [rounded, "icon-192.png", 192], [rounded, "icon-512.png", 512],
  [maskable, "maskable-192.png", 192], [maskable, "maskable-512.png", 512],
  [apple, "apple-touch-icon.png", 180], [rounded, "favicon-32.png", 32], [rounded, "favicon-16.png", 16],
];
for (const [svg, name, size] of out) {
  await sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png().toFile(`public/icons/${name}`);
  console.log("ok", name);
}
