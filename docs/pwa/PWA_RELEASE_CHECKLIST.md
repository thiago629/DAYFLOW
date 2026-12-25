# Lista para publicar la PWA

- [ ] Dominio propio con HTTPS y `APP_URL=https://…` en el servidor.
- [ ] Postgres gestionado (`DATABASE_URL`).
- [ ] `npm run build` + tests en verde (63).
- [ ] Claves VAPID **de producción** (no las de desarrollo) + `VAPID_SUBJECT` con un email real.
- [ ] `CRON_SECRET` y cron cada 5–10 min a `POST /api/cron/push`.
- [ ] `DAYFLOW_ADMIN_EMAILS` con tu email.
- [ ] Email (Resend) configurado para verificación y recuperación.
- [ ] Lighthouse en el dominio real (rendimiento, accesibilidad, PWA).
- [ ] Probar instalación en iPhone y Android reales (DEVICE_TESTING.md).
- [ ] Regenerar los QR en `/admin/qr-codes` (dejarán de decir STAGING), descargar SVG/PNG y escanearlos con dos móviles antes de imprimir.
- [ ] Enlaces de tiendas solo si algún día se publica allí (`NEXT_PUBLIC_APP_STORE_URL`, `NEXT_PUBLIC_GOOGLE_PLAY_URL`).
