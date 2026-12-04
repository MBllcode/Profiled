import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const licenseRoot = resolve(root, 'docs/licenses');
const components = JSON.parse(readFileSync(resolve(licenseRoot, 'components.json'), 'utf8'));
const appLicense = readFileSync(resolve(root, 'LICENSE'), 'utf8');
const sections = [
  'Profiled\n\nThis document contains notices for third-party components distributed with Profiled.\nThe Profiled application license is available separately.',
  'Third-party names and logos\n\nProfiles can launch applications selected by the user. Those applications are distributed separately and remain subject to their own terms. Third-party names and logos displayed in Profiled, including assets retained for compatibility with older profiles, belong to their respective owners.',
];
for (const component of components) {
  const texts = component.files.map(file => {
    if (file.includes('/') || file.includes('\\') || !file.endsWith('.txt')) {
      throw new Error(`Invalid notice filename: ${file}`);
    }
    return readFileSync(resolve(licenseRoot, file), 'utf8');
  });
  sections.push(`${component.name} — ${component.version}\n${component.license}\n${component.source}\n\n${texts.join('\n\n')}`);
}
const notices = sections.join('\n\n' + '='.repeat(72) + '\n\n') + '\n';
const publicRoot = resolve(root, 'src/Profiled.Ui/public');
const theme = readFileSync(resolve(publicRoot, '../src/styles/theme.css'), 'utf8');
const documentFonts = readFileSync(resolve(publicRoot, '../src/styles/fonts.css'), 'utf8')
  .replace(/url\((@fontsource(?:-variable)?\/[a-z-]+\/files\/[^)]+\.woff2)\)/g, (_, file) => {
    const font = readFileSync(resolve(publicRoot, '../node_modules', file)).toString('base64');
    return `url(data:font/woff2;base64,${font})`;
  });
function themeColor(token) {
  const color = theme.match(new RegExp(`^\\s*--gs-${token}: (#[\\da-f]{6});`, 'im'))?.[1];
  if (!color) throw new Error(`Missing theme color: ${token}`);
  return color;
}
const artifactRoot = resolve(root, 'artifacts/licenses');
mkdirSync(artifactRoot, { recursive: true });
writeFileSync(resolve(artifactRoot, 'THIRD_PARTY_NOTICES.txt'), notices);
function writeLicensePage(filename, title, content) {
  const escaped = content.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  writeFileSync(resolve(publicRoot, filename), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:">
<title>Profiled — ${title}</title><style>
${documentFonts}
:root { color-scheme: dark; font: 14px/1.6 "IBM Plex Sans Variable", system-ui, sans-serif; background: ${themeColor('surface-inset')}; color: ${themeColor('text')}; }
body { margin: 20px; }
h1 { margin: 0 0 16px; padding-bottom: 12px; border-bottom: 1px solid ${themeColor('border')}; font-size: 1.25rem; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; color: ${themeColor('text-secondary')}; }
</style></head><body><h1>${title}</h1><pre>${escaped}</pre></body></html>\n`);
}
writeLicensePage('licenses.html', 'Licenses and third-party notices', notices);
writeLicensePage('app-license.html', 'Profiled', appLicense);
console.log(`Prepared offline license notices for ${components.length} components.`);
