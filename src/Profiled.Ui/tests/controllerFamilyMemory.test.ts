import assert from 'node:assert/strict';
import test from 'node:test';
import { ControllerFamily } from '../src/controllerDisplayMapper.ts';
import { getLastControllerFamily, rememberConnectedController } from '../src/controllerFamilyMemory.ts';

test('remembers the last recognised controller family until another controller connects', () => {
  assert.equal(getLastControllerFamily(), ControllerFamily.Generic);
  rememberConnectedController('DualSense Wireless Controller');
  assert.equal(getLastControllerFamily(), ControllerFamily.PlayStation);
  rememberConnectedController(null);
  rememberConnectedController('  ');
  assert.equal(getLastControllerFamily(), ControllerFamily.PlayStation);
  rememberConnectedController('Xbox 360 Controller');
  assert.equal(getLastControllerFamily(), ControllerFamily.Xbox);
  rememberConnectedController('USB Gamepad');
  assert.equal(getLastControllerFamily(), ControllerFamily.Generic);
});
