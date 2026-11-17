# Compromisos de pago por proyecto

**Fecha:** 2026-11-16 · **Pedido por:** el arquitecto · **Aprobado el enfoque:** A (compromisos nuevos dentro del proyecto)

## Para qué

El arquitecto paga cosas grandes en abonos: la tierra al dueño, la lotificación, los permisos municipales. Quiere registrar el **total pactado** una vez y ver, con una barra, cuánto se ha abonado y cuánto falta, para ir pagando sin perder la cuenta y sin pagar de más.

Hoy lo resuelven a mano creando una **categoría por terreno** ("Terreno 10H", "Terreno Monarca 2", "Terreno 7.4H", "Terreno 1.3H"). Así se ve lo pagado, pero no el total ni lo que falta, y la lista de categorías, que es de todo el sistema, crece con cada terreno.

## Metas

- Un compromiso pertenece a **un proyecto** y tiene nombre, monto total, a quién se le paga (opcional) y notas.
- Cada abono **es un gasto normal** con un campo extra que lo liga a un compromiso. Sigue saliendo en Gastos, en el Informe por proyecto y en el dashboard exactamente como hoy.
- Barra de avance por compromiso: pagado, total, porcentaje y lo que falta.
- **Pasarse está permitido, pero con motivo obligatorio.** Si un abono hace que lo pagado rebase el total, la app pide escribir por qué. El motivo se guarda en ese gasto y la barra muestra el excedente distinto ("102% · $20,000 de más").

## No metas (por ahora)

- Convertir o ligar los gastos que ya están registrados (las categorías "Terreno 10H", etc.). Los compromisos los configura el arquitecto desde la app para los pagos que vienen; no hay migración de datos.
- Fechas de vencimiento, calendario de abonos o recordatorios.
- Intereses o cálculo financiero.
- Relación con las liquidaciones (cortes al dueño). Un abono ligado a un compromiso sigue el mismo trato que cualquier gasto respecto a `descontarEnCorte`.

## Anti-metas (sería un fracaso aunque funcione)

- Que un abono se cuente dos veces (como gasto y como algo aparte) en el Informe, el dashboard o el saldo del proyecto.
- Que cambie cualquier cifra que hoy se ve en Gastos, Informe o dashboard al hacer el deploy. Los gastos existentes quedan sin compromiso y nada cambia.
- Que un socio pueda crear, editar o ligar algo.

## Restricciones

- Stack: Express + Prisma + Postgres; Next.js. Migraciones **solo aditivas** (tabla nueva + columna nullable), se aplican con `prisma migrate deploy` al arrancar.
- Deploy de noche, con aprobación del usuario. Escrituras a producción solo por script con dry-run que corre el usuario.
- Nunca `next dev` en la Mac del usuario: probar con `next build` + `next start` y el vigilante.
- Roles: `authorize()` es lista blanca; los permisos del socio pasan por `soloProyectoDelSocio`, y el test de matriz `socio.routes.test.ts` debe actualizarse con cualquier ruta nueva que el socio pueda leer.

## Enfoques considerados

- **A. Compromisos como entidad nueva por proyecto + campo opcional en el gasto (elegido).** Cada proyecto tiene sus compromisos; la categoría sigue diciendo el tipo de gasto. Costo: una tabla y una columna.
- **B. Tope en las categorías actuales.** Más rápido, pero las categorías son globales: "Terreno 10H" en dos proyectos se sumaría junto, y la lista seguiría llenándose de terrenos. Descartado.
- **C. Módulo de abonos separado de Gastos.** Obliga a capturar dos veces o a contar el dinero dos veces. Descartado por la anti-meta.

## Diseño

### Datos

Tabla nueva `compromisos_pago` (modelo `CompromisoPago`):

| Campo | Notas |
|---|---|
| `id` | uuid |
| `projectId` | obligatorio, FK a proyecto |
| `nombre` | obligatorio, p. ej. "Tierra Monarca 2" |
| `montoTotal` | Decimal(12,2), > 0 |
| `beneficiario` | texto opcional (a quién se le paga) |
| `notas` | texto opcional |
| `cerrado` | boolean, default false. Un compromiso cerrado ya no aparece para ligar abonos nuevos, pero conserva su barra |
| `createdAt`, `updatedAt`, `createdById` | como en el resto |

En `Expense`, dos columnas nuevas nullable:

- `compromisoId` → FK a `compromisos_pago`, `ON DELETE RESTRICT`.
- `motivoExceso` → texto; obligatorio solo cuando ese gasto hace que el compromiso rebase su total.

El **pagado** de un compromiso se calcula siempre como la suma de los gastos ligados; no se guarda en otra columna.

### Reglas

1. Un gasto solo puede ligarse a un compromiso **del mismo proyecto** que el gasto. Si al editar un gasto se cambia el proyecto, el compromiso debe quitarse o cambiarse por uno del nuevo proyecto (si no, error 400 claro).
2. No se puede ligar un gasto nuevo a un compromiso cerrado. Los gastos que ya estaban ligados se quedan.
3. **Exceso:** al crear un gasto ligado, o al editar uno cambiando su **monto o su compromiso**, se calcula `pagadoDeLosDemás + montoDeEsteGasto` (los demás = los otros gastos ligados, sin contarse a sí mismo). Si rebasa `montoTotal` y no viene `motivoExceso`, error 400 con un mensaje que dice cuánto falta para completar ("Faltan $X para completar el compromiso; si de verdad se paga de más, escribe el motivo"). Si viene el motivo, se guarda. Editar solo la descripción, la fecha u otros datos de un gasto **no** vuelve a revisar el exceso, para no trabar correcciones de dedo. *(Decisión de Claude.)*
4. Editar el `montoTotal` de un compromiso está permitido (ajustes con el dueño). No recalcula nada: la barra se ajusta sola. Si el total nuevo queda **por debajo de lo ya pagado**, se pide un motivo y se agrega a `notas` con la fecha ("2026-11-20: total bajó de $X a $Y — motivo"). Así ningún excedente queda sin explicación. *(Decisión de Claude.)*
5. `DELETE` de un compromiso con gastos ligados responde 400 con el mensaje "Tiene abonos; ciérralo en lugar de borrarlo". Sin gastos ligados, se borra. *(Decisión de Claude.)*
5b. Los gastos que crea el asistente de liquidaciones (cortes) no se ligan solos a compromisos. Hoy ningún abono de terreno pasa por un corte: todos los terrenos están en proyectos sin liquidaciones (VDR, MON2, VDB), y "Dueño del terreno" en los cortes es la parte del dueño por ventas, no una deuda con total fijo. Si algún día hace falta, un gasto de corte se puede ligar después editándolo. *(Decisión de Claude, verificado en producción el 2026-11-16.)*
6. Borrar un gasto ligado no requiere nada especial: la barra baja sola.

### Permisos

| Acción | ADMIN | MANAGER | SOCIO |
|---|---|---|---|
| Ver compromisos y barras de un proyecto | sí | sí | sí, solo de sus proyectos |
| Crear / editar / cerrar / borrar compromisos | sí | no | no |
| Ligar un gasto a un compromiso al capturarlo o editarlo | sí | sí (ya captura gastos) | no |

### API (rutas bajo `/api/v1/expenses`, junto a las de gastos)

- `GET /project/:projectId/compromisos` → lista con `pagado`, `porcentaje`, `falta` (o `excedente`) calculados. Lectura para ADMIN, MANAGER y SOCIO con `soloProyectoDelSocio('params')`.
- `POST /compromisos`, `PUT /compromisos/:id`, `DELETE /compromisos/:id` → solo ADMIN.
- `POST /` y `PUT /:id` de gastos aceptan `compromisoId` y `motivoExceso`.
- `GET /project/:projectId` (lista de gastos) incluye el nombre del compromiso de cada gasto.

### Pantallas

**Gastos (con un proyecto elegido):** arriba de la tabla, una sección "Compromisos" con una barra por compromiso abierto. Los cerrados se muestran plegados.

```
Compromisos de Monarca 2                                [+ Nuevo]  (solo admin)
Tierra Monarca 2 · Dueño del terreno          (cifras de ejemplo)
████████████████████░░░░░  $6,050,000 de $7,500,000 · 81% · faltan $1,450,000
Permisos municipales
█████░░░░░░░░░░░░░░░░░░░░  $120,000 de $600,000 · 20% · faltan $480,000
Lotificación
█████████████████████████▌ $1,020,000 de $1,000,000 · 102% · $20,000 de más
```

- Al dar clic en un compromiso, la tabla de gastos se filtra a sus abonos (y se puede quitar el filtro).
- El socio ve la sección igual, sin el botón ni acciones.

**Formulario de gasto:** debajo de la categoría, un select opcional "Abona a compromiso" con los compromisos abiertos del proyecto del gasto, y un texto de ayuda con lo que falta ("Faltan $1,450,000"). Si el monto rebasa lo que falta, aparece el campo "Motivo del pago de más" y es obligatorio para guardar.

**Tabla de gastos:** el gasto ligado muestra el nombre del compromiso como etiqueta pequeña junto a la descripción.

**Detalle del proyecto:** la misma sección de barras, solo lectura, para que el arquitecto y el socio la vean sin entrar a Gastos.

### Pruebas

- Lógica pura del avance (pagado, porcentaje, falta, excedente; redondeo a centavos; Decimal como texto) con vitest.
- Servicio: mismo proyecto, compromiso cerrado, exceso sin motivo → 400, exceso con motivo → ok, editar un gasto ligado cuenta "los demás" sin contarse a sí mismo, borrar compromiso con abonos → 400.
- Rutas: matriz del socio actualizada (puede leer la lista de compromisos de su proyecto; 403 en todo lo demás, incluido crear).
- Regresión: el Informe y el resumen de gastos dan las mismas cifras antes y después de ligar un gasto.

## Un mismo pago repartido entre proyectos

Cuando un pago se reparte entre proyectos (hoy pasa con "Terreno Monarca 2", que se registra 2/3 en MON2 y 1/3 en VDB), se crea **un compromiso en cada proyecto** con la parte que le toca. Cada barra se llena con los abonos de su proyecto y cada socio ve solo la de su proyecto. No hay compromisos compartidos. *(Decidido por el usuario, 2026-11-16.)*

## Queda a criterio del builder

- Nombres exactos de archivos y componentes, siguiendo los existentes (`expense.service.ts`, `gastos/page.tsx`, `useGastos.ts`).
- Colores de la barra, usando los tokens del proyecto; el excedente en un color de advertencia, no de error.
- Orden de los compromisos (sugerido: abiertos primero, por nombre).
