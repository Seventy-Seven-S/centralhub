// src/services/expense.service.ts
import { PrismaClient } from '@prisma/client';
import { whereGastoVisible } from './lib/proyectosOcultos';
import { revisarAbono } from './lib/compromisos';
import { round2 } from '../utils/money';
import {
  CreateExpenseCategoryDto,
  UpdateExpenseCategoryDto,
  CreateExpenseDto,
  UpdateExpenseDto,
  ExpenseFilters,
} from '../types/expense.types';

const prisma = new PrismaClient();

const INCLUDE_COMPROMISO = { compromiso: { select: { id: true, nombre: true } } } as const;

export class ExpenseService {

  // ── Categories ──────────────────────────────────────────────────────────────

  async createCategory(data: CreateExpenseCategoryDto, userId: string) {
    return prisma.expenseCategory.create({
      data: {
        name:        data.name,
        description: data.description,
        createdById: userId,
      },
    });
  }

  async getAllCategories() {
    return prisma.expenseCategory.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { expenses: true } },
      },
    });
  }

  async updateCategory(id: string, data: UpdateExpenseCategoryDto) {
    const category = await prisma.expenseCategory.findUnique({ where: { id } });
    if (!category) throw new Error('Categoría no encontrada');

    return prisma.expenseCategory.update({
      where: { id },
      data: {
        ...(data.name        !== undefined && { name:        data.name }),
        ...(data.description !== undefined && { description: data.description }),
      },
    });
  }

  async deleteCategory(id: string) {
    const category = await prisma.expenseCategory.findUnique({
      where: { id },
      include: { _count: { select: { expenses: true } } },
    });
    if (!category) throw new Error('Categoría no encontrada');
    if (category._count.expenses > 0) {
      throw new Error(
        `No se puede eliminar: la categoría tiene ${category._count.expenses} gasto(s) asociado(s)`
      );
    }

    return prisma.expenseCategory.delete({ where: { id } });
  }

  // ── Expenses ─────────────────────────────────────────────────────────────────

  async createExpense(data: CreateExpenseDto, userId: string) {
    const project = await prisma.project.findUnique({ where: { id: data.projectId } });
    if (!project) throw new Error('Proyecto no encontrado');

    const category = await prisma.expenseCategory.findUnique({ where: { id: data.categoryId } });
    if (!category) throw new Error('Categoría no encontrada');

    const compromisoId = data.compromisoId || null;
    const excede = compromisoId
      ? await this.revisarLigaAlCompromiso({ projectId: data.projectId, monto: Number(data.amount) }, compromisoId, data.motivoExceso)
      : false;

    return prisma.expense.create({
      data: {
        amount:      data.amount,
        description: data.description,
        date:        new Date(data.date),
        projectId:   data.projectId,
        categoryId:  data.categoryId,
        // En un proyecto sin cortes no hay corte que lo descuente.
        descontarEnCorte: data.descontarEnCorte === true && !project.sinCortes,
        beneficiario: data.beneficiario?.trim() || null,
        compromisoId,
        // El motivo solo se guarda si de verdad se pagó de más.
        motivoExceso: excede ? data.motivoExceso!.trim() : null,
        createdById: userId,
      },
      include: {
        project:  { select: { id: true, code: true, name: true } },
        category: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Gastos de TODOS los proyectos visibles. Sirve para ver el desglose por
   * categoría del negocio completo, no de uno solo.
   *
   * Excluye los proyectos ocultos (Betania se cobra con el sistema viejo): si
   * se colaran aquí, el total del negocio no cuadraría con ninguna otra
   * pantalla, que sí los excluyen.
   */
  async getExpensesAll(filters: ExpenseFilters) {
    const where: any = { ...whereGastoVisible() };
    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.dateFrom || filters.dateTo) {
      where.date = {};
      if (filters.dateFrom) where.date.gte = new Date(filters.dateFrom);
      if (filters.dateTo)   where.date.lte = new Date(filters.dateTo);
    }
    return prisma.expense.findMany({
      where,
      include: {
        project:   { select: { id: true, code: true, name: true } },
        category:  { select: { id: true, name: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { date: 'desc' },
    });
  }

  async getExpensesByProject(projectId: string, filters: ExpenseFilters) {
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new Error('Proyecto no encontrado');

    const where: any = { projectId };
    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.dateFrom || filters.dateTo) {
      where.date = {};
      if (filters.dateFrom) where.date.gte = new Date(filters.dateFrom);
      if (filters.dateTo)   where.date.lte = new Date(filters.dateTo);
    }

    return prisma.expense.findMany({
      where,
      include: {
        project:   { select: { id: true, code: true, name: true } },
        category:  { select: { id: true, name: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        ...INCLUDE_COMPROMISO,
      },
      orderBy: { date: 'desc' },
    });
  }

  async getExpenseById(id: string) {
    const expense = await prisma.expense.findUnique({
      where: { id },
      include: {
        project:   { select: { id: true, code: true, name: true } },
        category:  { select: { id: true, name: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        ...INCLUDE_COMPROMISO,
      },
    });
    if (!expense) throw new Error('Gasto no encontrado');
    return expense;
  }

  async updateExpense(id: string, data: UpdateExpenseDto) {
    const expense = await prisma.expense.findUnique({ where: { id } });
    if (!expense) throw new Error('Gasto no encontrado');

    // Ya liquidado: su monto y su casilla forman parte de un corte firmado.
    const cambiaMonto = data.amount !== undefined && Number(data.amount) !== Number(expense.amount);
    if (data.descontarEnCorte === true) {
      const project = await prisma.project.findUnique({ where: { id: expense.projectId }, select: { sinCortes: true } });
      if (project?.sinCortes) throw new Error('Este proyecto no maneja cortes');
    }
    const cambiaCasilla = data.descontarEnCorte !== undefined && data.descontarEnCorte !== expense.descontarEnCorte;
    if (expense.corteId && (cambiaMonto || cambiaCasilla)) {
      throw new Error('Este gasto ya se descontó en un corte; su monto no se puede cambiar');
    }

    if (data.categoryId) {
      const category = await prisma.expenseCategory.findUnique({ where: { id: data.categoryId } });
      if (!category) throw new Error('Categoría no encontrada');
    }

    // El compromiso y su total solo se revisan si cambia lo que abona: el
    // monto o el compromiso. Corregir una fecha o una descripción no debe
    // pedir un motivo, aunque el compromiso ya esté cerrado o excedido.
    const compromisoId = data.compromisoId !== undefined ? data.compromisoId || null : expense.compromisoId;
    const cambiaCompromiso = compromisoId !== expense.compromisoId;
    let excede: boolean | null = null; // null: no se revisó, el motivo se queda como está
    if (compromisoId && (cambiaMonto || cambiaCompromiso)) {
      excede = await this.revisarLigaAlCompromiso(
        { id: expense.id, projectId: expense.projectId, monto: Number(data.amount ?? expense.amount), compromisoAnterior: expense.compromisoId },
        compromisoId,
        data.motivoExceso,
      );
    }

    return prisma.expense.update({
      where: { id },
      data: {
        ...(data.amount      !== undefined && { amount:      data.amount }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.date        !== undefined && { date:        new Date(data.date) }),
        ...(data.categoryId  !== undefined && { categoryId:  data.categoryId }),
        ...(data.descontarEnCorte !== undefined && { descontarEnCorte: data.descontarEnCorte === true }),
        ...(data.beneficiario !== undefined && { beneficiario: data.beneficiario?.trim() || null }),
        ...(cambiaCompromiso && { compromisoId }),
        // Sin compromiso, o si ya no se pasa del total, el motivo viejo sobra.
        ...(!compromisoId ? (cambiaCompromiso && { motivoExceso: null })
          : excede !== null && { motivoExceso: excede ? data.motivoExceso!.trim() : null }),
      },
      include: {
        project:  { select: { id: true, code: true, name: true } },
        category: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Un abono solo puede ir a un compromiso de su mismo proyecto, que siga
   * abierto (si es nuevo para este gasto) y, si rebasa el total, con motivo.
   * "Los demás" excluye al propio gasto: al editarlo no se cuenta dos veces.
   * Devuelve si el abono se pasa del total (y por lo tanto trae motivo).
   */
  private async revisarLigaAlCompromiso(
    gasto: { id?: string; projectId: string; monto: number; compromisoAnterior?: string | null },
    compromisoId: string,
    motivo?: string | null,
  ): Promise<boolean> {
    const compromiso = await prisma.compromisoPago.findUnique({ where: { id: compromisoId } });
    if (!compromiso) throw new Error('Compromiso no encontrado');
    if (compromiso.projectId !== gasto.projectId) throw new Error('El compromiso es de otro proyecto');
    if (compromiso.cerrado && gasto.compromisoAnterior !== compromisoId) {
      throw new Error('El compromiso está cerrado; ya no recibe abonos');
    }
    const suma = await prisma.expense.aggregate({
      where: { compromisoId, ...(gasto.id && { id: { not: gasto.id } }) },
      _sum: { amount: true },
    });
    const pagadoDeLosDemas = round2(Number(suma._sum.amount ?? 0));
    const error = revisarAbono({ montoTotal: compromiso.montoTotal.toString(), pagadoDeLosDemas, monto: gasto.monto, motivo });
    if (error) throw new Error(error);
    // ¿Se pasa del total? Entonces trae motivo (si no, revisarAbono ya falló).
    return round2(pagadoDeLosDemas + gasto.monto) > round2(Number(compromiso.montoTotal));
  }

  /** Nombres a los que ya se les ha pagado, los más frecuentes primero (para sugerirlos al capturar). */
  async getBeneficiarios() {
    const filas = await prisma.expense.groupBy({
      by: ['beneficiario'], where: { beneficiario: { not: null } }, _count: true,
      orderBy: { _count: { beneficiario: 'desc' } }, take: 200,
    });
    return filas.map(f => f.beneficiario as string);
  }

  async deleteExpense(id: string) {
    const expense = await prisma.expense.findUnique({ where: { id } });
    if (!expense) throw new Error('Gasto no encontrado');
    return prisma.expense.delete({ where: { id } });
  }

  async getSummaryByProject(projectId: string) {
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new Error('Proyecto no encontrado');

    const expenses = await prisma.expense.findMany({
      where: { projectId },
      include: { category: { select: { id: true, name: true } } },
    });

    const byCategory = new Map<string, { categoryId: string; categoryName: string; total: number; count: number }>();
    let grandTotal = 0;

    for (const e of expenses) {
      const key = e.categoryId;
      const prev = byCategory.get(key) ?? { categoryId: e.category.id, categoryName: e.category.name, total: 0, count: 0 };
      const amount = Number(e.amount);
      byCategory.set(key, { ...prev, total: prev.total + amount, count: prev.count + 1 });
      grandTotal += amount;
    }

    return {
      projectId,
      projectName: project.name,
      total: grandTotal,
      byCategory: Array.from(byCategory.values()).sort((a, b) => b.total - a.total),
    };
  }
}

export default new ExpenseService();
