import { describe, it, expect } from 'vitest';
import { etiquetaLote } from './etiquetaLote';

describe('etiquetaLote', () => {
  it('un lote → "Lote"', () => {
    expect(etiquetaLote('M5 L-1')).toBe('Lote');
  });
  it('varios lotes de la misma manzana → "Lotes"', () => {
    expect(etiquetaLote('M5 L-1, L-30')).toBe('Lotes');
  });
  it('lotes de distintas manzanas → "Lotes"', () => {
    expect(etiquetaLote('M3 L-4 · M5 L-1')).toBe('Lotes');
  });
});
