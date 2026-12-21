import assert from 'node:assert/strict';
import test from 'node:test';
import { keyboardLayoutForTest, keyboardPathForTest } from './tv-input';

test('keyboard layout covers all typed letters, digits, URL symbols, and space', () => {
    const letters = keyboardLayoutForTest('letters').charKeys;
    const symbols = keyboardLayoutForTest('symbols').charKeys;
    for (const character of 'abcdefghijklmnopqrstuvwxyz ') {
        assert.ok(letters.has(character), `letters page missing "${character}"`);
    }
    for (const character of '0123456789:/.-,') {
        assert.ok(symbols.has(character), `symbols page missing "${character}"`);
    }
});

test('keyboard D-pad paths connect typing keys to toggles, cursor, and backspace', () => {
    assert.notEqual(keyboardPathForTest('r0c0', 'r1c5', 'letters'), null);
    assert.notEqual(keyboardPathForTest('r0c0', 'r2c9', 'letters'), null);
    assert.notEqual(keyboardPathForTest('cursor_right', 'r2c9', 'letters'), null);
    assert.notEqual(keyboardPathForTest('r0c0', 'bottom0', 'letters'), null);
    assert.deepEqual(keyboardPathForTest('bottom0', 'bottom0', 'symbols'), []);
    assert.notEqual(keyboardPathForTest('r2c0', 'r0c0', 'symbols'), null);
});
