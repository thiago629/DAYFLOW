# DAYFLOW — Product Risks

> **Fase:** 01 · Registro de riesgos. Probabilidad (P) e Impacto (I): Alta / Media / Baja. Se revisa al cierre de cada fase.

## 1. Riesgos de producto y funcionales

| ID | Riesgo | P | I | Mitigación | Señal de alerta |
|---|---|:-:|:-:|---|---|
| PR-1 | **Sobrecarga de alcance**: 9 módulos + IA para un equipo pequeño → todo a medias. | A | A | MVP de 5 módulos + LIFE SYNC determinista; IA en MVP+; criterios de "Done" estrictos. | Hitos que se cierran "con pantallas" pero sin tests. |
| PR-2 | **App de todo, excelente en nada**: el usuario compara cada módulo con la mejor app especializada. | A | A | Diferenciación en la coordinación (plan→lista→inventario→presupuesto); medir qué módulos retienen. | Uso concentrado en un solo módulo sin cruce. |
| PR-3 | **Fricción de entrada de datos**: el inventario manual es tedioso y se abandona; LIFE SYNC sin datos no aporta. | A | A | Valor sin inventario completo (plan+lista ya útil); altas desde lista completada y recibos; escaneo como acelerador. | Inventarios vacíos o desactualizados a D14. |
| PR-4 | **Inventario desincronizado** de la realidad → faltantes erróneos → desconfianza. | A | M | Datos con estado (`confirmed/estimated/unknown`), fecha de última confirmación, "¿sigue habiendo X?" puntual. | Muchas ediciones manuales tras sugerencias. |
| PR-5 | **Exceso de sugerencias** LIFE SYNC → fatiga y desactivación. | M | M | Límite diario, agrupación, aprendizaje de rechazos, controles por tipo. | Tasa de rechazo > 60 % [S]. |
| PR-6 | **Onboarding largo** → abandono. | M | A | 3–5 pasos esenciales, el resto progresivo. | Completitud < 60 % [S]. |
| PR-7 | **Catálogo de recetas pobre** o poco local. | M | A | Base curada española inicial + recetas propias; IA como complemento. | Pocas recetas usadas repetidamente. |

## 2. Riesgos técnicos

| ID | Riesgo | P | I | Mitigación |
|---|---|:-:|:-:|---|
| TR-1 | **Políticas RLS incorrectas** → fuga entre hogares. | M | **Crítico** | Tests automatizados de aislamiento por tabla en CI; revisión de funciones `SECURITY DEFINER`; auditoría externa. |
| TR-2 | **Precisión insuficiente de visión** (nevera desordenada, envases parecidos). | A | M | Revisión obligatoria, bandas de confianza, evaluación con set propio antes de lanzar, posicionarlo como asistente, no como verdad. |
| TR-3 | **Errores en extracción de tickets** (formatos variados, papel térmico, descuentos). | M | A | Validación aritmética determinista, revisión obligatoria, evaluación por campo. |
| TR-4 | **Consolidación de unidades** (g vs. unidades vs. "un puñado") produce listas raras. | A | M | Tabla de conversiones por ingrediente; cuando no hay conversión, líneas separadas en vez de sumas erróneas. |
| TR-5 | **Bucles y duplicados de eventos** en LIFE SYNC. | M | A | Outbox, idempotencia, `causation_id`, profundidad máxima, tests. |
| TR-6 | **Zonas horarias y DST** en calendario y recordatorios. | M | M | UTC + tz IANA, librería probada, tests de cambio de hora. |
| TR-7 | **Dependencia de proveedores IA** (caídas, cambios de precio o de modelo). | M | M | Capa de abstracción, router configurable, degradación elegante, evaluación antes de cambiar modelo. |
| TR-8 | **Lock-in de plataforma backend** (Supabase). | M | B | Postgres estándar, lógica en servicios propios, migraciones SQL portables. |
| TR-9 | **Limitaciones PWA en iOS** (push, cámara, almacenamiento). | M | M | Verificar en Fase 02; plan B Expo; notificaciones por email como fallback. |
| TR-10 | **Tiempo real a escala** (conexiones simultáneas, coste). | B | M | Solo en listas activas; medir en Fase 06. |

## 3. Riesgos de seguridad y privacidad

| ID | Riesgo | P | I | Mitigación |
|---|---|:-:|:-:|---|
| SR-1 | **Datos de salud (alergias)** tratados sin base legal adecuada. | M | A | Consentimiento explícito, minimización, DPIA, revisión jurídica. |
| SR-2 | **Daño por alérgenos**: un usuario confía en un plan y sufre una reacción. | B | **Crítico** | Filtro duro en servidor, avisos permanentes, nunca "seguro/apto", marcar datos incompletos, términos de uso revisados por jurista. |
| SR-3 | **Datos de menores**. | M | A | Sin cuentas de menores; perfiles mínimos; sin recomendaciones de peso/dieta. |
| SR-4 | **Inyección de prompts** vía tickets/fotos/mensajes. | M | A | Herramientas solo `propose_*`, validación, confirmación humana, tests de inyección. |
| SR-5 | **Fuga de fotos/tickets** (URL pública). | B | A | Buckets privados, URLs firmadas cortas, tests. |
| SR-6 | **Proveedor IA retiene/entrena con datos**. | B | A | Verificar condiciones de API y DPA; minimizar datos enviados. |
| SR-7 | **Clave de servicio expuesta**. | B | **Crítico** | Separación cliente/servidor, escaneo de secretos, rotación. |
| SR-8 | **Ex-miembros con acceso residual** (sesiones/realtime). | M | A | Revocación inmediata, re-evaluación en canal realtime, test específico. |

## 4. Riesgos comerciales

| ID | Riesgo | P | I | Mitigación |
|---|---|:-:|:-:|---|
| CR-1 | **Coste IA > ingreso por usuario** (visión y planificación son caras). | M | A | Cuotas desde el día 1, medición por flujo, router por coste, IA pesada solo en planes de pago. |
| CR-2 | **Baja disposición a pagar** en España por apps de organización. | A | A | Validar precio con experimentos en beta; FAMILY como plan con más valor percibido. |
| CR-3 | **Comisiones de stores** (iOS/Android) reducen margen al pasar a nativo. | M | M | Web primero; analizar reglas vigentes de cada store en Fase 07. |
| CR-4 | **Competencia** de apps consolidadas y asistentes generalistas que añadan funciones similares. | A | M | Profundidad en hogar/familia y coordinación; velocidad de iteración. |
| CR-5 | **Adquisición cara** sin retención demostrada. | M | A | No invertir en paid hasta tener D30 aceptable; canales orgánicos y referidos por listas compartidas. |
| CR-6 | **Titularidad legal** (cuentas de desarrollador, merchant, DPAs) no resuelta. | M | A | Identificar persona/empresa responsable adulta antes de Fase 07 (D10). |

## 5. Top 5 riesgos a vigilar

1. **TR-1** Aislamiento RLS entre hogares.
2. **SR-2** Daño por alérgenos.
3. **PR-1** Sobrecarga de alcance.
4. **PR-3** Fricción de entrada de datos (sin datos no hay LIFE SYNC).
5. **CR-1** Coste de IA frente a ingresos.
