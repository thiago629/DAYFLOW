# ADR-0004 — Vercel para la aplicación web

- **Estado:** Propuesto · **Fecha:** 2026-12-25

## Decisión
Next.js en Vercel con funciones en región UE, previews por PR y entornos staging/production separados.

## Alternativas
Netlify, Cloudflare Pages/Workers, contenedor en Fly.io.

## Consecuencias
+ Integración nativa con Next.js. − No apto para trabajos largos (ver ADR-0005); coste por miembro del equipo; verificar región de funciones y precios.
