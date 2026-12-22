import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import { adminLimiter } from '../../middleware/security.js';
import authRoutes from './auth.js';
import dashboardRoutes from './dashboard.js';
import projectRoutes from './projects.js';
import leadRoutes from './leads.js';
import buyerRoutes from './buyers.js';
import contentRoutes from './content.js';
import teamRoutes from './team.js';

const router = Router();

router.use(adminLimiter);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.use('/auth', authRoutes);

// Tout ce qui suit exige une connexion
router.use(requireAuth);
router.use('/dashboard', requirePermission('dashboard'), dashboardRoutes);
router.use('/projects', projectRoutes); // droits vérifiés route par route (projets, lots, chantiers)
router.use('/leads', requirePermission('leads'), leadRoutes);
router.use('/buyers', requirePermission('buyers'), buyerRoutes);
router.use('/', contentRoutes);
router.use('/', teamRoutes);

export default router;
