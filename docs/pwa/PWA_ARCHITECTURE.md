# Arquitectura PWA de DAYFLOW

Fecha: 2026-12-25 · Rama: `feat/pwa-qr`

DAYFLOW es **una sola aplicación** (Next.js en `apps/web`) que funciona en el navegador y, además, se puede instalar como PWA. No hay una segunda app, ni base de datos aparte, ni otra autenticación: la PWA usa el mismo servidor, la misma sesión (cookie `df_session`, HttpOnly, SameSite=Lax) y la misma base de datos con RLS.

| Pieza | Fichero | Qué hace |
|---|---|---|
| Manifest | `src/app/manifest.ts` → `/manifest.webmanifest` | Nombre, iconos, `display: standalone`, `id`, `scope`, atajos |
| Iconos | `public/icons/*`, `scripts/gen-icons.mjs` | Generados desde el logotipo vectorial con sharp |
| Service worker | `src/app/sw.js/route.ts` → `/sw.js` | Caché de recursos estáticos versionada, página sin conexión, push |
| Registro y actualizaciones | `src/components/RegisterSW.tsx` | Registra el SW; avisa «Hay una versión nueva» y solo recarga si el usuario pulsa |
| Indicador sin conexión | `src/components/OfflineBanner.tsx` | Aviso fijo arriba cuando `navigator.onLine` es falso |
| Instalación | `src/components/InstallDayflow.tsx` | Botón real (beforeinstallprompt), guía de iPhone, guía de menús |
| Página pública | `src/app/download/page.tsx` → `/download` | Landing + instalación por plataforma + campañas |
| QR | `src/core/distribution.ts`, `/admin/qr-codes`, `/api/qr/[slug]` | Generación, descarga y material imprimible |
| Push | `src/core/push.ts`, `/api/push/subscribe`, `/api/cron/push` | Web Push con VAPID |
| Cámara | `src/app/api/scan/route.ts`, `AssistantForms.tsx` | Foto o galería, compresión, progreso y cancelar |

Principio: **mejora progresiva y detección de capacidades**. Si una API no existe, se muestra una alternativa clara (instrucciones, texto en vez de voz, avisos con la app abierta en vez de push).
