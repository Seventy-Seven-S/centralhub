// src/controllers/compromiso.controller.ts
// Los errores de negocio salen del servicio como ApiError (400/404) y los
// responde el errorHandler, igual que en el informe.
import { Request, Response } from 'express';
import { asyncHandler } from '../middlewares/errorHandler';
import { listarDelProyecto, crearCompromiso, editarCompromiso, borrarCompromiso } from '../services/compromiso.service';

// GET /api/v1/expenses/project/:projectId/compromisos
export const listar = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await listarDelProyecto(req.params.projectId) });
});

// POST /api/v1/expenses/compromisos
export const crear = asyncHandler(async (req: Request, res: Response) => {
  const { projectId, nombre, montoTotal, beneficiario, notas } = req.body ?? {};
  const data = await crearCompromiso({ projectId, nombre, montoTotal, beneficiario, notas }, req.user!.userId);
  res.status(201).json({ success: true, message: 'Compromiso creado', data });
});

// PUT /api/v1/expenses/compromisos/:id
export const editar = asyncHandler(async (req: Request, res: Response) => {
  const { nombre, montoTotal, beneficiario, notas, cerrado, motivo } = req.body ?? {};
  const data = await editarCompromiso(req.params.id, { nombre, montoTotal, beneficiario, notas, cerrado, motivo });
  res.json({ success: true, message: 'Compromiso actualizado', data });
});

// DELETE /api/v1/expenses/compromisos/:id
export const borrar = asyncHandler(async (req: Request, res: Response) => {
  await borrarCompromiso(req.params.id);
  res.json({ success: true, message: 'Compromiso borrado' });
});
