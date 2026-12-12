// Lantern Vault hand-in program (Node 22, standard library only).
// Copies game/ and screenshots/ next to this file into the output
// directory and writes dossier.json there with the kit's buildDossier,
// so the dossier is byte for byte the one the scorer rebuilds.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function copyTree(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ beside main.ts`);
  cpSync(from, join(outDir, name), { recursive: true });
}

mkdirSync(outDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
const shots = readdirSync(join(outDir, 'screenshots')).filter((n) => /\.(png|jpe?g)$/i.test(n));
console.log(
  `Lantern Vault: game, ${shots.length} screenshots and dossier.json written to ${outDir}`,
);
