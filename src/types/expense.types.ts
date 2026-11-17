export interface CreateExpenseCategoryDto {
  name: string;
  description?: string;
}

export interface UpdateExpenseCategoryDto {
  name?: string;
  description?: string;
}

export interface CreateExpenseDto {
  amount: number;
  description?: string;
  date: string; // ISO date string
  projectId: string;
  categoryId: string;
  descontarEnCorte?: boolean;
  beneficiario?: string | null;
  /** Compromiso de pago al que abona este gasto (opcional). */
  compromisoId?: string | null;
  /** Obligatorio solo si el abono hace que se pague más que el total. */
  motivoExceso?: string | null;
}

export interface UpdateExpenseDto {
  amount?: number;
  description?: string;
  date?: string;
  categoryId?: string;
  descontarEnCorte?: boolean;
  beneficiario?: string | null;
  compromisoId?: string | null;
  motivoExceso?: string | null;
}

export interface ExpenseFilters {
  projectId?: string;
  categoryId?: string;
  dateFrom?: string;
  dateTo?: string;
}
