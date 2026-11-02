import { describe, it, expect } from 'vitest';
import { unirNombres, titularesDelContrato } from './copropietarios';

const p = (firstName: string, lastName: string) => ({ firstName, lastName });

describe('copropietarios', () => {
  it('un solo titular → su nombre', () => {
    expect(titularesDelContrato(p('Melissa', 'Cepeda Rosas'))).toBe('Melissa Cepeda Rosas');
  });
  it('titular y un copropietario (V469)', () => {
    expect(titularesDelContrato(p('Melissa', 'Cepeda Rosas'), [p('Servando', 'Purata Cruz')]))
      .toBe('Melissa Cepeda Rosas y Servando Purata Cruz');
  });
  it('tres o más: comas y "y" al final', () => {
    expect(unirNombres([p('Ana', 'A'), p('Luis', 'B'), p('Eva', 'C')])).toBe('Ana A, Luis B y Eva C');
  });
  it('sin nadie → vacío', () => {
    expect(unirNombres([])).toBe('');
    expect(titularesDelContrato(null, [])).toBe('');
  });
});
