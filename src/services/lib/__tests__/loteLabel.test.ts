import { describe, it, expect } from 'vitest';
import { formatLotesLabel } from '../loteLabel';

const l = (manzana: number, lotNumber: string) => ({ lot: { manzana, lotNumber } });

describe('formatLotesLabel', () => {
  it('un solo lote', () => {
    expect(formatLotesLabel([l(5, '1')])).toBe('M5 L-1');
  });

  it('varios lotes de la misma manzana van juntos', () => {
    expect(formatLotesLabel([l(5, '1'), l(5, '30')])).toBe('M5 L-1, L-30');
  });

  it('lotes de distintas manzanas, ordenadas por manzana', () => {
    expect(formatLotesLabel([l(5, '1'), l(3, '4'), l(5, '30')])).toBe('M3 L-4 · M5 L-1, L-30');
  });

  it('sin lotes devuelve null', () => {
    expect(formatLotesLabel([])).toBeNull();
    expect(formatLotesLabel(undefined)).toBeNull();
  });
});
