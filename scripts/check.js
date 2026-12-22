// Vérifie la syntaxe de tous les fichiers et le chargement des modules (sans base de données).
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  }
})('src');

for (const f of files) execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
const { createApp } = await import('../src/app.js');
createApp();
console.log(`OK : ${files.length} fichiers vérifiés, application chargée.`);
