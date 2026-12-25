# Avisos push

Implementación estándar Web Push (VAPID) con la librería `web-push`, sin servicios de pago.

Flujo:
1. En **Avisos**, el usuario pulsa «Activar notificaciones» (nunca se pide sin un clic).
2. Si el servidor tiene claves VAPID y el navegador soporta `PushManager`, se crea la suscripción y se envía a `POST /api/push/subscribe` (sesión + mismo origen). Se guarda en `public.push_subscriptions` (RLS: cada usuario solo ve las suyas).
3. Un cron del hosting llama cada 5–10 min a `POST /api/cron/push` con `Authorization: Bearer $CRON_SECRET`. Genera recordatorios (tareas que vencen hoy, eventos en 2 h, caducidades, entreno de hoy, propuestas) y envía los avisos nuevos de la última hora, **una sola vez** (`notifications.pushed_at`). Suscripciones caducadas (404/410) se borran.
4. El SW muestra la notificación; al pulsarla abre el enlace interno.
5. «Desactivar en este dispositivo» o **cerrar sesión** dan de baja la suscripción de ese navegador.

Configuración (servidor):
```
npx web-push generate-vapid-keys      # genera el par de claves en local, gratis
VAPID_PUBLIC_KEY=...  VAPID_PRIVATE_KEY=...  VAPID_SUBJECT=mailto:tu-email
CRON_SECRET=<aleatorio largo>
```
La clave privada nunca llega al cliente. El envío pasa por el servicio push del navegador (Google, Apple o Mozilla), que recibe el mensaje cifrado.

Compatibilidad: Chrome/Edge/Firefox en Android y escritorio; Safari en macOS 13+; iPhone/iPad solo con la app instalada e iOS 16.4+.

Verificado: tests (aislamiento por usuario, envío único, borrado de caducadas, nunca a otra cuenta) con un emisor simulado **solo en tests**. **No se ha recibido un push real** en un dispositivo: requiere la app desplegada con HTTPS y un cron.
