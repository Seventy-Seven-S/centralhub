import { describe, it, expect, vi, beforeEach } from 'vitest';

// expense.service crea su propio PrismaClient, así que se simula el paquete.
const mocks = vi.hoisted(() => ({
  prisma: {
    project: { findUnique: vi.fn() },
    expenseCategory: { findUnique: vi.fn() },
    compromisoPago: { findUnique: vi.fn() },
    expense: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), aggregate: vi.fn() },
  },
}));
vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn(function () { return mocks.prisma; }) }));

import expenseService from '../expense.service';

const NUEVO = { amount: 150, date: '2026-11-16', projectId: 'p-1', categoryId: 'cat-1', compromisoId: 'c-1' };
const TIERRA = { id: 'c-1', projectId: 'p-1', montoTotal: '1000.00', cerrado: false };
// Gasto ya ligado: $100 de un compromiso de $1,000; los demás abonos suman $900.
const LIGADO = { id: 'g-1', amount: '100.00', projectId: 'p-1', compromisoId: 'c-1', corteId: null, descontarEnCorte: false };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.project.findUnique.mockResolvedValue({ id: 'p-1', sinCortes: true });
  mocks.prisma.expenseCategory.findUnique.mockResolvedValue({ id: 'cat-1' });
  mocks.prisma.compromisoPago.findUnique.mockResolvedValue(TIERRA);
  mocks.prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: '900.00' } });
  mocks.prisma.expense.findUnique.mockResolvedValue(LIGADO);
  mocks.prisma.expense.create.mockImplementation(async ({ data }: any) => data);
  mocks.prisma.expense.update.mockImplementation(async ({ data }: any) => data);
});

describe('crear un gasto que abona a un compromiso', () => {
  it('el compromiso debe ser del mismo proyecto', async () => {
    mocks.prisma.compromisoPago.findUnique.mockResolvedValue({ ...TIERRA, projectId: 'p-otro' });
    await expect(expenseService.createExpense(NUEVO, 'u-1')).rejects.toThrow('El compromiso es de otro proyecto');
  });

  it('un compromiso cerrado ya no recibe abonos', async () => {
    mocks.prisma.compromisoPago.findUnique.mockResolvedValue({ ...TIERRA, cerrado: true });
    await expect(expenseService.createExpense(NUEVO, 'u-1')).rejects.toThrow('El compromiso está cerrado; ya no recibe abonos');
  });

  it('pasarse del total sin motivo se rechaza diciendo cuánto falta', async () => {
    await expect(expenseService.createExpense(NUEVO, 'u-1'))
      .rejects.toThrow('Faltan $100.00 para completar el compromiso; si de verdad se paga de más, escribe el motivo');
    expect(mocks.prisma.expense.create).not.toHaveBeenCalled();
  });

  it('con motivo se guarda junto con el gasto', async () => {
    await expenseService.createExpense({ ...NUEVO, motivoExceso: 'Intereses' }, 'u-1');
    const { data } = mocks.prisma.expense.create.mock.calls[0][0];
    expect(data).toMatchObject({ compromisoId: 'c-1', motivoExceso: 'Intereses' });
  });

  it('un gasto sin compromiso no consulta compromisos', async () => {
    const { compromisoId, ...sinCompromiso } = NUEVO;
    await expenseService.createExpense(sinCompromiso, 'u-1');
    expect(mocks.prisma.compromisoPago.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.expense.create.mock.calls[0][0].data.compromisoId).toBeNull();
  });
});

describe('editar un gasto ligado', () => {
  it('al cambiar su monto, "los demás" no lo incluyen a él', async () => {
    // Si se contara a sí mismo, 900 + 100 + 95 rebasaría los $1,000 y pediría motivo.
    mocks.prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: '900.00' } });
    await expenseService.updateExpense('g-1', { amount: 95 });
    expect(mocks.prisma.expense.aggregate.mock.calls[0][0].where).toEqual({ compromisoId: 'c-1', id: { not: 'g-1' } });
    expect(mocks.prisma.expense.update).toHaveBeenCalled();
  });

  it('corregir solo la descripción de un gasto de un compromiso cerrado y excedido se permite', async () => {
    mocks.prisma.compromisoPago.findUnique.mockResolvedValue({ ...TIERRA, cerrado: true });
    mocks.prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: '5000.00' } });
    await expenseService.updateExpense('g-1', { description: 'Abono de marzo' });
    expect(mocks.prisma.expense.update).toHaveBeenCalled();
  });

  it('quitarle el compromiso siempre se permite y no revisa el total', async () => {
    await expenseService.updateExpense('g-1', { compromisoId: null });
    expect(mocks.prisma.compromisoPago.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.expense.update.mock.calls[0][0].data.compromisoId).toBeNull();
  });

  it('si el abono corregido ya no se pasa, el motivo viejo se borra', async () => {
    mocks.prisma.expense.findUnique.mockResolvedValue({ ...LIGADO, amount: '150.00', motivoExceso: 'Intereses' });
    await expenseService.updateExpense('g-1', { amount: 100 });
    expect(mocks.prisma.expense.update.mock.calls[0][0].data.motivoExceso).toBeNull();
  });

  it('al crear sin pasarse no guarda un motivo aunque venga', async () => {
    mocks.prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: '0' } });
    await expenseService.createExpense({ ...NUEVO, motivoExceso: 'Por si acaso' }, 'u-1');
    expect(mocks.prisma.expense.create.mock.calls[0][0].data.motivoExceso).toBeNull();
  });

  it('ligarlo a un compromiso cerrado se rechaza', async () => {
    mocks.prisma.expense.findUnique.mockResolvedValue({ ...LIGADO, compromisoId: null });
    mocks.prisma.compromisoPago.findUnique.mockResolvedValue({ ...TIERRA, cerrado: true });
    await expect(expenseService.updateExpense('g-1', { compromisoId: 'c-1' }))
      .rejects.toThrow('El compromiso está cerrado; ya no recibe abonos');
  });
});
