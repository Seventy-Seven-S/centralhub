/**
 * "Lote" o "Lotes" según el texto guardado en el recibo: varios lotes vienen
 * separados por coma (misma manzana) o por "·" (distintas manzanas).
 */
export function etiquetaLote(lote: string): 'Lote' | 'Lotes' {
  return /[,·]/.test(lote) ? 'Lotes' : 'Lote';
}
