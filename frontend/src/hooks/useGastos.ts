import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import type { Avance } from '@/lib/compromisos';

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface ExpenseCategory {
  id:          string;
  name:        string;
  description: string | null;
  _count:      { expenses: number };
}

export interface Expense {
  id:          string;
  amount:      string; // Decimal comes back as string from Prisma
  description: string | null;
  date:        string;
  projectId:   string;
  categoryId:  string;
  descontarEnCorte: boolean;
  corteId:     string | null;
  beneficiario: string | null;
  pagoDevolucionId: string | null;
  compromisoId: string | null;
  motivoExceso: string | null;
  compromiso?: { id: string; nombre: string } | null;
  createdAt:   string;
  project:     { id: string; code: string; name: string };
  category:    { id: string; name: string };
  createdBy:   { id: string; firstName: string; lastName: string };
}

/** Pago con total fijo del proyecto; el avance lo calcula el backend. */
export interface Compromiso extends Avance {
  id:           string;
  projectId:    string;
  nombre:       string;
  montoTotal:   number;
  beneficiario: string | null;
  notas:        string | null;
  cerrado:      boolean;
  abonos:       number;
}

export interface CompromisoDto {
  projectId?:    string;
  nombre?:       string;
  montoTotal?:   number;
  beneficiario?: string | null;
  notas?:        string | null;
  cerrado?:      boolean;
  /** Obligatorio si el total nuevo queda por debajo de lo ya pagado. */
  motivo?:       string | null;
}

export interface ExpenseSummary {
  projectId:   string;
  projectName: string;
  total:       number;
  byCategory:  Array<{ categoryId: string; categoryName: string; total: number; count: number }>;
}

export interface CreateExpenseCategoryDto {
  name:        string;
  description?: string;
}

export interface UpdateExpenseCategoryDto {
  name?:        string;
  description?: string;
}

export interface ExpenseFilters {
  categoryId?: string;
  dateFrom?:   string;
  dateTo?:     string;
}

export interface CreateExpenseDto {
  amount:      number;
  description?: string;
  date:        string;
  projectId:   string;
  categoryId:  string;
  descontarEnCorte?: boolean;
  beneficiario?: string | null;
  compromisoId?: string | null;
  motivoExceso?: string | null;
}

export interface UpdateExpenseDto {
  amount?:      number;
  description?: string;
  date?:        string;
  categoryId?:  string;
  descontarEnCorte?: boolean;
  beneficiario?: string | null;
  compromisoId?: string | null;
  motivoExceso?: string | null;
}

// ── Fetch functions ───────────────────────────────────────────────────────────

async function fetchCategories(): Promise<ExpenseCategory[]> {
  const { data } = await api.get('/expenses/categories');
  return data.data;
}

async function fetchExpensesByProject(projectId: string, filters?: ExpenseFilters): Promise<Expense[]> {
  const params: Record<string, string> = {};
  if (filters?.categoryId) params.categoryId = filters.categoryId;
  if (filters?.dateFrom)   params.dateFrom   = filters.dateFrom;
  if (filters?.dateTo)     params.dateTo     = filters.dateTo;
  const { data } = await api.get(`/expenses/project/${projectId}`, { params });
  return data.data;
}

async function fetchAllExpenses(filters?: ExpenseFilters): Promise<Expense[]> {
  const params: Record<string, string> = {};
  if (filters?.categoryId) params.categoryId = filters.categoryId;
  if (filters?.dateFrom)   params.dateFrom   = filters.dateFrom;
  if (filters?.dateTo)     params.dateTo     = filters.dateTo;
  const { data } = await api.get('/expenses', { params });
  return data.data;
}

async function fetchExpenseSummary(projectId: string): Promise<ExpenseSummary> {
  const { data } = await api.get(`/expenses/project/${projectId}/summary`);
  return data.data;
}

// ── Query hooks ───────────────────────────────────────────────────────────────

export function useExpenseCategories() {
  return useQuery<ExpenseCategory[]>({
    queryKey: ['expense-categories'],
    queryFn:  fetchCategories,
    staleTime: 60_000,
  });
}

/** Sin projectId trae los gastos de TODOS los proyectos visibles. */
export function useExpensesByProject(projectId: string, filters?: ExpenseFilters, enabled = true) {
  return useQuery<Expense[]>({
    enabled,
    queryKey: ['expenses', projectId || 'todos', filters],
    queryFn:  () => (projectId ? fetchExpensesByProject(projectId, filters) : fetchAllExpenses(filters)),
    staleTime: 30_000,
  });
}

export function useExpenseSummary(projectId: string) {
  return useQuery<ExpenseSummary>({
    queryKey: ['expense-summary', projectId],
    queryFn:  () => fetchExpenseSummary(projectId),
    staleTime: 30_000,
    enabled:  !!projectId,
  });
}

export function useCompromisos(projectId: string, enabled = true) {
  return useQuery<Compromiso[]>({
    enabled:  enabled && !!projectId,
    queryKey: ['compromisos', projectId],
    queryFn:  async () => (await api.get(`/expenses/project/${projectId}/compromisos`)).data.data,
    staleTime: 30_000,
  });
}

// ── Mutation hooks ────────────────────────────────────────────────────────────

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateExpenseCategoryDto) =>
      api.post('/expenses/categories', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expense-categories'] });
    },
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateExpenseCategoryDto }) =>
      api.put(`/expenses/categories/${id}`, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expense-categories'] });
    },
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/expenses/categories/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expense-categories'] });
    },
  });
}

export function useCreateExpense(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateExpenseDto) =>
      api.post('/expenses', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses', projectId] });
      qc.invalidateQueries({ queryKey: ['expense-summary', projectId] });
      qc.invalidateQueries({ queryKey: ['compromisos', projectId] });
    },
  });
}

export function useUpdateExpense(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateExpenseDto }) =>
      api.put(`/expenses/${id}`, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses', projectId] });
      qc.invalidateQueries({ queryKey: ['expense-summary', projectId] });
      qc.invalidateQueries({ queryKey: ['compromisos', projectId] });
    },
  });
}

export function useDeleteExpense(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/expenses/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses', projectId] });
      qc.invalidateQueries({ queryKey: ['expense-summary', projectId] });
      qc.invalidateQueries({ queryKey: ['compromisos', projectId] });
    },
  });
}

// Nombres a los que ya se les ha pagado (asesores, etc.), para sugerirlos.
export function useBeneficiarios() {
  return useQuery<string[]>({
    queryKey: ['expense-beneficiarios'],
    queryFn: async () => (await api.get('/expenses/beneficiarios')).data.data,
    staleTime: 5 * 60_000,
  });
}

// ── Compromisos de pago (solo admin) ──────────────────────────────────────────

function useMutacionCompromiso<T>(projectId: string, fn: (v: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['compromisos', projectId] }),
  });
}

export const useCrearCompromiso = (projectId: string) =>
  useMutacionCompromiso(projectId, (dto: CompromisoDto) => api.post('/expenses/compromisos', { ...dto, projectId }));

export const useEditarCompromiso = (projectId: string) =>
  useMutacionCompromiso(projectId, ({ id, dto }: { id: string; dto: CompromisoDto }) => api.put(`/expenses/compromisos/${id}`, dto));

export const useBorrarCompromiso = (projectId: string) =>
  useMutacionCompromiso(projectId, (id: string) => api.delete(`/expenses/compromisos/${id}`));
