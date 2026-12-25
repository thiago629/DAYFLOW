# DAYFLOW

**Your Personal Life Operating System** — plataforma B2C que conecta planificación diaria, comidas, compras, inventario doméstico, presupuesto, entrenamiento y familia mediante el motor de coordinación **LIFE SYNC ENGINE**.

## Estado del proyecto

| Fase | Estado |
|---|---|
| 01 — Master Product Brief | 📝 Entregada (`docs/product/`) |
| 02 — CTO Architecture & Engineering | 📝 Entregada (`docs/architecture/`) |
| 04 — Core (app funcional) | ✅ En `main` |
| 05 — Entrenamiento, deshacer LIFE SYNC, transferir hogar | ✅ En `main` |
| 06 — Email, tiempo real, avisos, PWA, Postgres, JUST TELL y escaneo con IA | 🧪 En `feat/fase-06-completar`, **pendiente de revisión** |
| 07 — PWA instalable, página /download, QR y campañas, push, cámara y voz | 🧪 En `feat/pwa-qr`, **pendiente de revisión** (`docs/pwa/`) |
| Pagos, despliegue | No iniciado (requiere tu autorización o tus cuentas) |

La primera versión funcional está en [`apps/web`](apps/web): tareas, calendario, listas, inventario, presupuesto, hogares compartidos, planificador de comidas con filtro de alérgenos, entrenamiento, LIFE SYNC con deshacer, verificación de email y recuperación de contraseña, avisos, actualización entre dispositivos, PWA instalable y asistente IA (texto libre y fotos, desactivado hasta poner una clave). Qué está probado y qué falta: [IMPLEMENTATION_STATUS](docs/development/IMPLEMENTATION_STATUS.md). Desviaciones respecto a la arquitectura: [ADR-0011](docs/architecture/adr/0011-implementacion-inicial-autocontenida.md).

```bash
cd apps/web && npm install && npm run dev   # http://localhost:3000
```

## Documentación (Fase 01)

| Documento | Contenido |
|---|---|
| [PRODUCT_REQUIREMENTS](docs/product/PRODUCT_REQUIREMENTS.md) | Visión, personas, requisitos funcionales y no funcionales, métricas |
| [PRODUCT_ARCHITECTURE](docs/product/PRODUCT_ARCHITECTURE.md) | Módulos, responsabilidades, LIFE SYNC, decisión PWA vs. nativo |
| [USER_FLOWS](docs/product/USER_FLOWS.md) | Recorridos principales por persona |
| [DATABASE_DESIGN](docs/product/DATABASE_DESIGN.md) | Modelo conceptual, propiedad de datos, retención |
| [AI_SYSTEM_DESIGN](docs/product/AI_SYSTEM_DESIGN.md) | JUST TELL DAYFLOW, SCAN MY HOME, SMART RECEIPTS, LIFE SYNC |
| [SECURITY_AND_PRIVACY](docs/product/SECURITY_AND_PRIVACY.md) | Clasificación de datos, matriz de permisos, RGPD, amenazas |
| [DEVELOPMENT_ROADMAP](docs/product/DEVELOPMENT_ROADMAP.md) | MVP, hitos, dependencias, decisiones pendientes |
| [PRODUCT_RISKS](docs/product/PRODUCT_RISKS.md) | Riesgos técnicos, funcionales, comerciales y de privacidad |

Etiquetas usadas en todos los documentos: **[C]** confirmado en el brief · **[R]** recomendación del equipo · **[S]** supuesto por validar.

## Documentación (Fase 02)

| Documento | Contenido |
|---|---|
| [SYSTEM_ARCHITECTURE](docs/architecture/SYSTEM_ARCHITECTURE.md) | Vista general, capas, autorización, entornos, decisiones provisionales, contradicciones |
| [TECH_STACK_DECISIONS](docs/architecture/TECH_STACK_DECISIONS.md) | Stack elegido vs. alternativas; modelos IA con precios verificados |
| [PROJECT_STRUCTURE](docs/architecture/PROJECT_STRUCTURE.md) | Monorepo, límites de importación, convenciones, entorno, tests |
| [API_ARCHITECTURE](docs/architecture/API_ARCHITECTURE.md) | Convenciones REST, errores, endpoints, contratos de ejemplo |
| [AI_ARCHITECTURE](docs/architecture/AI_ARCHITECTURE.md) | Gateway, router, tools, workflows de visión, cuotas, evaluación |
| [LIFE_SYNC_ENGINE](docs/architecture/LIFE_SYNC_ENGINE.md) | Eventos, outbox, reglas, garantías, automático vs. aprobación |
| [ASYNC_PROCESSING](docs/architecture/ASYNC_PROCESSING.md) | Cola, tipos de job, estados, reintentos |
| [SECURITY_ARCHITECTURE](docs/architecture/SECURITY_ARCHITECTURE.md) | RLS, funciones privilegiadas, storage, cabeceras, amenazas |
| [OBSERVABILITY](docs/architecture/OBSERVABILITY.md) | Errores, logs, alertas, privacidad en telemetría, backups |
| [SCALABILITY_AND_COSTS](docs/architecture/SCALABILITY_AND_COSTS.md) | Coste IA unitario, escenarios 100–100k usuarios, puntos de escalado |
| [ADRs](docs/architecture/adr/) | 11 decisiones de arquitectura |
