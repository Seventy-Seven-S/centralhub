/**
 * Etiqueta de los lotes de un contrato para el recibo, en el mismo formato que
 * el PDF del frontend (formatLotsLabel en frontend/src/lib/utils.ts):
 *   [M5 L-1]                 → "M5 L-1"
 *   [M5 L-1, M5 L-30]        → "M5 L-1, L-30"
 *   [M5 L-1, M3 L-4]         → "M3 L-4 · M5 L-1"
 * Antes el recibo guardaba solo el primer lote y la validación por QR de un
 * cliente con 2 lotes mostraba uno solo.
 */
export function formatLotesLabel(
  lots?: Array<{ lot: { manzana: number; lotNumber: string } }>,
): string | null {
  if (!lots || lots.length === 0) return null;
  const porManzana = new Map<number, string[]>();
  for (const { lot } of lots) {
    if (!porManzana.has(lot.manzana)) porManzana.set(lot.manzana, []);
    porManzana.get(lot.manzana)!.push(lot.lotNumber);
  }
  return [...porManzana.entries()]
    .sort(([a], [b]) => a - b)
    .map(([m, nums]) => `M${m} ${nums.map(n => `L-${n}`).join(', ')}`)
    .join(' · ');
}
