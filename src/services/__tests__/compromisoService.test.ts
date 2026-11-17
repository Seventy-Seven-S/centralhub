import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    project: { findUnique: vi.fn() },
    compromisoPago: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    expense: { aggregate: vi.fn(), count: vi.fn() },
  },
}));
vi.mock('../../config/database', () => ({ prisma: mocks.prisma }));

import { listarDelProyecto, crearCompromiso, editarCompromiso, borrarCompromiso } from '../compromiso.service';

const hoy = new Date().toISOString().slice(0, 10);
const TIERRA = { id: 'c-1', projectId: 'p-1', nombre: 'Tierra', montoTotal: '1000000.00', beneficiario: null, notas: null, cerrado: false };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.project.findUnique.mockResolvedValue({ id: 'p-1' });
  mocks.prisma.compromisoPago.findUnique.mockResolvedValue(TIERRA);
  mocks.prisma.compromisoPago.update.mockImplementation(async ({ data }: any) => ({ ...TIERRA, ...data }));
  mocks.prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: '600000.00' } });
});

describe('listarDelProyecto', () => {
  it('suma los abonos de cada compromiso (Decimal como texto) y deja los cerrados al final', async () => {
    mocks.prisma.compromisoPago.findMany.mockResolvedValue([
      { ...TIERRA, id: 'c-cerrado', nombre: 'Anterior', cerrado: true, abonos: [{ amount: '50.00' }] },
      { ...TIERRA, abonos: [{ amount: '400000.00' }, { amount: '200000.00' }] },
    ]);
    const r = await listarDelProyecto('p-1');
    expect(r.map(c => c.id)).toEqual(['c-1', 'c-cerrado']);
    expect(r[0]).toMatchObject({ montoTotal: 1000000, pagado: 600000, porcentaje: 60, falta: 400000, abonos: 2 });
  });
});

describe('crearCompromiso', () => {
  it('rechaza un total en cero', async () => {
    await expect(crearCompromiso({ projectId: 'p-1', nombre: 'Tierra', montoTotal: 0 }, 'u-1')).rejects.toThrow();
    expect(mocks.prisma.compromisoPago.create).not.toHaveBeenCalled();
  });

  it('rechaza un nombre vacío', async () => {
    await expect(crearCompromiso({ projectId: 'p-1', nombre: '  ', montoTotal: 10 }, 'u-1')).rejects.toThrow();
  });
});

describe('editarCompromiso', () => {
  it('bajar el total por debajo de lo pagado sin motivo se rechaza', async () => {
    await expect(editarCompromiso('c-1', { montoTotal: 500000 }))
      .rejects.toThrow('Ya se pagaron $600,000.00; para dejar el total en $500,000.00 escribe el motivo');
    expect(mocks.prisma.compromisoPago.update).not.toHaveBeenCalled();
  });

  it('con motivo se guarda y queda anotado en las notas con la fecha', async () => {
    await editarCompromiso('c-1', { montoTotal: 500000, motivo: 'Descuento del dueño' });
    const { data } = mocks.prisma.compromisoPago.update.mock.calls[0][0];
    expect(data.montoTotal).toBe(500000);
    expect(data.notas.startsWith(`${hoy}: total bajó de $1,000,000.00 a $500,000.00 — Descuento del dueño`)).toBe(true);
  });

  it('editar solo el nombre de un compromiso ya excedido no pide motivo ni anota nada', async () => {
    mocks.prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: '1020000.00' } });
    await editarCompromiso('c-1', { nombre: 'Tierra norte', montoTotal: 1000000 });
    const { data } = mocks.prisma.compromisoPago.update.mock.calls[0][0];
    expect(data.nombre).toBe('Tierra norte');
    expect(data.notas).toBeNull();
  });

  it('subir el total aunque siga por debajo de lo pagado no pide motivo', async () => {
    mocks.prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: '1020000.00' } });
    await editarCompromiso('c-1', { montoTotal: 1010000 });
    expect(mocks.prisma.compromisoPago.update.mock.calls[0][0].data.montoTotal).toBe(1010000);
  });

  it('subir el total no pide motivo', async () => {
    await editarCompromiso('c-1', { montoTotal: 1200000 });
    expect(mocks.prisma.compromisoPago.update.mock.calls[0][0].data.montoTotal).toBe(1200000);
  });
});

describe('borrarCompromiso', () => {
  it('con abonos no se borra: se pide cerrarlo', async () => {
    mocks.prisma.expense.count.mockResolvedValue(1);
    await expect(borrarCompromiso('c-1')).rejects.toThrow('Tiene abonos; ciérralo en lugar de borrarlo');
    expect(mocks.prisma.compromisoPago.delete).not.toHaveBeenCalled();
  });

  it('sin abonos se borra', async () => {
    mocks.prisma.expense.count.mockResolvedValue(0);
    await borrarCompromiso('c-1');
    expect(mocks.prisma.compromisoPago.delete).toHaveBeenCalledWith({ where: { id: 'c-1' } });
  });
});
