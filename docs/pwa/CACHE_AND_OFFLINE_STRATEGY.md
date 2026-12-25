# Caché y modo sin conexión

| Tipo de petición | Estrategia | Se guarda |
|---|---|---|
| `/_next/static/*` (con hash, inmutable) | Primero caché | Sí, por versión |
| `/icons/*`, `/icon.svg` | Primero caché | Sí |
| Navegación (páginas) | **Solo red**; sin red → `/offline` | **No** |
| API, acciones, `/api/*`, datos | Solo red | **No** |
| Otros orígenes | No se intercepta | No |

**Nunca** se guardan en Cache Storage páginas renderizadas, respuestas autenticadas, alergias, tickets, fotos, datos del hogar ni finanzas. Por eso, en un dispositivo compartido, otra persona no puede ver datos de una sesión anterior abriendo la app sin conexión.

Sin conexión:
- Banner fijo: «Sin conexión… guardar cambios, el asistente y el escaneo necesitan internet».
- Si se navega, se muestra `/offline` (genérica).
- La pantalla ya abierta sigue visible; los formularios no se envían (el navegador conserva lo escrito mientras no se recargue).
- **No hay escritura sin conexión ni cola de sincronización**: se decidió empezar por un shell seguro. Añadirla exigiría cola con autorización, deduplicación y resolución de conflictos.
- IA, reconocimiento de imágenes y tickets **no** funcionan sin conexión, y la app lo dice.
