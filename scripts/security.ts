import { config } from 'dotenv';
import { refreshSecurity } from '../src/lib/security-store';
import { profiles } from '../src/lib/security';
import baseline from '../src/lib/security-baseline.json';

config({ path: '.env.local', quiet: true });
if (process.argv.includes('--offline')) {
  console.log(JSON.stringify(profiles(baseline)));
} else {
  refreshSecurity(process.argv.includes('--apply')).then(console.log).catch((err) => {
    console.error('No se pudo verificar o actualizar la seguridad:', err.cause?.code || err.message.split('\n')[0].slice(0, 140));
    process.exitCode = 1;
  });
}
