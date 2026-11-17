import { describe, it, expect } from 'vitest';
import { avanceDelCompromiso, revisarAbono, revisarNuevoTotal } from '../compromisos';

describe('avanceDelCompromiso', () => {
  it('suma los abonos y dice cuánto falta', () => {
    expect(avanceDelCompromiso(1000000, [400000, 200000]))
      .toEqual({ total: 1000000, pagado: 600000, porcentaje: 60, falta: 400000, excedente: 0 });
  });

  it('acepta montos como texto (Prisma entrega Decimal así) sin concatenarlos', () => {
    expect(avanceDelCompromiso('1000000.00', ['400000.00', '200000.00']))
      .toEqual({ total: 1000000, pagado: 600000, porcentaje: 60, falta: 400000, excedente: 0 });
  });

  it('pagado de más: falta en cero y el excedente aparte', () => {
    expect(avanceDelCompromiso(1000000, [1020000]))
      .toEqual({ total: 1000000, pagado: 1020000, porcentaje: 102, falta: 0, excedente: 20000 });
  });

  it('sin abonos todavía', () => {
    expect(avanceDelCompromiso(5000, []))
      .toEqual({ total: 5000, pagado: 0, porcentaje: 0, falta: 5000, excedente: 0 });
  });

  it('redondea a centavos', () => {
    expect(avanceDelCompromiso(1, [0.1, 0.2]).pagado).toBe(0.3);
  });
});

describe('revisarAbono', () => {
  it('completar el total exacto no pide motivo', () => {
    expect(revisarAbono({ montoTotal: 1000, pagadoDeLosDemas: 900, monto: 100 })).toBeNull();
  });

  it('pasarse sin motivo dice cuánto falta', () => {
    expect(revisarAbono({ montoTotal: 1000, pagadoDeLosDemas: 900, monto: 150 }))
      .toBe('Faltan $100.00 para completar el compromiso; si de verdad se paga de más, escribe el motivo');
  });

  it('un motivo en blanco no cuenta', () => {
    expect(revisarAbono({ montoTotal: 1000, pagadoDeLosDemas: 900, monto: 150, motivo: '  ' })).not.toBeNull();
  });

  it('pasarse con motivo se permite', () => {
    expect(revisarAbono({ montoTotal: 1000, pagadoDeLosDemas: 900, monto: 150, motivo: 'Intereses' })).toBeNull();
  });

  it('acepta el total como texto', () => {
    expect(revisarAbono({ montoTotal: '1000.00', pagadoDeLosDemas: 900, monto: 100 })).toBeNull();
  });
});

describe('revisarNuevoTotal', () => {
  it('bajar el total por debajo de lo pagado pide motivo', () => {
    expect(revisarNuevoTotal({ nuevoTotal: 500, pagado: 600 }))
      .toBe('Ya se pagaron $600.00; para dejar el total en $500.00 escribe el motivo');
  });

  it('con motivo se permite', () => {
    expect(revisarNuevoTotal({ nuevoTotal: 500, pagado: 600, motivo: 'Descuento del dueño' })).toBeNull();
  });

  it('dejarlo igual a lo pagado no pide motivo', () => {
    expect(revisarNuevoTotal({ nuevoTotal: 600, pagado: 600 })).toBeNull();
  });
});
