import { describe, it, expect } from 'vitest';
import { textoDelAvance, rebasa, pideMotivoNuevoTotal } from './compromisos';

describe('textoDelAvance', () => {
  it('en curso: pagado, total, porcentaje y lo que falta', () => {
    expect(textoDelAvance({ total: 7500000, pagado: 6050000, porcentaje: 81, falta: 1450000, excedente: 0 }))
      .toBe('$6,050,000 de $7,500,000 · 81% · faltan $1,450,000');
  });

  it('pagado de más: dice cuánto se pasó', () => {
    expect(textoDelAvance({ total: 1000000, pagado: 1020000, porcentaje: 102, falta: 0, excedente: 20000 }))
      .toBe('$1,020,000 de $1,000,000 · 102% · $20,000 de más');
  });

  it('completo exacto: ya no dice "faltan $0"', () => {
    expect(textoDelAvance({ total: 1000, pagado: 1000, porcentaje: 100, falta: 0, excedente: 0 }))
      .toBe('$1,000 de $1,000 · 100% · completo');
  });

  it('con centavos los muestra', () => {
    expect(textoDelAvance({ total: 1000, pagado: 333.5, porcentaje: 33, falta: 666.5, excedente: 0 }))
      .toBe('$333.50 de $1,000 · 33% · faltan $666.50');
  });
});

describe('rebasa', () => {
  it('pagar más de lo que falta rebasa', () => expect(rebasa(100, 150)).toBe(true));
  it('pagar justo lo que falta no rebasa', () => expect(rebasa(100, 100)).toBe(false));
});

describe('pideMotivoNuevoTotal', () => {
  it('bajar el total por debajo de lo pagado lo pide', () =>
    expect(pideMotivoNuevoTotal({ actual: 1000, nuevo: 500, pagado: 600 })).toBe(true));
  it('dejar el mismo total en un compromiso excedido no lo pide', () =>
    expect(pideMotivoNuevoTotal({ actual: 1000, nuevo: 1000, pagado: 1020 })).toBe(false));
  it('subir el total aunque siga por debajo de lo pagado no lo pide', () =>
    expect(pideMotivoNuevoTotal({ actual: 1000, nuevo: 1010, pagado: 1020 })).toBe(false));
  it('bajarlo sin quedar por debajo de lo pagado no lo pide', () =>
    expect(pideMotivoNuevoTotal({ actual: 1000, nuevo: 800, pagado: 600 })).toBe(false));
});
