import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTitleNotice } from '../src/app/titleNotice.ts';

test('a running operation outranks errors and messages', () => {
  assert.deepEqual(resolveTitleNotice({ transient: 'Restoring displays…', error: 'Failed', message: 'Saved.' }), { text: 'Restoring displays…', tone: 'progress' });
});

test('an error outranks a completion message', () => {
  assert.deepEqual(resolveTitleNotice({ transient: '', error: 'Could not save.', message: 'Saved.' }), { text: 'Could not save.', tone: 'error' });
});

test('a completion message is shown as information', () => {
  assert.deepEqual(resolveTitleNotice({ transient: null, error: null, message: 'Profile saved.' }), { text: 'Profile saved.', tone: 'info' });
});

test('quiet messages and messages shown beside their action are left out', () => {
  assert.equal(resolveTitleNotice({ transient: null, error: null, message: 'Done.', quietMessages: ['Done.'] }), null);
  assert.equal(resolveTitleNotice({ transient: null, error: null, message: 'Display missing.', shownElsewhere: 'Display missing.' }), null);
  assert.equal(resolveTitleNotice({ transient: null, error: 'Display missing.', message: '', shownElsewhere: 'Display missing.' }), null);
  assert.equal(resolveTitleNotice({ transient: ' ', error: '', message: '  ' }), null);
});
