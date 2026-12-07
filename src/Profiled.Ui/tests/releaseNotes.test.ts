import assert from 'node:assert/strict';
import test from 'node:test';
import { parseReleaseNotes, selectReleaseNotes } from '../src/app/releaseNotes.ts';

const body = `## Profiled 0.4.1

- **Cards** look new.

[User guide](https://x) · [Changelog](https://y)

<details>
<summary>Polski</summary>

<!-- lang:pl -->
## Profiled 0.4.1

- **Karty** wyglądają nowo.

</details>`;

test('picks the section for the interface language and falls back to English', () => {
  assert.match(selectReleaseNotes(body, 'pl'), /Karty/);
  assert.doesNotMatch(selectReleaseNotes(body, 'pl'), /details|summary|Cards/);
  assert.match(selectReleaseNotes(body, 'en'), /Cards/);
  assert.doesNotMatch(selectReleaseNotes(body, 'en'), /Karty|Polski/);
  assert.match(selectReleaseNotes(body, 'de'), /Cards/);
  assert.equal(selectReleaseNotes('Plain notes', 'pl'), 'Plain notes');
});

test('turns markdown into headings, lists and paragraphs without link footers', () => {
  assert.deepEqual(parseReleaseNotes(selectReleaseNotes(body, 'en')), [
    { kind: 'heading', text: 'Profiled 0.4.1' },
    { kind: 'list', items: ['Cards look new.'] }
  ]);
});
