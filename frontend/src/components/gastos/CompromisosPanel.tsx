'use client';

// Barras de los compromisos de pago de un proyecto (la tierra, los permisos):
// cuánto se ha abonado de su total. En Gastos el admin los administra y un
// clic filtra la tabla a sus abonos; en el detalle del proyecto es solo lectura.
import { useState } from 'react';
import { Plus, Pencil, Trash2, Lock, Unlock, X, ChevronDown, ChevronUp } from 'lucide-react';
import {
  useCompromisos, useCrearCompromiso, useEditarCompromiso, useBorrarCompromiso,
  type Compromiso,
} from '@/hooks/useGastos';
import { textoDelAvance, pesos, pideMotivoNuevoTotal } from '@/lib/compromisos';
import { InputMoneda } from '@/components/ui/InputMoneda';
import type { ErrorApi } from '@/lib/errorApi';

interface Props {
  projectId: string;
  editable: boolean;
  seleccionado?: string | null;
  onSeleccionar?: (id: string | null) => void;
}

const mensajeDe = (e: unknown, porDefecto: string) =>
  (e as ErrorApi)?.response?.data?.message ?? porDefecto;

function Barra({ c }: { c: Compromiso }) {
  // La barra llena hasta el total; lo pagado de más se pinta aparte, en dorado.
  const base = c.total > 0 ? Math.min(100, (c.pagado / c.total) * 100) : 0;
  const extra = c.excedente > 0 ? Math.min(100, (c.excedente / c.pagado) * 100) : 0;
  const color = c.excedente > 0 ? 'var(--gold)' : c.falta === 0 ? 'var(--success)' : 'var(--accent)';
  return (
    <div className="h-2.5 rounded-full overflow-hidden flex" style={{ backgroundColor: 'var(--bg-tertiary)' }}
         role="progressbar" aria-valuenow={c.porcentaje} aria-valuemin={0} aria-valuemax={100} aria-label={c.nombre}>
      {c.excedente > 0 ? (
        <>
          <div style={{ width: `${100 - extra}%`, backgroundColor: 'var(--accent)' }} />
          <div style={{ width: `${extra}%`, backgroundColor: color }} />
        </>
      ) : (
        <div style={{ width: `${base}%`, backgroundColor: color }} />
      )}
    </div>
  );
}

function Fila({ c, editable, activo, onClick, onEditar }: {
  c: Compromiso; editable: boolean; activo: boolean; onClick?: () => void; onEditar: (c: Compromiso) => void;
}) {
  const projectId = c.projectId;
  const editar = useEditarCompromiso(projectId);
  const borrar = useBorrarCompromiso(projectId);
  const [error, setError] = useState('');
  const accion = async (fn: () => Promise<unknown>) => {
    setError('');
    try { await fn(); } catch (e) { setError(mensajeDe(e, 'No se pudo guardar')); }
  };

  return (
    <div className="rounded-xl px-3 py-2.5 space-y-1.5 transition"
         style={{ backgroundColor: activo ? 'var(--accent-pale)' : 'transparent', opacity: c.cerrado ? 0.7 : 1 }}>
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={onClick} disabled={!onClick}
                className="min-w-0 flex-1 text-left disabled:cursor-default"
                title={onClick ? (activo ? 'Ver todos los gastos' : 'Ver solo sus abonos') : undefined}>
          <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {c.nombre}
            {c.beneficiario && <span className="font-normal" style={{ color: 'var(--text-tertiary)' }}> · {c.beneficiario}</span>}
          </p>
          <p className="text-xs mt-0.5" style={{ color: c.excedente > 0 ? 'var(--gold)' : 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
            {textoDelAvance(c)} · {c.abonos} abono{c.abonos !== 1 ? 's' : ''}
          </p>
        </button>
        {editable && (
          <div className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={() => onEditar(c)} title="Editar" className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)]" style={{ color: 'var(--text-secondary)' }}>
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button type="button" title={c.cerrado ? 'Reabrir' : 'Cerrar: ya no recibe abonos'}
                    onClick={() => accion(() => editar.mutateAsync({ id: c.id, dto: { cerrado: !c.cerrado } }))}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)]" style={{ color: 'var(--text-secondary)' }}>
              {c.cerrado ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            </button>
            {c.abonos === 0 && (
              <button type="button" title="Borrar" onClick={() => accion(() => borrar.mutateAsync(c.id))}
                      className="p-1.5 rounded-lg hover:bg-[var(--danger-pale)]" style={{ color: 'var(--danger)' }}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
      <Barra c={c} />
      {error && <p className="text-xs" style={{ color: 'var(--danger)' }}>{error}</p>}
    </div>
  );
}

function CompromisoModal({ projectId, compromiso, onClose }: { projectId: string; compromiso: Compromiso | null; onClose: () => void }) {
  const crear = useCrearCompromiso(projectId);
  const editar = useEditarCompromiso(projectId);
  const [form, setForm] = useState({
    nombre: compromiso?.nombre ?? '',
    montoTotal: compromiso ? String(compromiso.montoTotal) : '',
    beneficiario: compromiso?.beneficiario ?? '',
    notas: compromiso?.notas ?? '',
    motivo: '',
  });
  const [error, setError] = useState('');
  const total = Number(form.montoTotal);
  // Bajar el total por debajo de lo ya pagado deja un excedente: se pide por qué.
  const pideMotivo = !!compromiso && pideMotivoNuevoTotal({ actual: compromiso.montoTotal, nuevo: total, pagado: compromiso.pagado });
  const pendiente = crear.isPending || editar.isPending;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.nombre.trim()) return setError('Escribe el nombre del compromiso');
    if (!(total > 0)) return setError('El total debe ser mayor a cero');
    if (pideMotivo && !form.motivo.trim()) return setError('Escribe por qué el total queda por debajo de lo ya pagado');
    const dto = { nombre: form.nombre, montoTotal: total, beneficiario: form.beneficiario || null, notas: form.notas || null };
    try {
      if (compromiso) await editar.mutateAsync({ id: compromiso.id, dto: { ...dto, ...(pideMotivo && { motivo: form.motivo }) } });
      else await crear.mutateAsync(dto);
      onClose();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo guardar el compromiso'));
    }
  }

  const input = 'w-full px-3 py-2 text-sm rounded-xl outline-none focus:ring-2 focus:ring-yellow-400/50';
  const estilo = { border: '1px solid var(--border)', backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' };
  const etiqueta = 'block text-xs font-medium mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="rounded-2xl shadow-xl w-full max-w-md" style={{ backgroundColor: 'var(--surface)' }}>
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
          <h3 className="font-semibold" style={{ color: 'var(--text-primary)' }}>{compromiso ? 'Editar compromiso' : 'Nuevo compromiso'}</h3>
          <button onClick={onClose} className="p-1 rounded-lg" style={{ color: 'var(--text-tertiary)' }}><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={guardar} className="px-6 py-5 space-y-4">
          <div>
            <label htmlFor="compromiso-nombre" className={etiqueta} style={{ color: 'var(--text-secondary)' }}>Nombre</label>
            <input id="compromiso-nombre" value={form.nombre} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))}
                   placeholder="Tierra, permisos municipales…" className={input} style={estilo} />
          </div>
          <div>
            <label htmlFor="compromiso-total" className={etiqueta} style={{ color: 'var(--text-secondary)' }}>Total pactado (MXN)</label>
            <InputMoneda id="compromiso-total" valor={form.montoTotal} onValorChange={v => setForm(f => ({ ...f, montoTotal: v }))}
                         placeholder="0.00" className={input} style={estilo} />
            {compromiso && (
              <p className="text-xs mt-1" style={{ color: 'var(--text-tertiary)' }}>Ya se han abonado {pesos(compromiso.pagado)}</p>
            )}
          </div>
          {pideMotivo && (
            <div>
              <label htmlFor="compromiso-motivo" className={etiqueta} style={{ color: 'var(--gold)' }}>Motivo: el total queda por debajo de lo ya pagado</label>
              <input id="compromiso-motivo" value={form.motivo} onChange={e => setForm(f => ({ ...f, motivo: e.target.value }))}
                     className={input} style={estilo} />
            </div>
          )}
          <div>
            <label htmlFor="compromiso-beneficiario" className={etiqueta} style={{ color: 'var(--text-secondary)' }}>A quién se le paga (opcional)</label>
            <input id="compromiso-beneficiario" value={form.beneficiario} onChange={e => setForm(f => ({ ...f, beneficiario: e.target.value }))}
                   className={input} style={estilo} />
          </div>
          <div>
            <label htmlFor="compromiso-notas" className={etiqueta} style={{ color: 'var(--text-secondary)' }}>Notas (opcional)</label>
            <textarea id="compromiso-notas" rows={2} value={form.notas} onChange={e => setForm(f => ({ ...f, notas: e.target.value }))}
                      className={`${input} resize-none`} style={estilo} />
          </div>
          {error && <p className="text-xs px-3 py-2 rounded-lg" style={{ color: 'var(--danger)', backgroundColor: 'var(--danger-pale)' }}>{error}</p>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-medium"
                    style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)', backgroundColor: 'var(--surface)' }}>Cancelar</button>
            <button type="submit" disabled={pendiente} className="flex-1 px-4 py-2.5 rounded-xl text-sm font-medium text-white disabled:opacity-60"
                    style={{ backgroundColor: 'var(--accent)' }}>{pendiente ? 'Guardando…' : compromiso ? 'Guardar cambios' : 'Crear compromiso'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CompromisosPanel({ projectId, editable, seleccionado = null, onSeleccionar }: Props) {
  const { data: compromisos = [] } = useCompromisos(projectId);
  const [modal, setModal] = useState<{ abierto: boolean; compromiso: Compromiso | null }>({ abierto: false, compromiso: null });
  const [verCerrados, setVerCerrados] = useState(false);

  // Sin compromisos solo se dibuja para quien puede crear el primero.
  if (compromisos.length === 0 && !editable) return null;

  const abiertos = compromisos.filter(c => !c.cerrado);
  const cerrados = compromisos.filter(c => c.cerrado);
  const fila = (c: Compromiso) => (
    <Fila key={c.id} c={c} editable={editable} activo={seleccionado === c.id}
          onClick={onSeleccionar ? () => onSeleccionar(seleccionado === c.id ? null : c.id) : undefined}
          onEditar={x => setModal({ abierto: true, compromiso: x })} />
  );

  return (
    <div className="rounded-2xl p-4 space-y-2" style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>Compromisos de pago</p>
        {editable && (
          <button type="button" onClick={() => setModal({ abierto: true, compromiso: null })}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium"
                  style={{ backgroundColor: 'var(--accent-pale)', color: 'var(--accent)' }}>
            <Plus className="w-3.5 h-3.5" /> Nuevo compromiso
          </button>
        )}
      </div>

      {compromisos.length === 0 ? (
        <p className="text-xs py-2" style={{ color: 'var(--text-tertiary)' }}>
          Registra aquí pagos con total fijo (la tierra, los permisos) para ver cuánto se ha abonado.
        </p>
      ) : (
        <div className="space-y-1">{abiertos.map(fila)}</div>
      )}

      {cerrados.length > 0 && (
        <div>
          <button type="button" onClick={() => setVerCerrados(v => !v)} className="flex items-center gap-1 text-xs py-1"
                  style={{ color: 'var(--text-tertiary)' }}>
            {verCerrados ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />} Cerrados ({cerrados.length})
          </button>
          {verCerrados && <div className="space-y-1">{cerrados.map(fila)}</div>}
        </div>
      )}

      {modal.abierto && (
        <CompromisoModal projectId={projectId} compromiso={modal.compromiso} onClose={() => setModal({ abierto: false, compromiso: null })} />
      )}
    </div>
  );
}
