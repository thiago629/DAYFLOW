# Actualizaciones

- Cada build tiene su `BUILD_ID`; el SW lo incluye, así que cada despliegue publica un SW distinto.
- El SW nuevo espera. La app muestra «Hay una versión nueva de DAYFLOW · Luego / Actualizar». **No se fuerza la recarga**: el usuario termina lo que esté haciendo.
- Al actualizar se borran las cachés de versiones anteriores, así no queda código viejo mezclado con un servidor nuevo.
- Compatibilidad frontend/backend: las páginas no se cachean (siempre vienen del servidor actual) y los recursos `/_next/static` llevan hash; un cliente con la pestaña abierta mucho tiempo usa sus propios recursos hasta que actualiza.

Verificado en navegador: aviso mostrado tras un build nuevo y actualización aplicada al pulsar.
