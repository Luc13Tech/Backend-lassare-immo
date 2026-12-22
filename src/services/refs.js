import { Counter } from '../models/System.js';

// Références automatiques : demandes LA-D-000001, acquéreurs LA-A-0001
const KINDS = { lead: { prefix: 'LA-D', pad: 6 }, buyer: { prefix: 'LA-A', pad: 4 } };

export async function nextRef(kind) {
  const k = KINDS[kind];
  if (!k) throw new Error(`Type de référence inconnu : ${kind}`);
  const counter = await Counter.findOneAndUpdate({ _id: kind }, { $inc: { seq: 1 } }, { returnDocument: 'after', upsert: true });
  return `${k.prefix}-${String(counter.seq).padStart(k.pad, '0')}`;
}
