import assert from 'node:assert/strict';
import test from 'node:test';
import { selectEmulatorSerial } from './emulator';

test('does not select a physical device when only physical devices are connected', () => {
    const selected = selectEmulatorSerial(['R5CT12345'], () => false);
    assert.equal(selected, null);
});

test('selects the connected emulator instead of a physical device', () => {
    const selected = selectEmulatorSerial(
        ['R5CT12345', 'emulator-5554'],
        (serial) => serial === 'emulator-5554'
    );
    assert.equal(selected, 'emulator-5554');
});
