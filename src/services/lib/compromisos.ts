/**
 * Compromisos de pago: pagos con total fijo de un proyecto (la tierra, la
 * lotificación, los permisos) que se van cubriendo con abonos. Cada abono es
 * un gasto normal ligado al compromiso; aquí solo se calcula el avance y se
 * deciden las dos reglas de "pagar de más".
 *
 * Lógica pura: Prisma entrega los Decimal como texto, así que todo monto pasa
 * por Number() antes de sumarse.
 */
import { round2 } from '../../utils/money';

export interface Avance {
  total: number;
  pagado: number;
  /** Entero; pasa de 100 cuando se pagó de más. */
  porcentaje: number;
  falta: number;
  excedente: number;
}

const pesos = (n: number) =>
  `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const conMotivo = (motivo?: string | null) => !!motivo && motivo.trim().length > 0;

export function avanceDelCompromiso(montoTotal: number | string, abonos: Array<number | string>): Avance {
  const total = round2(Number(montoTotal));
  const pagado = round2(abonos.reduce<number>((a, x) => a + Number(x), 0));
  return {
    total,
    pagado,
    porcentaje: total > 0 ? Math.round((pagado / total) * 100) : 0,
    falta: round2(Math.max(0, total - pagado)),
    excedente: round2(Math.max(0, pagado - total)),
  };
}

/** Un abono que rebasa el total se permite solo con motivo. Devuelve el error, o null si procede. */
export function revisarAbono(a: {
  montoTotal: number | string;
  pagadoDeLosDemas: number;
  monto: number;
  motivo?: string | null;
}): string | null {
  const total = round2(Number(a.montoTotal));
  const despues = round2(a.pagadoDeLosDemas + Number(a.monto));
  if (despues <= total || conMotivo(a.motivo)) return null;
  const falta = round2(Math.max(0, total - a.pagadoDeLosDemas));
  return `Faltan ${pesos(falta)} para completar el compromiso; si de verdad se paga de más, escribe el motivo`;
}

/** Bajar el total por debajo de lo ya pagado deja un excedente: también pide motivo. */
export function revisarNuevoTotal(a: { nuevoTotal: number; pagado: number; motivo?: string | null }): string | null {
  if (round2(a.nuevoTotal) >= round2(a.pagado) || conMotivo(a.motivo)) return null;
  return `Ya se pagaron ${pesos(a.pagado)}; para dejar el total en ${pesos(a.nuevoTotal)} escribe el motivo`;
}
