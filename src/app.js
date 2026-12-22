import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { sanitize, publicLimiter } from './middleware/security.js';
import { notFound, errorHandler } from './middleware/errors.js';
import publicRoutes, { sitemap } from './routes/public.js';
import adminRoutes from './routes/admin/index.js';
import buyerRoutes from './routes/buyer.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render est derrière un proxy

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin(origin, cb) {
      // Sans origine : appels serveur à serveur, robots du sitemap, outils de test
      if (!origin || env.corsOrigins.includes(origin.replace(/\/+$/, ''))) return cb(null, true);
      return cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }));
  app.use(compression());
  app.use(express.json({ limit: '300kb' }));
  app.use(express.urlencoded({ extended: false, limit: '300kb' }));
  app.use(sanitize);

  app.get('/', (_req, res) => res.json({ name: 'API Lasarre Immo', status: 'ok' }));
  app.get('/api/health', (_req, res) => {
    const db = mongoose.connection.readyState === 1 ? 'ok' : 'indisponible';
    res.status(db === 'ok' ? 200 : 503).json({ status: db === 'ok' ? 'ok' : 'degrade', database: db, time: new Date().toISOString() });
  });
  app.get('/sitemap.xml', sitemap);

  app.use('/api/public', publicLimiter, publicRoutes);
  app.use('/api/buyer', buyerRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
