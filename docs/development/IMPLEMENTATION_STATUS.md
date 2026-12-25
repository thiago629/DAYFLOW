# Estado de implementación — Fases 04, 05 y 06

Fecha: 2026-12-25 · App: `apps/web` · Fases 04–05 en `main`; Fase 06 en `feat/fase-06-completar`

Este documento separa **lo que está construido y probado** de lo que **no existe todavía**. Nada de lo marcado como pendiente debe presentarse como funcionalidad.

## Cómo ejecutarla

```bash
cd apps/web
npm install
npm run dev        # http://localhost:3000  (datos en apps/web/.data/pg)
npm test           # 63 tests: dominio, seguridad, LIFE SYNC, entreno, email, IA (con doble de pruebas), tiempo real
npm run typecheck
npm run build && npm start
```

`npm run db:reset` borra la base de datos local.

Probar contra Postgres real (p. ej. un contenedor local desechable):

```bash
docker run -d --name dayflow-pg -e POSTGRES_PASSWORD=solo-local -p 127.0.0.1:55432:5432 postgres:17
docker exec dayflow-pg psql -U postgres -c "create role dayflow_app login password 'solo-local' createdb createrole bypassrls;"
TEST_DATABASE_URL=postgres://dayflow_app:solo-local@127.0.0.1:55432/postgres npm test   # cada fichero crea su BD
DATABASE_URL=postgres://dayflow_app:solo-local@127.0.0.1:55432/dayflow npm start       # (crear antes la BD dayflow)
```

## Construido y verificado

| Área | Qué hace | Cómo se verificó |
|---|---|---|
| Base de datos | 28 tablas de aplicación, RLS forzada en todas, funciones privilegiadas para hogares | Tests + SQL directo como usuario |
| Auth | Registro, login, logout (uno/todos los dispositivos), sesiones de 30 días, límite de 10 intentos/15 min, borrado de cuenta | Tests + navegador |
| Hogares | Crear hogar, invitar con enlace de un solo uso (7 días, hash en BD), roles owner/admin/member, expulsar/salir, perfiles de menores sin cuenta | Tests de permisos y aislamiento |
| Tareas | Personales o de hogar, prioridad, fecha, asignación a miembros (validada) | Tests + navegador |
| Calendario | Eventos con conversión correcta de zona horaria (incluye cambio de hora), vista semanal | Tests + navegador |
| Listas | 12 tipos, alta rápida en lenguaje natural sin IA («leche, 2 kg de arroz y pan»), autocategorización, compartidas, pasar comprados al inventario | Tests + navegador |
| Inventario | Ubicaciones por defecto, cantidad confirmada/desconocida, caducidad, «queda poco», «se acabó», historial de movimientos | Tests + navegador |
| Presupuesto | Presupuestos semanales/mensuales, gastos en céntimos exactos, real vs. previsto (planes) separados | Tests + navegador |
| Comidas | 16 recetas revisadas, 54 ingredientes, 14 alérgenos UE. Planificador determinista; **filtro duro de alérgenos** (contiene + trazas) revalidado en servidor al cambiar receta; aviso «verificar etiquetas» en ingredientes procesados | Tests (5 semillas) + navegador |
| Salud/RGPD | Consentimiento explícito para alergias (exigido también por trigger en BD), retirada que borra los datos, compartir dieta con el hogar desactivado por defecto, exportación JSON | Tests + navegador |
| LIFE SYNC | Plan confirmado → lista de compra (solo toca items `origin=meal_plan`), descuenta inventario confirmado, se recalcula al cambiar el inventario; conflictos de calendario → propuesta aceptable; «se acabó» → propuesta de añadir a la lista. Idempotente, sin bucles (profundidad ≤ 3) | Tests + navegador |
| Entrenamiento (Fase 05) | 25 ejercicios curados + propios, rutinas (series/reps/peso/descanso), programar sesión (crea evento personal en el calendario), registrar series, completar con esfuerzo, saltar (libera el hueco), historial, mejores marcas y resumen semanal. **Estrictamente personal** (RLS: ni el hogar lo ve) | Tests (incluido aislamiento RLS) + navegador |
| Deshacer LIFE SYNC (Fase 05) | Las propuestas aceptadas guardan cómo revertirse; botón «Deshacer» en Hoy durante 24 h. No pisa cambios manuales posteriores (CONFLICT). Deshacer no vuelve a generar la misma propuesta | Tests + navegador |
| Transferir hogar (Fase 05) | El owner cede la propiedad a otro miembro activo (confirmación escribiendo TRANSFERIR) y pasa a admin; después puede salir o borrar su cuenta | Tests |
| Verificar email (Fase 06) | Enlace de un solo uso (48 h, hash en BD) al registrarse; aviso en la app con «reenviar»; pedir otro invalida el anterior | Tests + navegador (buzón local) |
| Recuperar contraseña (Fase 06) | Enlace de 60 min de un solo uso; misma respuesta exista o no el email; máx. 3/hora; cierra todas las sesiones | Tests + navegador (buzón local) |
| Email | Resend si hay `RESEND_API_KEY` + `MAIL_FROM`; si no, en local se guarda en `/dev/mail`; en producción falla con `EMAIL_UNAVAILABLE` | Tests + navegador. **El envío real por Resend no se ha probado** (no hay cuenta) |
| Tiempo real (Fase 06) | Triggers marcan cada cambio por usuario/hogar (`change_marks`, con RLS); la app consulta `/api/changes` cada 15 s y al volver a la pestaña, y refresca si otro miembro cambió algo (no mientras escribes) | Tests (visibilidad por hogar) + navegador |
| Avisos (Fase 06) | Tareas que vencen hoy, eventos en 2 h, caducidades, entreno de hoy y propuestas nuevas; sin duplicados; campana con contador; notificación del navegador si das permiso | Tests + navegador |
| PWA (Fase 07) | Manifest completo con iconos PNG y maskable, SW versionado con aviso «Actualizar», indicador sin conexión, botón de instalar / guía de iPhone, página pública `/download`. **No se cachean datos personales**. Detalle en `docs/pwa/` | Tests + navegador + Lighthouse (PWA 100; móvil: 86/100/100/100). **Sin probar en iPhone/Android reales** |
| QR y campañas (Fase 07) | `/admin/qr-codes` (solo admins): QR SVG/PNG/transparente, folleto A5, póster A4, story y post; estadísticas agregadas sin datos personales; sin dominio → marcado STAGING | Tests que **decodifican** los QR + navegador |
| Push (Fase 07) | Web Push VAPID, suscripción por dispositivo, cron `/api/cron/push`, baja al cerrar sesión | Tests con emisor simulado. **No se ha recibido un push real** (requiere HTTPS y cron) |
| Cámara y voz (Fase 07) | Hacer foto o elegir de galería, reducción en el móvil, progreso de subida y cancelar; dictado con el reconocimiento de voz del navegador cuando existe (el texto siempre funciona) | Build + navegador (sin IA no se puede completar el escaneo) |
| Postgres real (Fase 06) | `DATABASE_URL` usa postgres.js; migraciones con bloqueo consultivo; RLS idéntica | **Los 52 tests pasan contra Postgres 17** (contenedor local, usuario no superusuario con BYPASSRLS) |
| JUST TELL DAYFLOW (Fase 06) | Texto libre → la IA devuelve tareas, eventos, compra, gastos y entrenos (salida estructurada validada con Zod) → **propuesta**: marcas qué aplicar, se ejecuta con las validaciones del dominio y RLS, y se puede deshacer 24 h. El ámbito (personal/hogar) lo decide el usuario, no la IA. 30/hora | Tests con un doble de IA **solo en tests**. **Sin clave real: no se ha llamado a la API** |
| Escaneo de despensa y tickets (Fase 06) | Foto (JPEG/PNG/WebP ≤ 5 MB, se comprueba la firma del fichero) → alimentos con confianza (los de confianza baja vienen desmarcados) o ticket → gasto + alimentos. La foto no se guarda. 20/hora | Tests con doble de IA. **Sin clave real: no se ha llamado a la API** |
| Asistente IA | Resumen del día vía Anthropic (`claude-haiku-5-5`) con datos minimizados y límite 20/hora. Gateway con el SDK oficial, salidas estructuradas y gestión de `refusal` | **Solo el camino «no configurado» está probado en la app.** El camino con clave real no se ha ejecutado (no hay clave) |

## No construido (pendiente)

- **Planes de pago / entitlements**: no se construyen sin tu autorización expresa.
- **Push con la app cerrada**: código hecho; falta desplegar con HTTPS, claves VAPID de producción y un cron.
- **Voz con proveedor propio** (grabar audio y transcribir en servidor): no hecho; requeriría un servicio de transcripción (de pago). Ahora se usa el dictado del navegador cuando existe.
- **Escritura sin conexión** con cola de sincronización: no hecha (decisión: shell seguro primero).
- **Offline con datos**: la PWA muestra una página sin conexión; no guarda datos personales en el dispositivo (decisión de privacidad).
- i18n más allá de es-ES.
- Deshacer la sincronización automática plan → lista de compra (se recalcula sola; no tiene botón de deshacer).
- Despliegue público: no se ha publicado nada.

## Qué necesitas tú para activar lo que falta (sin coste por mi parte)

| Para | Necesitas | Dónde se configura |
|---|---|---|
| IA (asistente, JUST TELL, escaneo) | Una clave de Anthropic (tiene coste por uso) | `ANTHROPIC_API_KEY` |
| Emails reales | Cuenta en Resend y un dominio verificado | `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL` |
| Producción | Un Postgres gestionado (Supabase, Neon…) y un hosting con HTTPS | `DATABASE_URL` |

## Riesgos conocidos

1. **PGlite no es para producción**: un solo proceso escribe la BD. Para usuarios reales usa `DATABASE_URL` (probado contra Postgres 17 local; **no** contra un proveedor gestionado concreto). Si el proveedor no permite BYPASSRLS al usuario de la app, habrá que mover la auth interna a funciones SECURITY DEFINER.
2. **Recetas y alérgenos**: datos curados a mano, revisados pero no por un profesional de nutrición. Los ingredientes procesados se marcan como «datos parciales». El aviso legal se muestra siempre.
3. **Precios**: estimaciones orientativas fijas por ingrediente, no precios de mercado.
4. El límite del resumen del día vive en memoria del proceso; los de JUST TELL y escaneo se cuentan en `audit_logs` (persisten).
5. **Calidad de la IA sin medir**: el texto y las fotos reales no se han probado (no hay clave). Antes de abrirlo a usuarios, probar con una batería de frases y fotos reales y revisar errores. Por diseño nada se guarda sin que el usuario lo acepte.
6. El tiempo real es por sondeo (15 s), no WebSocket: sencillo y robusto, pero con hasta 15 s de retraso.

## Siguientes pasos recomendados

1. Revisar la Fase 06 y probar en local (`npm run dev`; los emails aparecen en http://localhost:3000/dev/mail).
2. Cuando quieras IA: poner `ANTHROPIC_API_KEY` y probar JUST TELL y el escaneo con datos reales antes de enseñarlo.
3. Elegir Postgres gestionado + hosting con HTTPS (decisión y coste tuyos) y después activar push (VAPID).
4. Decidir si habrá planes de pago (Fase de monetización) — requiere tu autorización.
