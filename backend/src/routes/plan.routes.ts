import { Router } from 'express';
import {
  getPlanBySlug,
  getPlanOperatingSystems,
  listPlans,
} from '../controllers/plan.controller.js';

const planRoutes = Router();

planRoutes.get('/', listPlans);
planRoutes.get('/:slug', getPlanBySlug);
planRoutes.get('/:slug/operating-systems', getPlanOperatingSystems);

export default planRoutes;
