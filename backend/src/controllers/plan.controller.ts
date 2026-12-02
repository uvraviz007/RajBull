import type { Request, Response } from 'express';
import {
  getPublicPlanBySlug,
  getPublicPlanOperatingSystems,
  listPublicOperatingSystems,
  listPublicPlans,
} from '../services/plan.service.js';
import {
  planSlugParamSchema,
  publicPlanQuerySchema,
} from '../validators/plan.validator.js';

export async function listOperatingSystems(
  _req: Request,
  res: Response,
): Promise<void> {
  const operatingSystems = await listPublicOperatingSystems();

  res.setHeader('Cache-Control', 'no-cache');
  res.status(200).json({
    success: true,
    message: 'Operating systems retrieved successfully',
    data: { operatingSystems },
  });
}

export async function listPlans(req: Request, res: Response): Promise<void> {
  const filters = publicPlanQuerySchema.parse(req.query);
  const result = await listPublicPlans(filters);

  res.setHeader('Cache-Control', 'no-cache');
  res.status(200).json({
    success: true,
    message: 'VPS plans retrieved successfully',
    data: result,
  });
}

export async function getPlanBySlug(req: Request, res: Response): Promise<void> {
  const { slug } = planSlugParamSchema.parse(req.params);
  const plan = await getPublicPlanBySlug(slug);

  res.setHeader('Cache-Control', 'no-cache');
  res.status(200).json({
    success: true,
    message: 'VPS plan retrieved successfully',
    data: { plan },
  });
}

export async function getPlanOperatingSystems(req: Request, res: Response): Promise<void> {
  const { slug } = planSlugParamSchema.parse(req.params);
  const operatingSystems = await getPublicPlanOperatingSystems(slug);

  res.setHeader('Cache-Control', 'no-cache');
  res.status(200).json({
    success: true,
    message: 'Compatible operating systems retrieved successfully',
    data: { operatingSystems },
  });
}
