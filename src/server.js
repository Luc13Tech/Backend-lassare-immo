import { env, assertEnv } from './config/env.js';
import { connectDb } from './config/db.js';
import { seed } from './services/seed.js';
import { createApp } from './app.js';

assertEnv();

async function start() {
  await connectDb();
  await seed();
  const app = createApp();
  app.listen(env.port, () => console.log(`API Lasarre Immo en ligne sur le port ${env.port}`));
}

start().catch((err) => {
  console.error('Démarrage impossible :', err.message);
  process.exit(1);
});

process.on('unhandledRejection', (err) => console.error('Erreur non gérée :', err));
