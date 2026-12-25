# Web App Manifest

Generado por `src/app/manifest.ts` y servido en `/manifest.webmanifest` (Next añade el `<link rel="manifest">` automáticamente).

| Campo | Valor | Motivo |
|---|---|---|
| `id` | `/today` | Identidad estable de la app instalada |
| `name` / `short_name` | DAYFLOW | |
| `start_url` | `/today?source=pwa` | Abre en «Hoy»; si no hay sesión, el servidor redirige a `/login` |
| `scope` | `/` | Toda la app dentro de la ventana instalada |
| `display` | `standalone` (+ `display_override` minimal-ui) | Sin barra del navegador |
| `orientation` | `any` | Móvil vertical, tablet y escritorio |
| `theme_color` / `background_color` | `#2f6f5e` / `#f7f7f4` | Colores de marca |
| `lang` | `es-ES` | |
| `categories` | productivity, lifestyle, food, health, finance | |
| `shortcuts` | Hoy, Listas, Asistente | Menú del icono en Android/escritorio |

Iconos (`public/icons/`, regenerables con `node scripts/gen-icons.mjs`): `icon-192.png`, `icon-512.png` (any), `maskable-192.png`, `maskable-512.png` (símbolo dentro de la zona segura del 80 %), `apple-touch-icon.png` (180, opaco), `favicon-16/32.png`, `icon.svg`.

Verificado: test automático (campos e iconos con su tamaño real, `tests/fase07.test.ts`) y Lighthouse 11 «installable-manifest» y «maskable-icon» = OK en Chrome.
