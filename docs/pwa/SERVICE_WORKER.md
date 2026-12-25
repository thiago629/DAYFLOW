# Service worker

Servido por una ruta de Next (`src/app/sw.js/route.ts`) con el **BUILD_ID incrustado**: cada despliegue cambia el fichero, el navegador lo detecta y la app ofrece actualizar. Cabeceras: `Cache-Control: no-cache`, `Service-Worker-Allowed: /`.

Ciclo de vida:
1. `install`: precarga solo `/offline` e iconos. **No** llama a `skipWaiting()`.
2. La app ve un SW en espera → muestra «Hay una versión nueva · Actualizar / Luego».
3. Al pulsar «Actualizar» → mensaje `SKIP_WAITING` → `activate` borra cachés `dayflow-*` antiguas → `controllerchange` → recarga.
4. `reg.update()` se ejecuta al volver a la pestaña.

Mensajes: `SKIP_WAITING`, `CLEAR_RUNTIME` (vacía la caché estática; se envía al cerrar sesión).

Eventos `push` y `notificationclick`: ver PUSH_NOTIFICATIONS.md. Solo se aceptan enlaces internos que empiezan por `/`.

Verificado en navegador: la versión antigua (`dayflow-v1`) se sustituyó tras pulsar «Actualizar», con cachés `dayflow-shell-<build>` y `dayflow-static-<build>`.
