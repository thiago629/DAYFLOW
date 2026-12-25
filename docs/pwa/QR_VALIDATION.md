# Validación de QR

Automática (`tests/fase07.test.ts`):
1. Se genera el PNG y se **decodifica** con jsQR (lector independiente) → coincide exactamente con la URL esperada.
2. El PNG transparente (aplanado sobre blanco) y el **SVG rasterizado** también se decodifican.
3. La URL decodificada es del origen configurado, ruta `/download`, y conserva los UTM.
4. No se pueden crear campañas con destinos externos (`https://…`, `//…`) ni construir URLs a otro origen.
5. Usuarios no administradores no pueden crear campañas (FORBIDDEN) ni descargar QR (404).

Manual realizada: descarga de SVG/PNG/PNG transparente desde el panel (200, tipos y nombres correctos, marcados STAGING).

**Pendiente**: escanear el QR impreso con la cámara de un iPhone y de un Android reales, una vez configurado el dominio definitivo.
