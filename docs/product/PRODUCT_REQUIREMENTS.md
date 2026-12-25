# DAYFLOW — Product Requirements Document (PRD)

> **Fase:** 01 — Master Product Brief · **Estado:** Borrador para revisión · **Fecha:** 2026-12-25
> **Fuente de verdad:** Master Product Brief (Mensaje 01). Este documento no implica implementación.

## 0. Convenciones

Cada requisito lleva una etiqueta de certeza:

| Etiqueta | Significado |
|---|---|
| **[C]** Confirmado | Está explícitamente en el brief aprobado. |
| **[R]** Recomendado | Decisión propuesta por el equipo; requiere aprobación. |
| **[S]** Supuesto | Hipótesis pendiente de validar con usuarios, legal o datos de coste. |

Prioridad MoSCoW para el MVP: **M** (Must), **S** (Should), **C** (Could), **W** (Won't en MVP).

Identificadores: `FR-<módulo>-<n>` funcional, `NFR-<n>` no funcional.

---

## 1. Visión

**DAYFLOW — Your Personal Life Operating System.** [C]

Plataforma B2C que conecta organización diaria, alimentación, compras, inventario doméstico, entrenamiento, presupuesto y familia a través de un motor central de coordinación, **LIFE SYNC ENGINE**. El diferencial no es ninguno de los módulos por separado (todos tienen competidores maduros) sino **la coordinación controlada entre ellos**. [C]

### 1.1 Problema
Las personas y familias gestionan su vida doméstica con 5–10 apps desconectadas (calendario, notas, lista de la compra, recetas, hojas de gasto, app de gimnasio). La información no fluye: el menú no sabe qué hay en la nevera, la lista no sabe qué cambió en el menú, el calendario no sabe que el entrenamiento choca con una cena. [S — validar con entrevistas]

### 1.2 Usuarios objetivo (personas)
| Persona | Descripción | Necesidad principal |
|---|---|---|
| **P1 — Organizador individual** | 22–40 años, trabaja/estudia, vive solo o en pareja. | Organizar semana, comidas y gimnasio sin esfuerzo. |
| **P2 — Gestor familiar** | 30–50 años, hogar con niños, carga mental doméstica alta. | Menús familiares, compra compartida, reparto de tareas, presupuesto. |
| **P3 — Miembro del hogar** | Pareja, compañero de piso o hijo adolescente invitado. | Ver y completar lo compartido sin configurar nada. |
| **P4 — Usuario con restricciones alimentarias** | Él o un familiar tiene alergias/intolerancias. | Planificación que respete restricciones como condición estricta. |

[S] Mercado inicial: España, castellano. Inglés como segundo idioma.

### 1.3 Objetivos del producto
1. Reducir el tiempo semanal dedicado a planificar comidas y compra. [S — métrica a medir]
2. Ser la app que se abre cada mañana (panel TODAY). [C]
3. Convertir peticiones en lenguaje natural en cambios coordinados, siempre revisables. [C]
4. Validar disposición a pagar por PLUS/FAMILY antes de fijar precios. [C]

### 1.4 No-objetivos (explícitos)
- No es una app médica ni nutricional clínica. [C]
- No conecta cuentas bancarias en v1. [C]
- No es un chatbot genérico: la IA está integrada en flujos. [C]
- No hace pedidos ni pagos a terceros (supermercados) en v1. [R]
- No sustituye la verificación de etiquetas para alergias. [C]

---

## 2. Requisitos funcionales por módulo

### MODULE 01 — DAILY PLANNER

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-DP-1 | Crear, editar, completar y eliminar tareas con título, notas, prioridad, fecha límite y categoría. | C | M |
| FR-DP-2 | Eventos de calendario con inicio/fin, todo el día, ubicación, categoría y zona horaria. | C | M |
| FR-DP-3 | Recordatorios asociados a tareas/eventos. | C | M (in-app), S (push) |
| FR-DP-4 | Vistas día y semana; mes como S. | C | M |
| FR-DP-5 | Horarios recurrentes de trabajo/estudio ("bloques fijos"). | C | S |
| FR-DP-6 | Tareas recurrentes (diaria, semanal, días concretos). | C | S |
| FR-DP-7 | Objetivos personales con tareas vinculadas y progreso. | C | C |
| FR-DP-8 | Cálculo de tiempo libre disponible a partir de eventos y bloques fijos. | C | S |
| FR-DP-9 | Replanificación: cuando cambia un horario, proponer reorganización. Si afecta a otros compromisos, **mostrar el diff antes de aplicar**. | C | S (determinista), C (IA) |
| FR-DP-10 | Detección de solapamientos entre eventos. | R | M |

### MODULE 02 — LIFE MEAL PLANNER

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-MP-1 | Configurar comensales: adultos, niños, composición del hogar. | C | M |
| FR-MP-2 | Perfil alimentario por persona: preferencias, alimentos excluidos, **alergias**, **intolerancias** (tres categorías distintas). | C | M |
| FR-MP-3 | Parámetros de plan: nº de días, comidas incluidas (desayuno/comida/merienda/cena), presupuesto, tiempo de cocina, dificultad. | C | M |
| FR-MP-4 | Plan diario y semanal editable (asignar, mover, duplicar, eliminar comidas). | C | M |
| FR-MP-5 | Recetas con ingredientes, cantidades, unidades, pasos, tiempo, raciones. | C | M |
| FR-MP-6 | Escalado de cantidades al número de comensales. | C | M |
| FR-MP-7 | Lista de compra consolidada: ingredientes compartidos se suman con conversión de unidades compatible. | C | M |
| FR-MP-8 | Descontar inventario **confirmado** de la lista. | C | M |
| FR-MP-9 | Presupuesto estimado del plan, marcado siempre como **estimación**. | C | S |
| FR-MP-10 | Alternativas de receta para un hueco del plan. | C | S |
| FR-MP-11 | Generación de plan por IA respetando restricciones. | C | S (PLUS) |
| FR-MP-12 | **Alergias = restricción dura**: ninguna receta con un alérgeno declarado puede proponerse; si un ingrediente tiene datos de alérgenos incompletos se marca "requiere verificación". | C | M |
| FR-MP-13 | Aviso permanente: DAYFLOW no garantiza seguridad frente a alergias; trazas, contaminación cruzada, verificar etiqueta y fabricante. | C | M |
| FR-MP-14 | Sin recomendaciones de pérdida de peso o dietas restrictivas para perfiles de menores. | C | M |

### MODULE 03 — SMART LISTS

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-SL-1 | Listas con tipo: supermercado, farmacia, casa, limpieza, viajes, maletas, estudios, trabajo, recados, compras personales, eventos, personalizada. | C | M |
| FR-SL-2 | Elementos con cantidad, unidad, nota, categoría, fecha opcional. | C | M |
| FR-SL-3 | Marcar/desmarcar completado con un toque. | C | M |
| FR-SL-4 | Categorización automática (reglas + diccionario; IA como fallback). | C | M (reglas), S (IA) |
| FR-SL-5 | Compartir lista con el hogar y asignar elementos a miembros. | C | M |
| FR-SL-6 | Sincronización en tiempo real entre miembros. | R | S |
| FR-SL-7 | Crear/añadir por texto libre ("leche, 2 kg de arroz y pan"). | C | S |
| FR-SL-8 | Crear/añadir por voz. | C | C |
| FR-SL-9 | Relación con plan de comidas (origen del ítem) y presupuesto. | C | M |
| FR-SL-10 | Archivar listas e historial. | R | S |

### MODULE 04 — SCAN MY HOME

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-SH-1 | Inventario manual: producto, cantidad, unidad, ubicación, fecha compra, fecha caducidad (opcional), categoría, estado, notas. | C | M |
| FR-SH-2 | Ubicaciones: nevera, congelador, despensa, armario, personalizadas. | C | M |
| FR-SH-3 | Fotografiar nevera/despensa/etc. y obtener **propuestas** de productos con nombre, categoría, cantidad estimada (o "desconocida") y nivel de confianza. | C | S (PLUS) |
| FR-SH-4 | Revisar, corregir, eliminar falsos positivos y añadir omisiones antes de guardar. | C | S |
| FR-SH-5 | Nunca inventar cantidades ni caducidades; campos no identificables quedan vacíos y marcados. | C | M |
| FR-SH-6 | Estado de dato por campo: `confirmado` / `estimado` / `desconocido`. | R | M |
| FR-SH-7 | Historial de movimientos de inventario (alta, consumo, ajuste, caducado). | R | S |
| FR-SH-8 | Avisos de caducidad próxima (solo si la fecha es conocida). | C | S |
| FR-SH-9 | Integración con Meal Planner y Smart Lists. | C | M |

### MODULE 05 — SMART RECEIPTS

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-SR-1 | Fotografiar o subir ticket. | C | S (PLUS) |
| FR-SR-2 | Extraer establecimiento, fecha, líneas (producto, cantidad, precio unitario, importe), descuentos, impuestos, total. | C | S |
| FR-SR-3 | Validación aritmética (Σ líneas − descuentos ≈ total) con discrepancias visibles, nunca corregidas en silencio. | C | S |
| FR-SR-4 | Pantalla de revisión obligatoria antes de registrar nada. | C | S |
| FR-SR-5 | Al confirmar: registrar gasto, actualizar presupuesto, categorizar. | C | S |
| FR-SR-6 | **Proponer** (no aplicar) altas de inventario; el usuario elige qué líneas entran. | C | S |
| FR-SR-7 | Detección de posibles duplicados (comercio + fecha + total + huella de imagen). | C | S |
| FR-SR-8 | Estadísticas y patrones de compra. | C | C |
| FR-SR-9 | Registro manual de gasto sin ticket. | R | M (vía Budget) |

### MODULE 06 — JUST TELL DAYFLOW

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-JT-1 | Entrada en lenguaje natural (texto). | C | S |
| FR-JT-2 | Entrada por voz (STT). | C | C |
| FR-JT-3 | Comprender intención, detectar módulos implicados y datos faltantes. | C | S |
| FR-JT-4 | Consultar solo información autorizada para el usuario. | C | S |
| FR-JT-5 | Producir **propuestas de acción** con resumen de cambios y conflictos. | C | S |
| FR-JT-6 | Confirmación explícita para cambios sobre datos compartidos, eliminaciones, compras y cambios sensibles. | C | S |
| FR-JT-7 | Informar del resultado **real** devuelto por el backend; nunca afirmar éxito sin confirmación. | C | S |
| FR-JT-8 | Deshacer acciones ejecutadas cuando sea técnicamente viable. | C | S |
| FR-JT-9 | Límite de uso por plan. | C | S |

### MODULE 07 — FITNESS PLANNER

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-FP-1 | Biblioteca de ejercicios (semilla curada + personalizados). | C | S |
| FR-FP-2 | Rutinas con ejercicios, series, repeticiones, peso, descanso. | C | S |
| FR-FP-3 | Programar sesiones en el calendario (se ven en DAILY PLANNER). | C | S |
| FR-FP-4 | Registrar sesión realizada (pesos/reps reales) e historial. | C | S |
| FR-FP-5 | Objetivos y seguimiento de actividad. | C | C |
| FR-FP-6 | Sin diagnóstico médico; sin recomendar entrenamientos peligrosos; protecciones para menores. | C | M (si el módulo se incluye) |
| FR-FP-7 | Datos de fitness privados por defecto. | R | M |

### MODULE 08 — BUDGET INTELLIGENCE

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-BI-1 | Presupuestos semanales/mensuales, personales o del hogar. | C | M |
| FR-BI-2 | Categorías de gasto (alimentación como categoría de primer nivel). | C | M |
| FR-BI-3 | Gastos manuales y gastos procedentes de tickets confirmados. | C | M / S |
| FR-BI-4 | Previsto vs. real; previsto/estimado nunca se presenta como real. | C | M |
| FR-BI-5 | Objetivos de ahorro. | C | C |
| FR-BI-6 | Informes visuales simples. | C | S |
| FR-BI-7 | Sin conexión bancaria en v1. | C | W |

### MODULE 09 — HOME & FAMILY

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-HF-1 | Crear hogar; un usuario puede pertenecer a varios hogares. | C / R | M |
| FR-HF-2 | Invitar por enlace/correo con caducidad y un solo uso. | C / R | M |
| FR-HF-3 | Roles: Owner, Admin, Member (+ perfil gestionado de menor sin cuenta, ver §5). | C / R | M |
| FR-HF-4 | Compartir calendario, listas, inventario, comidas, presupuesto común. | C | M (listas, inventario, comidas); S (resto) |
| FR-HF-5 | Separación explícita personal vs. compartido; cada recurso tiene un **ámbito** (`personal` o `household`). | C | M |
| FR-HF-6 | Un miembro no accede a datos privados de otro sin autorización. | C | M |
| FR-HF-7 | Expulsar miembro / abandonar hogar; revocación inmediata de acceso. | R | M |

### LIFE SYNC ENGINE (transversal)

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-LS-1 | Eventos de dominio emitidos por cada módulo (p. ej. `MealPlanUpdated`, `ReceiptConfirmed`). | C | M |
| FR-LS-2 | Reglas deterministas que reaccionan a eventos y generan **propuestas** (no cambios directos) cuando afectan a datos del usuario. | C | M |
| FR-LS-3 | Detección de conflictos (horarios, presupuesto, alérgenos, inventario). | C | M (horario, inventario) |
| FR-LS-4 | Registro de acciones (quién/qué/cuándo/origen: usuario, regla, IA). | C | M |
| FR-LS-5 | Deshacer cuando sea viable. | C | S |
| FR-LS-6 | Idempotencia: un mismo evento no produce efectos dobles. | R | M |
| FR-LS-7 | Feed de "sugerencias LIFE SYNC" en TODAY. | C | S |

### Experiencia transversal

| ID | Requisito | Certeza | MVP |
|---|---|---|---|
| FR-UX-1 | Onboarding guiado y saltable (máx. 3–5 pasos esenciales). | C | M |
| FR-UX-2 | Panel TODAY con agenda, tareas, comidas, entrenos, recordatorios de compra. | C | M |
| FR-UX-3 | Acceso rápido al asistente desde cualquier pantalla. | C | S |
| FR-UX-4 | Búsqueda global (tareas, listas, recetas, inventario). | C | S |
| FR-UX-5 | Historial de acciones visible al usuario. | C | S |
| FR-UX-6 | Notificaciones configurables por tipo y horario de silencio. | C | S |
| FR-UX-7 | Ajustes de privacidad: exportar datos, eliminar cuenta, gestionar consentimientos. | C | M |
| FR-UX-8 | Mobile-first, usable en tablet y escritorio. | C | M |

---

## 3. Requisitos no funcionales

| ID | Requisito | Certeza |
|---|---|---|
| NFR-1 | **Seguridad:** autenticación robusta, autorización por usuario y hogar aplicada en servidor/BD (RLS), nunca solo en cliente. | C |
| NFR-2 | **Privacidad:** minimización de datos, privacidad por diseño, consentimiento explícito para datos de salud (alergias). | C |
| NFR-3 | **Cifrado:** TLS en tránsito; cifrado en reposo del proveedor; ficheros privados con URLs firmadas de corta duración. | C |
| NFR-4 | **Disponibilidad objetivo MVP:** best-effort sobre SLA del proveedor; sin compromisos comerciales de uptime hasta medir. | R |
| NFR-5 | **Rendimiento:** LCP ≤ 2,5 s p75 en pantallas clave; operaciones CRUD p95 < 500 ms. Objetivos, no garantías. | R |
| NFR-6 | **Degradación elegante:** si la IA falla, tareas/listas/calendario/inventario siguen funcionando. | R |
| NFR-7 | **Trazabilidad:** toda acción consecuente queda en `audit_log`. | C |
| NFR-8 | **Accesibilidad:** WCAG 2.2 AA como objetivo. | R |
| NFR-9 | **i18n:** textos externalizados; fechas, moneda y unidades por locale desde el día 1 (es-ES primero). | R |
| NFR-10 | **Portabilidad de IA:** proveedores intercambiables tras una capa de abstracción. | C |
| NFR-11 | **Coste:** coste IA medido por usuario/funcionalidad; límites por plan. | C |
| NFR-12 | **Calidad de código:** TypeScript estricto, validación con esquemas, tests automatizados, migraciones versionadas, secretos fuera del repo. | C |
| NFR-13 | **Datos de prueba:** nunca datos reales sensibles en entornos no productivos. | C |
| NFR-14 | **Backups:** diarios con restauración probada antes del lanzamiento público. | C / R |
| NFR-15 | **Offline:** lectura de listas activas sin conexión (PWA) y cola de marcados. | S — evaluar en Fase 02 |

---

## 4. Modelo de negocio (requisitos de producto)

| Plan | Contenido propuesto | Certeza |
|---|---|---|
| **FREE** | Tareas, calendario, listas (incl. compartidas en 1 hogar pequeño), inventario manual, planificador manual, asistente con cuota baja. | C (alcance) / S (límites) |
| **PLUS** | IA avanzada, generación de menús, SCAN MY HOME, SMART RECEIPTS, estadísticas, mayores cuotas. | C / S |
| **FAMILY** | Todo PLUS para N miembros, presupuestos comunes, LIFE SYNC avanzado. | C / S |

- Precios **no** se fijan en esta fase. [C]
- El sistema de *entitlements* debe permitir cambiar límites sin desplegar código. [R]
- Las funciones de IA con coste variable (visión, recibos) deben estar tras límites desde el primer día, incluso en beta. [R]

---

## 5. Decisiones de producto abiertas (resumen; detalle en DEVELOPMENT_ROADMAP §6)

1. ¿Los menores tienen cuenta propia o solo "perfil gestionado" sin login? → **[R] Solo perfil gestionado en v1.**
2. ¿FITNESS entra en el MVP? → **[R] No; Fase posterior al MVP (v1.1).**
3. ¿PWA o nativo primero? → **[R] PWA primero** (detalle en PRODUCT_ARCHITECTURE).
4. ¿Recetas generadas por IA o base curada? → **[R] Base curada + recetas del usuario; IA como generador opcional validado contra restricciones.**

## 6. Métricas de éxito

| Área | Métrica | Definición |
|---|---|---|
| Uso | DAU, WAU, MAU, DAU/MAU | Usuario activo = abre app y realiza ≥1 acción. |
| Retención | D1, D7, D30; retención semanal | Cohortes por semana de alta. |
| Activación | % onboarding completado; tiempo a primer valor | Primer valor = primera lista o plan creado. |
| Planificación | Planes semanales creados/usuario/mes | |
| Listas | Listas generadas desde plan vs. manuales | |
| Recibos | Precisión por campo; % tickets con corrección | Medida contra lo confirmado por el usuario. |
| Escaneo | Correcciones por escaneo; % detecciones aceptadas sin editar | |
| Asistente | Peticiones/usuario; % propuestas aceptadas; % rechazadas | |
| Familia | % usuarios que invitan; miembros por hogar | |
| Negocio | Conversión Free→Paid; churn mensual; cancelaciones | |
| Coste | Coste IA por usuario activo y por flujo completado | |

Las métricas analíticas **no** incluirán contenido de alergias, tickets, mensajes ni fotos. [C]
