import { describe, it, expect } from 'vitest';
import expenseRouter from '../expense.routes';
import { authenticate } from '../../middlewares/auth';

// El authorize de gastos va con router.use, así que cubre TODAS las rutas del
// router (lectura y escritura). Se prueba el middleware real tal como quedó
// cableado, no una copia.
function middlewaresDelRouter() {
  return (expenseRouter as any).stack.filter((l: any) => !l.route).map((l: any) => l.handle);
}

function pasa(role: string) {
  const [, autorizar] = middlewaresDelRouter();
  let nextCalled = false;
  try {
    autorizar({ user: { role, userId: 'u-1' } } as any, {} as any, () => { nextCalled = true; });
    return nextCalled;
  } catch (err: any) {
    if (err.statusCode === 403) return false;
    throw err;
  }
}

describe('expense.routes — solo ADMIN y MANAGER', () => {
  it('primero autentica; las únicas rutas antes del authorize general son las lecturas del socio', () => {
    const stack = (expenseRouter as any).stack;
    expect(stack[0].handle).toBe(authenticate);
    const general = stack.findIndex((l: any, i: number) => i > 0 && !l.route);
    const antes = stack.slice(1, general).map((l: any) => `${Object.keys(l.route.methods)[0].toUpperCase()} ${l.route.path}`);
    expect(antes).toEqual(['GET /categories', 'GET /project/:projectId/summary', 'GET /project/:projectId', 'GET /project/:projectId/compromisos']);
    expect(stack.slice(general + 1).every((l: any) => l.route)).toBe(true);
  });

  it('ADMIN y MANAGER pasan (las secretarias capturan y corrigen gastos a diario)', () => {
    expect(pasa('ADMIN')).toBe(true);
    expect(pasa('MANAGER')).toBe(true);
  });

  it('AGENT → 403: no tiene ninguna pantalla de gastos', () => {
    expect(pasa('AGENT')).toBe(false);
  });

  it('CLIENT u otro rol → 403', () => {
    expect(pasa('CLIENT')).toBe(false);
    expect(pasa('VIEWER')).toBe(false);
  });
});

describe('expense.routes — compromisos de pago', () => {
  // El authorize propio de cada ruta (el general deja pasar a MANAGER).
  function pasaEnRuta(metodo: string, ruta: string, role: string) {
    const capa = (expenseRouter as any).stack.find((l: any) => l.route?.path === ruta && l.route.methods[metodo]);
    expect(capa, `${metodo} ${ruta} existe`).toBeTruthy();
    const autorizar = capa.route.stack[0].handle;
    let nextCalled = false;
    try {
      autorizar({ user: { role, userId: 'u-1' } } as any, {} as any, () => { nextCalled = true; });
      return nextCalled;
    } catch (err: any) {
      if (err.statusCode === 403) return false;
      throw err;
    }
  }

  it('crear, editar y borrar compromisos es solo del ADMIN; el MANAGER recibe 403', () => {
    for (const [m, r] of [['post', '/compromisos'], ['put', '/compromisos/:id'], ['delete', '/compromisos/:id']]) {
      expect(pasaEnRuta(m, r, 'ADMIN')).toBe(true);
      expect(pasaEnRuta(m, r, 'MANAGER')).toBe(false);
    }
  });

  it('las rutas de compromisos van antes de "/:id" (si no, Express las toma por un gasto)', () => {
    const rutas = (expenseRouter as any).stack.filter((l: any) => l.route).map((l: any) => `${Object.keys(l.route.methods)[0]} ${l.route.path}`);
    expect(rutas.indexOf('put /compromisos/:id')).toBeLessThan(rutas.indexOf('put /:id'));
    expect(rutas.indexOf('delete /compromisos/:id')).toBeLessThan(rutas.indexOf('delete /:id'));
  });
});
