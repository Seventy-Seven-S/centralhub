// Textos de la barra de un compromiso de pago. El avance lo calcula el
// backend (services/lib/compromisos.ts); aquí solo se escribe para leerse.

export interface Avance {
  total: number;
  pagado: number;
  porcentaje: number;
  falta: number;
  excedente: number;
}

/** Pesos sin centavos cuando son redondos: "$1,450,000" o "$333.50". */
export function pesos(n: number): string {
  const centavos = Math.round(n * 100) % 100 !== 0;
  return `$${n.toLocaleString('es-MX', { minimumFractionDigits: centavos ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function textoDelAvance(a: Avance): string {
  const cola = a.excedente > 0 ? `${pesos(a.excedente)} de más`
    : a.falta > 0 ? `faltan ${pesos(a.falta)}`
    : 'completo';
  return `${pesos(a.pagado)} de ${pesos(a.total)} · ${a.porcentaje}% · ${cola}`;
}

/** Un abono de `monto` rebasa el compromiso si es mayor a lo que falta. */
export function rebasa(falta: number, monto: number): boolean {
  return Math.round(monto * 100) > Math.round(falta * 100);
}

/**
 * Al editar un compromiso, el motivo se pide solo si el total BAJA y queda por
 * debajo de lo ya pagado. El formulario manda el total aunque solo se corrija
 * el nombre: un compromiso ya excedido no debe pedir motivo por eso.
 */
export function pideMotivoNuevoTotal(a: { actual: number; nuevo: number; pagado: number }): boolean {
  return a.nuevo > 0 && a.nuevo < a.actual && a.nuevo < a.pagado;
}
