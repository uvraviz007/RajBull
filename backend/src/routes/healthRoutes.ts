import { Router } from 'express';
import { getHealthStatus, getReadinessStatus } from '../controllers/healthController.js';

const healthRoutes = Router();

healthRoutes.get('/', getHealthStatus);
healthRoutes.get('/ready', getReadinessStatus);

export default healthRoutes;
