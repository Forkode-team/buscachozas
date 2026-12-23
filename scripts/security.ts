import { config } from 'dotenv';
import { syncSecurityColumns } from '../src/lib/security-store';
import { MODEL_META, securityPayload } from '../src/lib/security-model';

/**
 * --assess : reads [{zona_exacta, canton}] as JSON on stdin and prints the same
 *            payload as POST /api/security, computed with the model in this repo
 *            (offline fallback for .agents/orchestrator/indice_seguridad_cr.py).
 * (none)   : dry run of the weekly column sync; --apply writes it.
 */
config({ path: '.env.local', quiet: true });

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

if (process.argv.includes('--assess')) {
  readStdin().then((text) => {
    const rows = JSON.parse(text || '[]') as { zona_exacta?: string; canton?: string; id_hash?: string }[];
    const resultados = rows.map((r) => securityPayload(r.zona_exacta || '', r.canton || '', new Date(), r.id_hash));
    console.log(JSON.stringify({
      version: 'c2', modelo: MODEL_META.version, ventana: MODEL_META.window,
      vence: MODEL_META.expires, fuentes: MODEL_META.sources, local: true, resultados,
    }));
  });
} else {
  syncSecurityColumns(process.argv.includes('--apply')).then(console.log).catch((err) => {
    console.error('No se pudo actualizar la seguridad:', err.cause?.code || err.message.split('\n')[0].slice(0, 140));
    process.exitCode = 1;
  });
}
