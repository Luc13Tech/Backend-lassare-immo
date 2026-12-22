import { Router } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.js';
import { asyncHandler, HttpError } from '../../utils/http.js';
import { validate } from '../../middleware/validate.js';
import { loginLimiter } from '../../middleware/security.js';
import { requireAuth, signToken, permissionsFor } from '../../middleware/auth.js';
import { audit } from '../../services/audit.js';

const router = Router();
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 30;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(160),
  password: z.string().min(1).max(200),
});

router.post('/login', loginLimiter, validate(loginSchema), asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash +failedAttempts +lockUntil');
  const fail = () => new HttpError(401, 'E-mail ou mot de passe incorrect');
  if (!user || !user.active) throw fail();
  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new HttpError(423, `Compte bloqué après plusieurs essais. Réessayez dans ${LOCK_MINUTES} minutes.`);
  }
  const ok = await user.checkPassword(password);
  if (!ok) {
    user.failedAttempts = (user.failedAttempts || 0) + 1;
    if (user.failedAttempts >= MAX_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60000);
      user.failedAttempts = 0;
      await user.save();
      req.user = user;
      await audit(req, 'connexion_bloquee', 'User', user._id, `${MAX_ATTEMPTS} tentatives échouées`);
      throw new HttpError(423, `Compte bloqué après ${MAX_ATTEMPTS} essais. Réessayez dans ${LOCK_MINUTES} minutes.`);
    }
    await user.save();
    throw fail();
  }
  user.failedAttempts = 0;
  user.lockUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  req.user = user;
  await audit(req, 'connexion', 'User', user._id);
  res.json({ token: signToken(user), user: user.toSafe(), permissions: permissionsFor(user) });
}));

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user.toSafe(), permissions: permissionsFor(req.user) });
});

// Déconnexion de tous les appareils : invalide toutes les sessions en cours
router.post('/logout-all', requireAuth, asyncHandler(async (req, res) => {
  req.user.tokenVersion += 1;
  await req.user.save();
  await audit(req, 'deconnexion_globale', 'User', req.user._id);
  res.json({ ok: true });
}));

const pwdSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10, '10 caractères minimum').max(200),
});

router.post('/password', requireAuth, validate(pwdSchema), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await user.checkPassword(req.body.currentPassword))) throw new HttpError(400, 'Mot de passe actuel incorrect');
  await user.setPassword(req.body.newPassword);
  await user.save();
  await audit(req, 'mot_de_passe_modifie', 'User', user._id);
  res.json({ token: signToken(user), user: user.toSafe() });
}));

export default router;
