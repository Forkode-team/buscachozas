// Después de update.py: el recuento de la web (security-freshness-check.ts) sobre los mismos CSV
// tiene que coincidir con la huella nueva. Si no, la verificación diaria marcaría «revisado»
// apenas se publique, así que no se publica.  Uso: npx tsx model/verify.ts
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import huella from '../src/lib/security-model-huella.json';
import model from '../src/lib/security-model.json';
import { compare, recount } from '../src/lib/security-freshness-check';

const dir = join(__dirname, '.cache', 'oij');
const years = Object.keys(huella.archivos).map(Number);
const texts = years.map((y) => {
  const file = join(dir, `oij_${y}.csv`);
  if (!existsSync(file)) throw new Error(`Falta ${file}: corré primero model/update.py`);
  return new TextDecoder('windows-1252').decode(readFileSync(file));
});
const r = compare(recount(texts), []);
const problems: string[] = [];
if (huella.version !== model.version) problems.push(`versiones distintas: ${huella.version} / ${model.version}`);
if (r.cambios.length) problems.push(`${r.cambios.length} conteos distintos, p. ej. ${JSON.stringify(r.cambios[0])}`);
if (r.nacional.length) problems.push(`totales nacionales distintos: ${JSON.stringify(r.nacional)}`);
if (r.ultimoMesCompleto && r.ultimoMesCompleto < huella.ventana.hasta) problems.push('la ventana va más allá de los datos');
if (problems.length) {
  console.error('VERIFICACIÓN FALLIDA:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log(`OK: ${Object.keys(huella.n).length * 6} conteos y ${Object.keys(huella.nacional).length} totales coinciden (ventana hasta ${huella.ventana.hasta}).`);
