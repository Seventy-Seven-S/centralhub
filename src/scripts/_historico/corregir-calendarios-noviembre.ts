// Contratos que reportaron las secretarias (2-nov-2026), corregidos con la
// misma edición que usa la pantalla "Editar datos del contrato": rehace el
// calendario, reaplica los pagos confirmados, recalcula saldo y mora, y deja
// el cambio en la bitácora con su motivo.
//
//  - F170, E009, D113: la mensualidad capturada no es lo financiado entre el
//    plazo redondeado al peso de arriba (dedazos: 4,334 por 4,344, etc.).
//  - H040: las primeras 10 cuotas esperaban $4,170 en vez de $4,167.
//  - D069, D088, D023 y A028: el ajuste de mensualidades del 9-sep armó sus
//    fechas con la hora local de la laptop; del pago 30 en adelante el
//    calendario repetía y se saltaba meses. El código ya está corregido; aquí
//    solo se rearman con sus mismos datos.
//  - D030: el enganche decía $54,500 porque el pago #009 de $4,500 (12-ago-2024)
//    se capturó como enganche y era una mensualidad. Enganche $50,000 a 48 meses.
//    Ese pago se reclasifica a mensualidad antes de rearmar.
//
//   npx tsx src/scripts/_historico/corregir-calendarios-noviembre.ts            (dry-run)
//   npx tsx src/scripts/_historico/corregir-calendarios-noviembre.ts --aplicar
import { PrismaClient } from '@prisma/client';
import { editarDatosDelContrato, EntradaEdicion } from '../../services/contratoEdicion.service';

const prisma = new PrismaClient();
const aplicar = process.argv.includes('--aplicar');
const $ = (n: number | null) => `$${(n ?? 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PAGO_D030 = 'f7753594-53c2-4254-8682-71900c24b037'; // JSA4-PAY-D030-009, $4,500, 12-ago-2024

interface Caso { codigo: string; edicion: Omit<EntradaEdicion, 'motivo'>; motivo: string; forzar?: boolean }

const CASOS: Caso[] = [
  { codigo: 'F170', edicion: { installmentAmount: 4344 }, motivo: 'Mensualidad capturada $4,334; lo correcto es $260,600 / 60 = $4,344 (reporte de las secretarias, 2-nov-2026)' },
  { codigo: 'E009', edicion: { installmentAmount: 21677 }, motivo: 'Mensualidad capturada $21,667; lo correcto es $1,820,808 / 84 = $21,677 (reporte de las secretarias, 2-nov-2026)' },
  { codigo: 'D113', edicion: { installmentAmount: 8334 }, motivo: 'Mensualidad capturada $8,337; lo correcto es $400,000 / 48 = $8,334 (reporte de las secretarias, 2-nov-2026)' },
  { codigo: 'H040', edicion: {}, forzar: true, motivo: 'Las primeras 10 cuotas esperaban $4,170 en vez de la mensualidad de $4,167 (reporte de las secretarias, 2-nov-2026)' },
  { codigo: 'D069', edicion: {}, forzar: true, motivo: 'Meses repetidos desde la cuota 30 (fechas armadas con hora local el 9-sep); se rearma con sus mismos datos' },
  { codigo: 'D088', edicion: {}, forzar: true, motivo: 'Meses repetidos desde la cuota 30 (fechas armadas con hora local el 9-sep); se rearma con sus mismos datos' },
  { codigo: 'D023', edicion: {}, forzar: true, motivo: 'Meses repetidos desde la cuota 30 (fechas armadas con hora local el 9-sep); se rearma con sus mismos datos' },
  { codigo: 'A028', edicion: {}, forzar: true, motivo: 'Meses repetidos en el calendario (fechas armadas con hora local el 9-sep); se rearma con sus mismos datos' },
  { codigo: 'D030', edicion: { downPayment: 50000, installmentCount: 48 }, motivo: 'Enganche de $50,000 a 48 meses: el pago #009 de $4,500 se había capturado como enganche y era mensualidad (reporte de las secretarias, 2-nov-2026)' },
];

async function main() {
  console.log(aplicar ? '=== APLICANDO ===\n' : '=== DRY-RUN (nada se escribe) ===\n');
  const admin = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN', status: 'ACTIVE' }, orderBy: { createdAt: 'asc' }, select: { id: true } });

  for (const caso of CASOS) {
    const c = await prisma.contract.findFirst({ where: { codigoLegado: caso.codigo }, select: { id: true, installmentAmount: true, installmentCount: true, downPayment: true } });
    if (!c) { console.log(`${caso.codigo}: no existe`); continue; }

    if (caso.codigo === 'D030') {
      const pago = await prisma.payment.findUnique({ where: { id: PAGO_D030 }, select: { contractId: true, paymentType: true, amount: true } });
      if (!pago || pago.contractId !== c.id) throw new Error('D030: el pago #009 no está o no es de D030');
      if (pago.paymentType === 'DOWN_PAYMENT') {
        console.log(`D030  pago #009 ${$(pago.amount)}: enganche -> mensualidad`);
        if (!aplicar) {
          // El dry-run no puede ver el cambio de tipo sin escribirlo: sus cifras saldrían
          // con $4,500 de más en el saldo. Se ensaya en la base local.
          console.log('      (el resultado de D030 se ensaya en la base local; aquí no se simula)\n');
          continue;
        }
        await prisma.payment.update({
          where: { id: PAGO_D030 },
          data: { paymentType: 'INSTALLMENT', notes: 'Reclasificado de enganche a mensualidad (2-nov-2026): el enganche pactado es $50,000.' },
        });
      }
    }

    const r = await editarDatosDelContrato(c.id, { ...caso.edicion, motivo: caso.motivo }, admin.id, { dryRun: !aplicar, forzarRecalculo: caso.forzar });
    const cambios = r.cambios.map(x => `${x.campo} ${x.valorAnterior} -> ${x.valorNuevo}`).join(', ') || 'solo rearmar calendario';
    console.log(`${caso.codigo.padEnd(5)} ${cambios}`);
    console.log(`      saldo ${$(r.balanceAntes)} -> ${$(r.balanceDespues)} · meses de atraso ${r.moraAntes} -> ${r.moraDespues} · ${r.cuotasGeneradas} cuotas\n`);
  }

  // Después de aplicar no debe quedar ningún calendario con dos cuotas en el mismo mes.
  // fecha_vencimiento se guarda en UTC sin zona: se agrupa tal cual. Convertirla
  // con AT TIME ZONE la pasaba a la hora de la sesión y, en una laptop en
  // México, recorría al día anterior las que caen a medianoche.
  const repetidos = await prisma.$queryRaw<Array<{ n: bigint }>>`
    SELECT count(DISTINCT contract_id) AS n FROM (
      SELECT contract_id FROM cuotas GROUP BY contract_id, to_char(fecha_vencimiento, 'YYYY-MM') HAVING count(*) > 1
    ) x`;
  console.log(`Contratos con meses repetidos en su calendario: ${repetidos[0].n}`);
  if (!aplicar) console.log('\n(dry-run: vuelve a correr con --aplicar para escribir)');
}

main().catch(e => { console.error('❌', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
