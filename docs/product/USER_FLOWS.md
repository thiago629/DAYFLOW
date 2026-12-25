# DAYFLOW — User Flows

> **Fase:** 01 · Recorridos funcionales (no diseño visual). Personas definidas en PRODUCT_REQUIREMENTS §1.2.
> Convención: 🔒 = confirmación explícita obligatoria · ⚙️ = efecto de LIFE SYNC · ⚠️ = aviso obligatorio.

## Navegación propuesta [R]
Barra inferior móvil: **TODAY · PLAN · LISTS · HOME · PROFILE**, más botón persistente de **JUST TELL DAYFLOW**. En escritorio, barra lateral con las mismas secciones. (Se cierra en Fase 03.)

---

## F1 — Registro y onboarding (P1, P2)

```mermaid
flowchart TD
  A[Bienvenida] --> B[Crear cuenta: email+contraseña / magic link / Apple-Google*]
  B --> C[Verificar email]
  C --> D["Nombre + zona horaria + idioma (autodetectados)"]
  D --> E{¿Para quién organizas?}
  E -->|Solo yo| G
  E -->|Mi hogar| F[Crear hogar: nombre, nº adultos, nº niños]
  F --> F2[Invitar ahora o más tarde]
  F2 --> G[¿Qué quieres resolver primero?<br/>comidas · compra · semana · gastos]
  G --> H{¿Restricciones alimentarias?}
  H -->|Sí| I[Alergias / Intolerancias / No me gusta<br/>pantallas separadas ⚠️]
  H -->|Más tarde| J
  I --> J[Consentimiento datos de salud 🔒]
  J --> K[Notificaciones: resumen diario sí/no, hora]
  K --> L[Primer valor guiado según elección en G]
  L --> M[TODAY]
```
- Todos los pasos tras D son saltables. [C]
- Las alergias **no se guardan** sin consentimiento explícito para datos de salud. [R]
- *OAuth sujeto a verificación en Fase 02.
- Criterio de éxito: llega a TODAY con ≥1 objeto útil creado (lista, plan o tarea) en < 3 min. [S]

## F2 — Día típico en TODAY (P1)
1. Abre la app → TODAY muestra: saludo, fecha, agenda (eventos + bloques), 3 tareas prioritarias, comidas de hoy, entreno, "falta comprar" (si hay lista activa), sugerencias LIFE SYNC.
2. Marca tareas completadas (swipe/tap). → `TaskCompleted`.
3. Una reunión se alarga: edita evento 16:00→17:00. → `CalendarEventUpdated` ⚙️ → regla detecta choque con entreno 17:00 y menos tiempo para cocinar la cena de 45 min.
4. Tarjeta: *"Tu tarde tiene 45 min menos. ¿Mover entreno a mañana 7:30 y cambiar la cena por una de 15 min?"* → ver diff → aceptar todo / parte / descartar 🔒.
5. Se aplican cambios aceptados; aparece "Deshacer" 10 s y la entrada en Historial.

## F3 — Plan semanal de comidas → lista de compra (P2, P4)
```mermaid
flowchart TD
  A[PLAN › Comidas › Nuevo plan] --> B["Comensales: hogar (preseleccionado) — ajustar adultos/niños"]
  B --> C[Restricciones: heredadas de perfiles ⚠️ revisar]
  C --> D[Días + comidas a incluir]
  D --> E[Presupuesto, tiempo de cocina, dificultad]
  E --> F[¿Usar inventario confirmado? sí por defecto]
  F --> G{¿Cómo rellenar?}
  G -->|Manual| H[Elegir recetas por hueco]
  G -->|Sugerir PLUS| I[IA propone plan → validador de alérgenos → borrador]
  H --> J[Revisión: calendario semanal, coste estimado, avisos]
  I --> J
  J --> K[Confirmar plan 🔒]
  K --> L[⚙️ Requisitos − inventario = faltantes]
  L --> M[Propuesta de lista: nueva o fusionar con lista activa]
  M --> N[Lista de supermercado agrupada por pasillo]
```
- Si una receta contiene un alérgeno declarado, **no se ofrece**. Si un ingrediente tiene datos incompletos → icono "verificar". [C]
- Aviso fijo al pie del plan: *"DAYFLOW no garantiza la ausencia de alérgenos. Revisa etiquetas y avisos del fabricante, incluida la posible contaminación cruzada."* [C]
- Costes con etiqueta "estimado". [C]

### F3b — Cambiar una cena
Usuario sustituye cena del jueves → `MealPlanUpdated` ⚙️ → diff de lista (+ingredientes nuevos, −los que ya no hacen falta y no comparten otra receta) → solo toca items con origen `meal_plan`; los añadidos a mano se respetan → coste estimado actualizado → miembros del hogar ven el cambio en tiempo real.

## F4 — Compartir lista e ir al súper (P2 + P3)
1. P2 comparte lista "Súper semana" con el hogar; asigna "pan" a P3.
2. P3 recibe notificación (si la tiene activa) y ve la lista.
3. En la tienda, ambos marcan elementos; los cambios aparecen en el otro dispositivo en segundos.
4. Al terminar: "¿Añadir lo comprado al inventario?" → propuesta con cantidades de la lista → confirmar/editar 🔒 (no automático).
5. Opcional: "¿Escanear ticket?" → F6.

## F5 — SCAN MY HOME (P2, PLUS)
```mermaid
flowchart TD
  A[HOME › Escanear] --> B[Elegir ubicación: nevera/despensa/...]
  B --> C[Cámara o galería]
  C --> D[Validación local: tipo, tamaño; compresión; elimina EXIF]
  D --> E[Subida privada + job en cola]
  E --> F["Estado: procesando… (se puede salir)"]
  F --> G{Resultado}
  G -->|Fallo / imagen vacía| H[Error claro + reintentar / añadir manual]
  G -->|OK| I[Lista de detecciones:<br/>nombre · categoría · cantidad o 'desconocida' · confianza alta/media/baja]
  I --> J[Editar, eliminar falsos positivos, añadir omitidos]
  J --> K[Coincidencias con inventario existente:<br/>'¿Es tu Leche entera ya registrada?']
  K --> L[Confirmar alta 🔒]
  L --> M[⚙️ InventoryItemUpdated → faltantes del plan se recalculan]
```
- Confianza baja → el elemento llega **desmarcado** por defecto. [R]
- Nunca se sobrescribe un dato `confirmado` con uno de visión sin confirmación. [C]

## F6 — SMART RECEIPTS (P2, PLUS)
1. Captura ticket → validación → job.
2. Revisión: comercio, fecha, líneas, descuentos, impuestos, total. Discrepancia aritmética en rojo con explicación ("las líneas suman 41,20 €, el total dice 43,10 €"). Campos ilegibles vacíos y marcados.
3. ¿Posible duplicado? → aviso con el ticket anterior; el usuario decide.
4. Confirmar 🔒 → `ReceiptConfirmed` ⚙️ → gasto registrado en presupuesto (categoría alimentación por defecto, editable) → resumen.
5. Pantalla separada: "¿Qué de esto está ahora en casa?" → selección de líneas → alta inventario 🔒. No hay alta automática. [C]

## F7 — JUST TELL DAYFLOW (P1/P2)
**Ejemplo:** *"El sábado vienen seis personas a cenar y tengo 70 euros."*
1. Interpretación visible: *"Cena el sábado 27/12, 6 personas, presupuesto 70 €. Usaré las restricciones de tu hogar. ¿Los 6 incluyen a tu hogar?"* (pregunta solo si es crítica).
2. Herramientas de lectura: perfiles alimentarios, inventario, calendario del sábado.
3. Propuesta (tarjeta): menú, ingredientes, en casa vs. faltan, coste estimado 58 € (est.), conflictos (p. ej. evento a las 20:00).
4. Acciones: [Añadir cena al plan] [Crear lista de compra] [Bloquear 18:00–20:00 en calendario] — cada una seleccionable 🔒.
5. Ejecución → el asistente informa **solo lo confirmado por el backend** ("Lista creada ✓; el bloqueo de calendario falló: reintentar").

**Ejemplo:** *"Mañana no podré ir al gimnasio."* → lee entrenos de mañana → propone moverlo al primer hueco compatible → diff → confirmar.

**Ejemplo destructivo:** *"Borra todas mis listas."* → resumen ("7 listas, 3 compartidas con el hogar") → confirmación reforzada 🔒; listas compartidas requieren rol suficiente.

## F8 — Invitar a un miembro y revocar (P2, P3)
1. HOME › Miembros › Invitar → enlace de un solo uso, caduca en 7 días [R], rol por defecto Member.
2. P3 abre enlace → crea cuenta o inicia sesión → ve qué compartirá el hogar (no ve datos personales de P2) → acepta.
3. P2 expulsa a P3 → acceso revocado inmediatamente a todo recurso `household`; los datos personales de P3 siguen siendo suyos; lo que P3 creó en el hogar permanece en el hogar. [R]
4. Enlace caducado o reutilizado → error claro, sin filtrar el nombre del hogar. [R]

## F9 — Perfil de menor (P2)
P2 añade "Leo, 6–9 años" como perfil gestionado (sin cuenta, sin email). Solo: alias, rango de edad, restricciones alimentarias. Se usa para comensales y restricciones. Sin fitness, sin recomendaciones de peso o dieta. [R]

## F10 — Presupuesto (P2)
Crear presupuesto mensual "Alimentación hogar 450 €" → gastos manuales y de tickets → barra previsto (planes) vs. real (gastos) → aviso al 80 % (configurable).

## F11 — Fitness (P1, post-MVP)
Crear rutina "Torso/Pierna" → programar L/X/V 18:00 → aparece en calendario y TODAY → registrar sesión (series, reps, peso) → historial y progreso.

## F12 — Privacidad
PROFILE › Privacidad: exportar mis datos (job → enlace firmado temporal), borrar cuenta (confirmación + periodo de gracia [R] 14 días), retirar consentimiento de datos de salud (borra alergias del usuario tras aviso), ver historial de acciones, desactivar personalización IA.

---

## Estados transversales que todo flujo debe cubrir
Cargando · vacío (primer uso, con CTA útil) · error recuperable · error no recuperable · sin conexión · pendiente (job) · éxito · parcialmente ejecutado.
