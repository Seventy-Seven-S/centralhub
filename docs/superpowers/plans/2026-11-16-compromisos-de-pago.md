# Compromisos de pago Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el arquitecto registre por proyecto pagos con total fijo (tierra, lotificación, permisos) y vea con una barra cuánto se ha abonado, ligando a ellos gastos normales.

**Architecture:** Tabla nueva `compromisos_pago` y dos columnas nullable en `Expense` (`compromiso_id`, `motivo_exceso`). El avance (pagado, %, falta, excedente) se calcula siempre sumando los gastos ligados con una función pura. Las reglas de exceso viven en una función pura que usan tanto el servicio de gastos como el de compromisos. En el frontend, un panel de barras reutilizable en Gastos (con acciones de admin) y en el detalle del proyecto (solo lectura).

**Tech Stack:** Express + Prisma 5.22 + Postgres; Next.js 16 + React Query; vitest (backend y frontend).

**Spec:** `docs/superpowers/specs/2026-11-16-compromisos-de-pago-design.md`

## Global Constraints

- Migración **solo aditiva**: tabla nueva + columnas nullable. Ningún gasto existente se toca; Gastos, Informe y dashboard dan las mismas cifras que antes del deploy.
- Un abono es un gasto normal: nada nuevo se suma a ingresos/egresos fuera de `Expense`.
- Permisos: crear/editar/cerrar/borrar compromisos = solo `ADMIN`. Ligar un gasto = `ADMIN` y `MANAGER`. Ver = `ADMIN`, `MANAGER`, `SOCIO` (este último solo de sus proyectos vía `soloProyectoDelSocio('params')`).
- Montos en pesos con centavos; redondear con `round2` de `src/utils/money`. Prisma entrega `Decimal` como texto: convertir con `Number()` antes de sumar.
- Textos de error exactos (los ve el usuario):
  - Exceso sin motivo: `Faltan ${pesos(falta)} para completar el compromiso; si de verdad se paga de más, escribe el motivo`
  - Compromiso de otro proyecto: `El compromiso es de otro proyecto`
  - Compromiso cerrado: `El compromiso está cerrado; ya no recibe abonos`
  - Borrar con abonos: `Tiene abonos; ciérralo en lugar de borrarlo`
  - Bajar el total por debajo de lo pagado sin motivo: `Ya se pagaron ${pesos(pagado)}; para dejar el total en ${pesos(nuevo)} escribe el motivo`
- **Nunca `next dev`** en la Mac del usuario (reinició la laptop dos veces). UI se prueba con `next build` + `next start -p 3001` bajo el vigilante (`scratchpad/vigilante.sh`), un servidor a la vez, y se apaga al terminar.
- No deploy ni push a `main` sin aprobación del usuario; el deploy es de noche.

## Review Focus

1. **Montos `Decimal` como texto** (`"1000.00"`): sumar sin `Number()` concatena. La barra y la regla de exceso deben dar lo mismo con `"1000.00"` que con `1000`. → test en Task 1.
2. **Editar el monto de un abono ya ligado**: "lo de los demás" no debe incluir al propio gasto, o bajar un abono en un compromiso justo en su total pediría motivo. → test en Task 3.
3. **Editar un gasto ligado a un compromiso que después se cerró**, sin cambiar de compromiso: debe dejarse guardar (solo descripción/fecha). Cerrar solo impide abonos *nuevos*. → test en Task 3.
4. **Quitar el compromiso de un gasto** (`compromisoId: null`): siempre permitido y no revisa exceso. → test en Task 3.
5. **Socio pidiendo los compromisos de un proyecto que no es suyo** → 403, y cualquier escritura de compromisos → 403. → matriz en Task 2.

---

### Task 1: Esquema, migración y lógica pura del avance

**Files:**
- Modify: `prisma/schema.prisma` (modelo nuevo `CompromisoPago`; campos en `Expense`; relaciones en `Project` y `User`)
- Create: `prisma/migrations/20261116000100_compromisos_pago/migration.sql`
- Create: `src/services/lib/compromisos.ts`
- Test: `src/services/lib/__tests__/compromisos.test.ts`

**Interfaces:**
- Produces:
  - Prisma `CompromisoPago { id, projectId, nombre, montoTotal: Decimal(12,2), beneficiario?, notas?, cerrado (default false), createdAt, updatedAt, createdById }`, `@@map("compromisos_pago")`, columnas snake_case (`project_id`, `monto_total`, `created_by_id`, …), `@@index([projectId])`. FK a `Project` y `User` con `onDelete: Restrict`.
  - `Expense.compromisoId String? @map("compromiso_id")` (relación `compromiso CompromisoPago? onDelete: Restrict`, `@@index`) y `Expense.motivoExceso String? @map("motivo_exceso")`.
  - `export interface Avance { total: number; pagado: number; porcentaje: number; falta: number; excedente: number }`
  - `export function avanceDelCompromiso(montoTotal: number | string, abonos: Array<number | string>): Avance` — `porcentaje` redondeado a entero; `falta = max(0, total - pagado)`; `excedente = max(0, pagado - total)`.
  - `export function revisarAbono(a: { montoTotal: number | string; pagadoDeLosDemas: number; monto: number; motivo?: string | null }): string | null` — devuelve el mensaje de error exacto de exceso, o `null` si cabe o trae motivo no vacío (tras `trim`).
  - `export function revisarNuevoTotal(a: { nuevoTotal: number; pagado: number; motivo?: string | null }): string | null` — mensaje exacto de "bajar el total", o `null`.
  - `pesos(n)` local al archivo: `$1,450,000.00` con `es-MX` y 2 decimales.

- [ ] **Step 1: Write the failing tests** en `compromisos.test.ts`:
  - `avanceDelCompromiso(1000000, [400000, 200000])` → `{ total: 1000000, pagado: 600000, porcentaje: 60, falta: 400000, excedente: 0 }`
  - con textos: `avanceDelCompromiso('1000000.00', ['400000.00', '200000.00'])` → mismo resultado.
  - excedido: `avanceDelCompromiso(1000000, [1020000])` → `porcentaje: 102, falta: 0, excedente: 20000`.
  - sin abonos → `pagado: 0, porcentaje: 0, falta: total`.
  - centavos: `avanceDelCompromiso(1, [0.1, 0.2])` → `pagado: 0.3`.
  - `revisarAbono({ montoTotal: 1000, pagadoDeLosDemas: 900, monto: 100 })` → `null` (completa exacto).
  - `revisarAbono({ montoTotal: 1000, pagadoDeLosDemas: 900, monto: 150 })` → `'Faltan $100.00 para completar el compromiso; si de verdad se paga de más, escribe el motivo'`.
  - mismo con `motivo: '  '` → mensaje; con `motivo: 'Intereses'` → `null`.
  - `revisarNuevoTotal({ nuevoTotal: 500, pagado: 600 })` → `'Ya se pagaron $600.00; para dejar el total en $500.00 escribe el motivo'`; con motivo → `null`; `nuevoTotal: 600, pagado: 600` → `null`.

- [ ] **Step 2: Run to verify it fails**
  Run: `npx vitest run src/services/lib/__tests__/compromisos.test.ts`
  Expected: FAIL (módulo no existe).

- [ ] **Step 3: Implement** `src/services/lib/compromisos.ts` con las firmas de arriba.

- [ ] **Step 4: Schema + migración.** Editar `schema.prisma`; generar el SQL con la base local arriba (`./scripts/pg-local.sh start`) usando `npx prisma migrate dev --create-only --name compromisos_pago`, renombrar la carpeta a `20261116000100_compromisos_pago`, revisar que el SQL solo tenga `CREATE TABLE`, `ALTER TABLE "Expense" ADD COLUMN` (nullable), índices y FKs. Aplicar local con `npx prisma migrate deploy` y `npx prisma generate`.

- [ ] **Step 5: Run tests + typecheck**
  Run: `npx vitest run src/services/lib/__tests__/compromisos.test.ts && npx tsc --noEmit -p .`
  Expected: PASS, sin errores de tipos.

- [ ] **Step 6: Commit**
  `git add prisma src/services/lib/compromisos.ts src/services/lib/__tests__/compromisos.test.ts && git commit -m "feat(compromisos): esquema, migración y cálculo del avance"`

---

### Task 2: Servicio y rutas de compromisos

**Files:**
- Create: `src/services/compromiso.service.ts` (usa `prisma` de `../config/database`)
- Create: `src/controllers/compromiso.controller.ts`
- Modify: `src/routes/expense.routes.ts`
- Modify: `src/routes/__tests__/expense.routes.test.ts`, `src/routes/__tests__/socio.routes.test.ts`
- Test: `src/services/__tests__/compromisoService.test.ts`

**Interfaces:**
- Consumes: `avanceDelCompromiso`, `revisarNuevoTotal` (Task 1).
- Produces:
  - `listarDelProyecto(projectId: string): Promise<Array<CompromisoConAvance>>` donde `CompromisoConAvance = { id, projectId, nombre, montoTotal: number, beneficiario, notas, cerrado, abonos: number } & Avance`. Orden: abiertos primero, luego por `nombre`.
  - `crearCompromiso(d: { projectId: string; nombre: string; montoTotal: number; beneficiario?: string | null; notas?: string | null }, userId: string)` — 400 si nombre vacío o `montoTotal <= 0` o proyecto inexistente.
  - `editarCompromiso(id: string, d: { nombre?; montoTotal?; beneficiario?; notas?; cerrado?: boolean; motivo?: string })` — si `montoTotal` queda por debajo de lo pagado: exige motivo (`revisarNuevoTotal`) y antepone a `notas` la línea `YYYY-MM-DD: total bajó de $X a $Y — <motivo>`.
  - `borrarCompromiso(id: string)` — 400 `Tiene abonos; ciérralo en lugar de borrarlo` si tiene gastos ligados.
  - Rutas (en `expense.routes.ts`):
    - `GET /project/:projectId/compromisos` → `...lecturaConSocio`, **antes** del `router.use(authorize('ADMIN','MANAGER'))`.
    - `POST /compromisos`, `PUT /compromisos/:id`, `DELETE /compromisos/:id` → `authorize('ADMIN')`, declaradas **antes** de `PUT /:id` y `DELETE /:id`.
  - Respuestas `{ success, data }`, errores de negocio → 400 `{ success: false, message }` (mismo estilo que `expense.controller.ts`).

- [ ] **Step 1: Write the failing service tests** (mock de `../../config/database`, como `socio.routes.test.ts`):
  - `listarDelProyecto` suma los `amount` (`'400000.00'`, `'200000.00'`) de sus gastos y devuelve `pagado: 600000, porcentaje: 60, abonos: 2`; los cerrados van al final.
  - `crearCompromiso` con `montoTotal: 0` → rechaza.
  - `editarCompromiso` bajando el total de 1,000,000 a 500,000 con 600,000 pagados y sin motivo → rechaza con el texto exacto; con motivo → guarda y `notas` empieza con la fecha de hoy y contiene `total bajó de $1,000,000.00 a $500,000.00 — <motivo>`.
  - `editarCompromiso` subiendo el total → no pide motivo.
  - `borrarCompromiso` con 1 gasto ligado → `Tiene abonos; ciérralo en lugar de borrarlo`; sin gastos → llama `delete`.

- [ ] **Step 2: Run** `npx vitest run src/services/__tests__/compromisoService.test.ts` → FAIL.

- [ ] **Step 3: Implement** servicio y controller con las firmas de arriba.

- [ ] **Step 4: Rutas + tests de rutas.**
  - `expense.routes.test.ts`: la lista de rutas antes del authorize general pasa a `['GET /categories', 'GET /project/:projectId/summary', 'GET /project/:projectId', 'GET /project/:projectId/compromisos']` (en el orden en que queden declaradas). Nuevo test: un MANAGER recibe 403 en `POST /compromisos`.
  - `socio.routes.test.ts`: agregar `'GET expenses /project/:projectId/compromisos': 'proyecto'` a `PERMITIDAS`. La matriz ya comprueba que el socio recibe 403 en todo lo demás (incluye `POST/PUT/DELETE /compromisos`) y 403 en un proyecto ajeno.

- [ ] **Step 5: Run** `npx vitest run src/services/__tests__/compromisoService.test.ts src/routes/__tests__` → PASS.

- [ ] **Step 6: Commit** `feat(compromisos): servicio y rutas (admin crea, todos leen, socio solo lo suyo)`

---

### Task 3: Ligar gastos a un compromiso

**Files:**
- Modify: `src/types/expense.types.ts` (`compromisoId?: string | null; motivoExceso?: string | null` en Create y Update)
- Modify: `src/services/expense.service.ts` (`createExpense`, `updateExpense`, `getExpensesByProject`, `getExpenseById`)
- Test: `src/services/__tests__/expenseService.compromisos.test.ts` (mock de `@prisma/client` como `traspasoService.test.ts`, porque `expense.service.ts` crea su propio `PrismaClient`)

**Interfaces:**
- Consumes: `revisarAbono` (Task 1).
- Produces: los gastos de `getExpensesByProject` y `getExpenseById` incluyen `compromiso: { id, nombre } | null` y `motivoExceso`.
- Regla (spec, reglas 1–3): revisar compromiso y exceso **solo** cuando el gasto se crea con `compromisoId`, o cuando una edición cambia `amount` o `compromisoId` y el gasto queda ligado. "Los demás" = suma de `amount` de los gastos con ese `compromisoId` y `id != este`. Con motivo se guarda en `motivoExceso`. Validaciones en este orden: compromiso existe → mismo `projectId` que el gasto → no está cerrado (solo si el compromiso es **nuevo** para este gasto) → exceso.

- [ ] **Step 1: Write the failing tests:**
  - crear con compromiso de otro proyecto → `El compromiso es de otro proyecto`.
  - crear con compromiso cerrado → `El compromiso está cerrado; ya no recibe abonos`.
  - crear $150 con $900 de $1,000 pagados, sin motivo → mensaje exacto de "Faltan $100.00…"; con `motivoExceso: 'Intereses'` → crea con `motivoExceso: 'Intereses'`.
  - (Review Focus 2) compromiso de $1,000 con este gasto de $100 y otros por $900: editar este gasto a $95 → no pide motivo (si se contara a sí mismo daría $1,095 y lo pediría).
  - (Review Focus 3) editar solo la descripción de un gasto ligado a un compromiso ya cerrado y excedido → se guarda sin error.
  - (Review Focus 4) editar con `compromisoId: null` → guarda `compromisoId: null`, sin consultar el compromiso.
  - gasto sin `compromisoId` → mismo comportamiento que hoy (no consulta compromisos).

- [ ] **Step 2: Run** `npx vitest run src/services/__tests__/expenseService.compromisos.test.ts` → FAIL.

- [ ] **Step 3: Implement** en `expense.service.ts` un helper privado `revisarLigaAlCompromiso(gasto: { id?: string; projectId: string; monto: number; compromisoIdAnterior?: string | null }, compromisoId: string, motivo?: string | null)` y llamarlo desde `createExpense` y `updateExpense`. El controller ya pasa `req.body` completo; no cambia.

- [ ] **Step 4: Run** el test nuevo y toda la suite backend: `npm test` → PASS. Con la base local arriba, también pasa `contractAgentFk.integration.test.ts`.

- [ ] **Step 5: Commit** `feat(compromisos): ligar gastos con regla de exceso y motivo`

---

### Task 4: Pantalla de Gastos

**Files:**
- Modify: `frontend/src/hooks/useGastos.ts` (tipos `Compromiso`, campos `compromisoId`, `compromiso`, `motivoExceso` en `Expense` y DTOs; hooks `useCompromisos(projectId, enabled = true)`, `useCrearCompromiso`, `useEditarCompromiso`, `useBorrarCompromiso` que invalidan `['compromisos', projectId]` y la lista de gastos)
- Create: `frontend/src/components/gastos/CompromisosPanel.tsx`
- Create: `frontend/src/lib/compromisos.ts` + `frontend/src/lib/compromisos.test.ts`
- Modify: `frontend/src/app/(admin)/gastos/page.tsx`

**Interfaces:**
- Consumes: `GET/POST/PUT/DELETE` de Task 2; campos de gasto de Task 3.
- Produces:
  - `CompromisosPanel({ projectId, editable, seleccionado?, onSeleccionar? }: { projectId: string; editable: boolean; seleccionado?: string | null; onSeleccionar?: (id: string | null) => void })` — reutilizado en Task 5 con `editable={false}` y sin selección.
  - `frontend/src/lib/compromisos.ts`: `textoDelAvance(a: Avance): string` → `"$6,050,000 de $7,500,000 · 81% · faltan $1,450,000"` o, excedido, `"$1,020,000 de $1,000,000 · 102% · $20,000 de más"`; `rebasa(falta: number, monto: number): boolean`.

- [ ] **Step 1: Failing tests** en `frontend/src/lib/compromisos.test.ts` para los dos textos de arriba (exactos) y `rebasa(100, 150) === true`, `rebasa(100, 100) === false`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/lib/compromisos.test.ts` → FAIL; implementar; → PASS.
- [ ] **Step 3: Panel.** Barra por compromiso (nombre, beneficiario, `textoDelAvance`). Excedido: la parte que rebasa en color de advertencia (ámbar), no rojo. Cerrados plegados bajo "Cerrados (n)". Si `editable`: botón "Nuevo compromiso" y, por fila, Editar / Cerrar (o Reabrir) / Borrar; el modal de edición muestra el campo "Motivo" solo cuando el total nuevo queda por debajo de lo pagado. Clic en una barra llama `onSeleccionar(id)` (o `null` si ya estaba seleccionada).
- [ ] **Step 4: Integrar en `gastos/page.tsx`:**
  - Con un proyecto elegido, `CompromisosPanel` arriba de la tabla, `editable={isAdmin}`.
  - Compromiso seleccionado → la tabla filtra en el cliente por `compromisoId`, con una pastilla "Solo abonos de <nombre> ✕".
  - Formulario de gasto: debajo de categoría, select opcional "Abona a compromiso" con los **abiertos** del proyecto del gasto (más el actual si el gasto ya estaba ligado a uno cerrado), con ayuda "Faltan $X". Si `rebasa(falta, monto)` aparece "Motivo del pago de más" (obligatorio para guardar). Al editar, `falta` se calcula sin contar el monto original del propio gasto. El socio no ve el formulario (ya ocurre hoy).
  - Tabla: etiqueta pequeña con el nombre del compromiso junto a la descripción.
- [ ] **Step 5: Run** `cd frontend && npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 6: Commit** `feat(compromisos): barras y abonos en Gastos`

---

### Task 5: Detalle del proyecto y prueba en navegador

**Files:**
- Modify: `frontend/src/app/(admin)/proyectos/[id]/page.tsx`

**Interfaces:**
- Consumes: `CompromisosPanel` (Task 4).

- [ ] **Step 1:** Sección "Compromisos" con `<CompromisosPanel projectId={id} editable={false} />`, visible para todos los roles que ven el proyecto (incluido el socio). Si el proyecto no tiene compromisos, la sección no se dibuja.
- [ ] **Step 2: Build y prueba local sin `next dev`.** Base local arriba, backend local en 4000, `cd frontend && npx next build`, luego `npx next start -p 3001` bajo el vigilante. Con playwright headless (scratchpad/pw), navegando por clic en el menú:
  - Admin: crea en un proyecto local "Tierra (prueba)" por $1,000,000; captura un gasto ligado de $400,000 → barra 40%; captura $700,000 → la app pide motivo; con motivo → barra 110% y "$100,000 de más".
  - Clic en la barra → la tabla muestra solo esos 2 gastos.
  - Socio de prueba local con ese proyecto: ve la barra en Gastos y en el proyecto, sin botones.
  - El total de Gastos y del Informe del proyecto es la suma de los gastos, igual que antes (los compromisos no suman nada aparte).
  - Apagar el servidor al terminar.
- [ ] **Step 3: Run** `npm test && npx tsc --noEmit -p . && cd frontend && npx vitest run` → todo PASS.
- [ ] **Step 4: Commit** `feat(compromisos): barras en el detalle del proyecto`

---

## Al terminar (fuera de las tareas)

- Reportar al usuario lo probado y lo que no. **No** push ni deploy: el usuario decide cuándo, de noche. El deploy aplica la migración sola al arrancar el backend (`prisma migrate deploy`).
