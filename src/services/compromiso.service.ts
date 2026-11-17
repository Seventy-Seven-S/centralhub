// Compromisos de pago de un proyecto: pagos con total fijo que se cubren con
// abonos (gastos ligados). Los crea y ajusta solo el admin; los leen también
// el encargado y el socio de ese proyecto. El avance nunca se guarda: se
// calcula sumando los gastos ligados.
import { prisma } from '../config/database';
import { ApiError } from '../middlewares/errorHandler';
import { round2 } from '../utils/money';
import { Avance, avanceDelCompromiso, revisarNuevoTotal } from './lib/compromisos';

export interface CompromisoConAvance extends Avance {
  id: string;
  projectId: string;
  nombre: string;
  montoTotal: number;
  beneficiario: string | null;
  notas: string | null;
  cerrado: boolean;
  /** Cuántos gastos lo abonan. */
  abonos: number;
}

const pesos = (n: number) =>
  `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const texto = (s?: string | null) => (s?.trim() ? s.trim() : null);

export async function listarDelProyecto(projectId: string): Promise<CompromisoConAvance[]> {
  const filas = await prisma.compromisoPago.findMany({
    where: { projectId },
    include: { abonos: { select: { amount: true } } },
    orderBy: { nombre: 'asc' },
  });
  return filas
    .map(c => ({
      id: c.id, projectId: c.projectId, nombre: c.nombre, montoTotal: Number(c.montoTotal),
      beneficiario: c.beneficiario, notas: c.notas, cerrado: c.cerrado, abonos: c.abonos.length,
      ...avanceDelCompromiso(c.montoTotal.toString(), c.abonos.map(a => a.amount.toString())),
    }))
    // Abiertos primero; sort es estable, así que cada grupo conserva el orden por nombre.
    .sort((a, b) => Number(a.cerrado) - Number(b.cerrado));
}

export async function crearCompromiso(
  d: { projectId: string; nombre: string; montoTotal: number; beneficiario?: string | null; notas?: string | null },
  userId: string,
) {
  const nombre = texto(d.nombre);
  if (!nombre) throw new ApiError(400, 'Escribe el nombre del compromiso');
  const montoTotal = round2(Number(d.montoTotal));
  if (!(montoTotal > 0)) throw new ApiError(400, 'El total del compromiso debe ser mayor a cero');
  const proyecto = await prisma.project.findUnique({ where: { id: d.projectId }, select: { id: true } });
  if (!proyecto) throw new ApiError(404, 'Proyecto no encontrado');

  return prisma.compromisoPago.create({
    data: { projectId: d.projectId, nombre, montoTotal, beneficiario: texto(d.beneficiario), notas: texto(d.notas), createdById: userId },
  });
}

export async function editarCompromiso(
  id: string,
  d: { nombre?: string; montoTotal?: number; beneficiario?: string | null; notas?: string | null; cerrado?: boolean; motivo?: string | null },
) {
  const actual = await prisma.compromisoPago.findUnique({ where: { id } });
  if (!actual) throw new ApiError(404, 'Compromiso no encontrado');

  let notas = d.notas !== undefined ? texto(d.notas) : actual.notas;
  let montoTotal: number | undefined;
  if (d.montoTotal !== undefined) {
    montoTotal = round2(Number(d.montoTotal));
    if (!(montoTotal > 0)) throw new ApiError(400, 'El total del compromiso debe ser mayor a cero');
    // Solo cuenta si el total BAJA: el formulario manda el total aunque solo
    // se corrija el nombre, y un compromiso ya excedido no debe pedir motivo
    // ni anotar "bajó de $X a $X" por eso.
    const baja = montoTotal < round2(Number(actual.montoTotal));
    const suma = baja ? await prisma.expense.aggregate({ where: { compromisoId: id }, _sum: { amount: true } }) : null;
    const pagado = round2(Number(suma?._sum.amount ?? 0));
    const error = baja ? revisarNuevoTotal({ nuevoTotal: montoTotal, pagado, motivo: d.motivo }) : null;
    if (error) throw new ApiError(400, error);
    // Un excedente nunca queda sin explicación: el motivo se anota con la fecha.
    if (baja && montoTotal < pagado) {
      const linea = `${new Date().toISOString().slice(0, 10)}: total bajó de ${pesos(Number(actual.montoTotal))} a ${pesos(montoTotal)} — ${d.motivo!.trim()}`;
      notas = [linea, notas].filter(Boolean).join('\n');
    }
  }

  let nombre: string | undefined;
  if (d.nombre !== undefined) {
    nombre = texto(d.nombre) ?? undefined;
    if (!nombre) throw new ApiError(400, 'Escribe el nombre del compromiso');
  }

  return prisma.compromisoPago.update({
    where: { id },
    data: {
      ...(nombre !== undefined && { nombre }),
      ...(montoTotal !== undefined && { montoTotal }),
      ...(d.beneficiario !== undefined && { beneficiario: texto(d.beneficiario) }),
      ...(d.cerrado !== undefined && { cerrado: d.cerrado === true }),
      notas,
    },
  });
}

export async function borrarCompromiso(id: string) {
  const actual = await prisma.compromisoPago.findUnique({ where: { id }, select: { id: true } });
  if (!actual) throw new ApiError(404, 'Compromiso no encontrado');
  const abonos = await prisma.expense.count({ where: { compromisoId: id } });
  if (abonos > 0) throw new ApiError(400, 'Tiene abonos; ciérralo en lugar de borrarlo');
  return prisma.compromisoPago.delete({ where: { id } });
}
