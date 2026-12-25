# Pruebas en dispositivos

## Realizadas (2026-12-25)

| Entorno | Qué | Resultado |
|---|---|---|
| Windows 11 · navegador integrado (Chromium) · escritorio y emulación móvil 375×812 | `/download`, Hoy, tarjeta de instalación, panel QR, folleto A5, actualización del SW, caché | OK |
| Windows 11 · Chrome headless · Lighthouse 12 (móvil) en `/download` | Rendimiento 86 · Accesibilidad 100 · Buenas prácticas 100 · SEO 100 · FCP 0,8 s · LCP 2,6 s · CLS 0 · TBT 460 ms | Medido en local (build de producción) |
| Windows 11 · Chrome headless · Lighthouse 11 PWA | Instalable, maskable, splash, theme color, viewport | 100 |
| Node (Vitest) | QR PNG/PNG transparente/SVG decodificados con jsQR | OK |

## Pendientes (requieren dispositivo real y despliegue HTTPS)

| Dispositivo | Pruebas |
|---|---|
| iPhone (Safari, iOS 16.4+) | Añadir a inicio, abrir en modo app, login, cámara, galería, dictado, push, sin conexión, actualización |
| Android (Chrome, Samsung Internet) | Botón instalar, modo app, cámara, dictado, push, sin conexión, actualización |
| Escritorio (Chrome, Edge, Safari macOS 14+) | Instalar, abrir, push |
| Escaneo físico del QR | Cámara de iPhone y Android sobre el folleto impreso |

Registrar aquí modelo, sistema y navegador de cada prueba real.
