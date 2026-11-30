import type { Request, Response } from 'express';
import { AppError } from '../utils/AppError.js';
import {
  createAdminPlan,
  getAdminPlanById,
  listAdminOperatingSystems,
  listAdminPlans,
  updateAdminPlan,
  updateAdminPlanStatus,
} from '../services/plan.service.js';
import {
  adminCreatePlanSchema,
  adminPlanQuerySchema,
  adminUpdatePlanSchema,
  adminUpdatePlanStatusSchema,
  planIdParamSchema,
} from '../validators/plan.validator.js';

function getActorUserId(req: Request): string {
  if (!req.auth?.userId) {
    throw new AppError('Authentication required', 401, 'AUTH_REQUIRED');
  }
  return req.auth.userId;
}

export async function getAdminPlans(req: Request, res: Response): Promise<void> {
  const filters = adminPlanQuerySchema.parse(req.query);
  const result = await listAdminPlans(filters);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin VPS plans retrieved successfully',
    data: result,
  });
}

export async function getAdminPlanDetail(req: Request, res: Response): Promise<void> {
  const { id } = planIdParamSchema.parse(req.params);
  const plan = await getAdminPlanById(id);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Admin VPS plan retrieved successfully',
    data: { plan },
  });
}

export async function createPlanAsOwner(req: Request, res: Response): Promise<void> {
  const input = adminCreatePlanSchema.parse(req.body);
  const plan = await createAdminPlan(input, getActorUserId(req), req.ip);

  res.status(201).json({
    success: true,
    message: 'VPS plan created successfully',
    data: { plan },
  });
}

export async function updatePlanAsOwner(req: Request, res: Response): Promise<void> {
  const { id } = planIdParamSchema.parse(req.params);
  const input = adminUpdatePlanSchema.parse(req.body);
  const plan = await updateAdminPlan(id, input, getActorUserId(req), req.ip);

  res.status(200).json({
    success: true,
    message: 'VPS plan updated successfully',
    data: { plan },
  });
}

export async function updatePlanStatusAsOwner(req: Request, res: Response): Promise<void> {
  const { id } = planIdParamSchema.parse(req.params);
  const input = adminUpdatePlanStatusSchema.parse(req.body);
  const plan = await updateAdminPlanStatus(id, input, getActorUserId(req), req.ip);

  res.status(200).json({
    success: true,
    message: 'VPS plan status updated successfully',
    data: { plan },
  });
}

export async function getAdminOperatingSystems(_req: Request, res: Response): Promise<void> {
  const operatingSystems = await listAdminOperatingSystems();

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Operating systems retrieved successfully',
    data: { operatingSystems },
  });
}
