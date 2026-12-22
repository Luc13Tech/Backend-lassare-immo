import { Router } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.js';
import { AuditLog } from '../../models/System.js';
import { ROLES } from '../../data/constants.js';
import { asyncHandler, HttpError, assertId, paging } from '../../utils/http.js';
import { validate } from '../../middleware/validate.js';
import { requirePermission } from '../../middleware/auth.js';
import { audit } from '../../services/audit.js';

const router = Router();

// ================= Équipe (super-administrateur uniquement) =================
router.get('/users', requirePermission('users'), asyncHandler(async (_req, res) => {
  const users = await User.find().sort({ createdAt: 1 });
  res.json({ users: users.map((u) => u.toSafe()), roles: ROLES });
}));

const createUser = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(160),
  role: z.enum(ROLES),
  password: z.string().min(10, '10 caractères minimum').max(200),
});

router.post('/users', requirePermission('users'), validate(createUser), asyncHandler(async (req, res) => {
  if (await User.exists({ email: req.body.email })) throw new HttpError(409, 'Cet e-mail est déjà utilisé');
  const user = new User({ name: req.body.name, email: req.body.email, role: req.body.role });
  await user.setPassword(req.body.password);
  await user.save();
  await audit(req, 'membre_ajoute', 'User', user._id, `${user.name} · ${user.role}`);
  res.status(201).json({ user: user.toSafe() });
}));

const updateUser = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  password: z.string().min(10).max(200).optional(),
});

router.put('/users/:id', requirePermission('users'), validate(updateUser), asyncHandler(async (req, res) => {
  const user = await User.findById(assertId(req.params.id));
  if (!user) throw new HttpError(404, 'Membre introuvable');
  const demoting = user.role === 'superadmin' && ((req.body.role && req.body.role !== 'superadmin') || req.body.active === false);
  if (demoting && (await User.countDocuments({ role: 'superadmin', active: true })) <= 1) {
    throw new HttpError(400, 'Il doit toujours rester au moins un super-administrateur actif');
  }
  const { password, ...rest } = req.body;
  user.set(rest);
  if (password) await user.setPassword(password);
  if (rest.active === false || rest.role) user.tokenVersion += 1; // ferme ses sessions en cours
  await user.save();
  await audit(req, 'membre_modifie', 'User', user._id, `${user.name} · ${user.role} · ${user.active ? 'actif' : 'suspendu'}`);
  res.json({ user: user.toSafe() });
}));

// ================= Journal d'activité =================
router.get('/audit', requirePermission('audit'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query, { defaultLimit: 50, maxLimit: 200 });
  const q = {};
  if (req.query.user) q.user = assertId(req.query.user);
  const [items, total] = await Promise.all([
    AuditLog.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(q),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
}));

export default router;
