# Instalación en Android

- Chrome, Edge y Samsung Internet emiten `beforeinstallprompt` cuando la app es instalable: DAYFLOW lo captura y muestra **Instalar DAYFLOW**; el diálogo nativo se abre tras el clic.
- Si el navegador no lo emite (Firefox, o el usuario ya lo descartó): instrucciones «menú ⋮ → Instalar aplicación / Añadir a pantalla de inicio».
- Tras instalar, `appinstalled` cambia el estado a «instalada».
- Icono adaptable: `maskable-192/512.png`.

Requisitos que ya cumple (Lighthouse 11 en Chrome): manifest válido con iconos 192/512, service worker con `fetch`, HTTPS (o localhost).

**Estado: no probado en un móvil Android real.** En producción hace falta HTTPS.
