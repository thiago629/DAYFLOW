# Campañas QR

Campañas predefinidas (botón «Crear campañas básicas»): `dayflow_flyer` (flyer/print), `dayflow_poster` (poster/print), `dayflow_instagram` (instagram/social), `dayflow_tiktok` (tiktok/social), `dayflow_partners` (partners/referral); todas con `utm_campaign=dayflow_launch` y destino `/download`.

Se pueden crear más desde `/admin/qr-codes` (identificador y UTM: minúsculas, números, `_` y `-`).

Medición (tabla `campaign_stats`, por día):
- **Visitas**: cada carga de `/download` con UTM válidos (sin UTM → «direct»).
- **Cuentas creadas**: registros que llegaron desde `/download` con esos UTM.
- No se guarda IP, dispositivo ni nada que identifique a una persona. Los UTM con valores raros se ignoran.
- Las instalaciones de la PWA no se pueden medir de forma fiable sin rastreo; no se intenta.

Recomendación: un QR permanente por soporte. Si cambia la página de destino, se cambia en el servidor y el QR impreso sigue valiendo (mientras el dominio sea el mismo).
