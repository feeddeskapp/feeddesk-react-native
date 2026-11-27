import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const monorepoI18nDir = join(root, '..', 'shared', 'i18n');
const i18nDir = existsSync(monorepoI18nDir) ? monorepoI18nDir : join(root, 'i18n');
const outDir = join(root, 'src', 'i18n', 'generated');

const codes = readdirSync(i18nDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.slice(0, -5))
  .sort();

const catalog = {};
for (const code of codes) catalog[code] = JSON.parse(readFileSync(join(i18nDir, `${code}.json`), 'utf8'));

mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, 'catalog.ts'),
  `export const CATALOG: Readonly<Record<string, Readonly<Record<string, string>>>> = ${JSON.stringify(catalog, null, 2)};\n\nexport const AVAILABLE_LOCALES: readonly string[] = ${JSON.stringify(codes)};\n`,
);
console.log(`locales: ${codes.length}`);
