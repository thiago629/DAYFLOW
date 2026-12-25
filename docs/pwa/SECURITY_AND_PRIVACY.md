# Seguridad y privacidad de la PWA

| Control | Estado |
|---|---|
| HTTPS | Obligatorio en producción (requisito de SW y push). HSTS enviado |
| Cookies | `df_session` HttpOnly, SameSite=Lax, Secure en producción |
| Autorización | Igual que la web: RLS en Postgres; endpoints nuevos comprueban sesión y mismo origen |
| Ámbito del SW | `/`; no intercepta otros orígenes ni peticiones que no sean GET |
| Caché | Solo recursos estáticos públicos; nunca datos personales (ver CACHE_AND_OFFLINE_STRATEGY.md) |
| CSP | `default-src 'self'`, sin scripts de terceros, `frame-ancestors 'none'`, `object-src 'none'`. `'unsafe-inline'` en scripts por Next.js sin nonces |
| Permisos | Cámara/micrófono solo `self`, pedidos tras un clic; geolocalización desactivada |
| Fotos | Se reducen en el móvil, se analizan en memoria y no se guardan |
| Panel QR | `/admin/qr-codes` y `/api/qr/*`: solo emails de `DAYFLOW_ADMIN_EMAILS`; a los demás, 404 |
| Redirecciones | Los QR solo apuntan a rutas aprobadas del origen configurado; no hay redirector |
| Campañas | Recuento diario agregado, sin IP, user-agent ni identificadores |
| Cron | `CRON_SECRET` con comparación en tiempo constante |
| Cierre de sesión | Borra la suscripción push del dispositivo, vacía la caché estática y la preferencia de instalación |
| Varias cuentas en un dispositivo | Al suscribirse una cuenta, el endpoint deja de pertenecer a la anterior; nada personal queda en caché |

Probado: tests de RLS y de acceso (admin/no admin, estadísticas inaccesibles para usuarios) y comprobaciones con `curl` sin sesión (QR 404, admin → login, cron 401, scan 401).
