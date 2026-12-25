# Instalación en iPhone y iPad

iOS no permite lanzar la instalación por código. DAYFLOW muestra la guía (`IOSGuide`):

1. Abrir la web en Safari (en iOS 16.4+ también desde otros navegadores que lo permitan).
2. Pulsar **Compartir**.
3. Elegir **Añadir a pantalla de inicio**.
4. Confirmar el nombre **DAYFLOW** y pulsar **Añadir**.
5. Abrir desde el icono: se ejecuta en modo app (`apple-mobile-web-app-capable`, icono `apple-touch-icon.png` 180×180).

Detalles técnicos: `viewport-fit=cover` y márgenes `env(safe-area-inset-*)` en la barra inferior y la cabecera; estado de la barra de estado `default`.

Web Push en iOS: solo para la app **añadida a la pantalla de inicio**, iOS/iPadOS 16.4 o posterior, y tras pulsar un botón.

**Estado: no probado en un iPhone real** (no había dispositivo disponible). Pendiente de la matriz de DEVICE_TESTING.md.
