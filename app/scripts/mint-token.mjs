// Mints the scoped public API access token for the app and writes it to .env.
// Grants = exactly the SQL texts in src/data/sql.json (a table grant does not authorise SQL over it).
// Usage: HOME=<isolated carto home> npm run token -- [extra referer origins...]
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const sql = JSON.parse(readFileSync(new URL('../src/data/sql.json', import.meta.url)));
const referers = [
  'http://localhost:5175*',
  'http://127.0.0.1:5175*',
  'https://ferlinren.github.io',
  'https://ferlinren.github.io/*',
  ...process.argv.slice(2),
];
const args = ['credentials', 'create', 'token', '--json'];
for (const [k, q] of Object.entries(sql)) {
  if (k.startsWith('_')) continue;
  args.push('--connection', 'carto_dw', '--source', q);
}
// whole tables read as map tiles (vectorTableSource)
for (const t of sql._tables ?? []) args.push('--connection', 'carto_dw', '--source', t);
args.push('--apis', 'sql,maps', '--referers', referers.join(','));

const out = JSON.parse(execFileSync('carto', args, { encoding: 'utf8' }));
console.log(`grants: ${out.grants?.length}  apis: ${out.allowed_apis}  referers: ${out.referers}`);
writeFileSync(
  new URL('../.env', import.meta.url),
  `VITE_API_BASE_URL=https://gcp-us-east1.api.carto.com\nVITE_CONNECTION_NAME=carto_dw\nVITE_API_ACCESS_TOKEN=${out.token}\n`,
);
console.log('.env written');
