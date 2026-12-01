import express, { Router } from 'express';
import { receiveRazorpayWebhook } from '../controllers/webhook.controller.js';

const webhookRoutes = Router();

webhookRoutes.post(
  '/razorpay',
  express.raw({ type: 'application/json', limit: '256kb' }),
  receiveRazorpayWebhook,
);

export default webhookRoutes;
