# Estado de implementación — Fases 04 y 05

Fecha: 2026-12-25 · App: `apps/web` · Fase 04 en `main`; Fase 05 en `feat/fase-05-entreno-y-mejoras`

Este documento separa **lo que está construido y probado** de lo que **no existe todavía**. Nada de lo marcado como pendiente debe presentarse como funcionalidad.

## Cómo ejecutarla

```bash
cd apps/web
npm install
npm run dev        # http://localhost:3000  (datos en apps/web/.data/pg)
npm test           # 37 tests: dominio, seguridad, LIFE SYNC y entreno
npm run typecheck
npm run build && npm start
```

`npm run db:reset` borra la base de datos local.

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
| Asistente IA | Resumen del día vía Anthropic (`claude-haiku-5-5`) con datos minimizados y límite 20/hora | **Solo el camino «no configurado» está probado.** El camino con clave real no se ha ejecutado (no hay clave) |

## No construido (pendiente)

- Verificación de email y recuperación de contraseña (requiere proveedor de email).
- Escaneo de despensa por foto (SCAN MY HOME) y tickets (SMART RECEIPTS).
- JUST TELL DAYFLOW (entrada por lenguaje natural con IA) y herramientas del asistente.
- Tiempo real entre dispositivos (ahora hay que recargar para ver cambios de otro miembro).
- Notificaciones push, PWA offline, i18n más allá de es-ES.
- Planes de pago / entitlements.
- Deshacer la sincronización automática plan → lista de compra (se recalcula sola; no tiene botón de deshacer).

## Riesgos conocidos

1. **PGlite no es para producción**: un solo proceso escribe la BD. Antes de usuarios reales, migrar a Postgres gestionado (las migraciones son compatibles; quitar el shim y usar Supabase Auth o mantener la auth propia con email).
2. **Recetas y alérgenos**: datos curados a mano, revisados pero no por un profesional de nutrición. Los ingredientes procesados se marcan como «datos parciales». El aviso legal se muestra siempre.
3. **Precios**: estimaciones orientativas fijas por ingrediente, no precios de mercado.
4. El límite de uso de IA vive en memoria del proceso (se reinicia al reiniciar el servidor).

## Siguientes pasos recomendados

1. Revisar esta fase y probar la app en local.
2. Crear proyecto Supabase (requiere tu cuenta) y aplicar `db/migrations` sin el shim; adaptar `src/core/db/database.ts` a `postgres.js`.
3. Proveedor de email para verificación y recuperación.
4. Fase 05 (IA): JUST TELL DAYFLOW y SCAN MY HOME detrás del gateway, con evaluación antes de activar.
