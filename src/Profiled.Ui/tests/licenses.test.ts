import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const components = JSON.parse(read('docs/licenses/components.json')) as Array<{ name: string; version: string; files: string[] }>;

test('notices cover the production JavaScript and fonts at their locked versions', async () => {
  const lock = JSON.parse(read('src/Profiled.Ui/package-lock.json'));
  const result = await build({
    root: fileURLToPath(new URL('src/Profiled.Ui/', root)),
    logLevel: 'silent',
    build: { write: false },
  });
  assert.ok('output' in result && !Array.isArray(result));
  const shippedPackages = new Set<string>();
  for (const item of result.output) {
    const files = item.type === 'chunk'
      ? Object.entries(item.modules).filter(([, module]) => module.renderedLength > 0).map(([path]) => path)
      : item.originalFileNames;
    for (const path of files) {
      const segments = path.replaceAll('\\', '/').split('node_modules/');
      if (segments.length < 2) continue;
      const [first, second] = segments[segments.length - 1].split('/');
      shippedPackages.add(first.startsWith('@') ? `${first}/${second}` : first);
    }
  }
  assert.ok(shippedPackages.has('react') && shippedPackages.has('@fontsource-variable/ibm-plex-sans'));
  const npmNotices = components.filter(component => lock.packages[`node_modules/${component.name}`]);
  assert.deepEqual(npmNotices.map(component => component.name).sort(), [...shippedPackages].sort());
  for (const component of npmNotices) {
    assert.equal(component.version, lock.packages[`node_modules/${component.name}`].version, component.name);
  }
});

test('offline documents preserve the separate application license and complete component notices', () => {
  const output = read('artifacts/licenses/THIRD_PARTY_NOTICES.txt');
  assert.ok(read('src/Profiled.Ui/public/app-license.html').includes(read('LICENSE')));
  for (const component of components) {
    assert.ok(component.files.length > 0, component.name);
    for (const file of component.files) assert.ok(output.includes(read(`docs/licenses/${file}`)), file);
  }
  const html = read('src/Profiled.Ui/public/licenses.html');
  assert.ok(html.includes('Content-Security-Policy'));
  assert.ok(html.includes('SIL OPEN FONT LICENSE'));
  assert.doesNotMatch(output.split('='.repeat(72), 2).join('\n'), /Playnite|Steam|Xbox/i);
});
