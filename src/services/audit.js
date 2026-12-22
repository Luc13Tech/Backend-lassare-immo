import { AuditLog } from '../models/System.js';

export async function audit(req, action, entity, entityId, details = '') {
  try {
    await AuditLog.create({
      user: req.user?._id,
      userName: req.user?.name || 'Système',
      action,
      entity,
      entityId: entityId ? String(entityId) : undefined,
      details: String(details).slice(0, 500),
      ip: req.ip,
    });
  } catch (err) {
    console.warn('Journal non enregistré :', err.message);
  }
}
