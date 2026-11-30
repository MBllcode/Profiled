import assert from 'node:assert/strict';
import test from 'node:test';
import { tryAssignProfileHotkey, tryAssignWorkModeHotkey } from '../src/features/profiles/shortcutAssignment.ts';
import { formatHotkey, normalizeHotkeyForDisplay } from '../src/features/shortcuts/hotkeys.ts';

test('rejecting a duplicate profile hotkey keeps the previous assignment', () => {
  const profileHotkeys = {
    MAIN: { enterProfile: 'Ctrl+Alt+M' },
    SECONDARY: { enterProfile: 'Ctrl+Alt+S' }
  };

  const result = tryAssignProfileHotkey('MAIN', 'Ctrl+Alt+S', profileHotkeys, 'Ctrl+Alt+W');

  assert.equal(result.accepted, false);
  assert.equal(result.validationResult, 'Conflict');
  assert.deepEqual(result.value, profileHotkeys);
});

test('rejecting a duplicate profile hotkey leaves an unassigned field empty', () => {
  const profileHotkeys = {
    OTHER: { enterProfile: 'Ctrl+Alt+O' }
  };

  const result = tryAssignProfileHotkey('NEW', 'Ctrl+Alt+O', profileHotkeys, 'Ctrl+Alt+W');

  assert.equal(result.accepted, false);
  assert.equal(result.value.NEW, undefined);
});

test('records distinct Windows key names for digits, numpad keys, space and plus', () => {
  const cases = [
    ['Digit1', '1', '1'],
    ['Numpad1', '1', 'NUMPAD1'],
    ['Numpad1', 'End', 'END'],
    ['Space', ' ', 'SPACE'],
    ['Equal', '+', 'OEMPLUS'],
    ['NumpadAdd', '+', 'ADD'],
    ['NumpadSubtract', '-', 'SUBTRACT'],
    ['NumpadMultiply', '*', 'MULTIPLY'],
    ['NumpadDivide', '/', 'DIVIDE'],
    ['NumpadDecimal', ',', 'DECIMAL'],
    ['NumpadDecimal', 'Delete', 'DELETE'],
  ];
  for (const [code, key, expected] of cases) {
    const event = { code, key, ctrlKey: true, altKey: false, metaKey: false, shiftKey: false };
    assert.equal(normalizeHotkeyForDisplay(formatHotkey(event) ?? ''), `Ctrl+${expected}`, code);
    assert.equal(formatHotkey({ ...event, ctrlKey: false }), null, code);
  }
});

test('assigns main-row and numeric-keypad shortcuts independently while rejecting duplicates', () => {
  const profileHotkeys = { DESK: { enterProfile: 'Ctrl+1' } };
  const result = tryAssignProfileHotkey('CONSOLE', 'Ctrl+NumPad1', profileHotkeys, 'Ctrl+Alt+W');

  assert.equal(result.accepted, true);
  assert.equal(result.value.DESK.enterProfile, 'Ctrl+1');
  assert.equal(result.value.CONSOLE.enterProfile, 'Ctrl+NUMPAD1');
  assert.equal(tryAssignProfileHotkey('THIRD', 'Ctrl+NumPad1', result.value, '').accepted, false);
  assert.equal(tryAssignProfileHotkey('THIRD', 'Ctrl+NumPad1', profileHotkeys, 'Control+NUMPAD1').accepted, false);
  assert.equal(tryAssignWorkModeHotkey('Ctrl+NumPad1', result.value).accepted, false);
});
