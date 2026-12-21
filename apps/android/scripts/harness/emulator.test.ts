import assert from 'node:assert/strict';
import test from 'node:test';
import {
    DEFAULT_TOUCH_AVD,
    DEFAULT_TV_AVD,
    hasTvFeatures,
    isTelevisionUiMode,
    selectEmulatorSerial,
} from './emulator';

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

test('detects Android TV targets from features and television UI mode', () => {
    assert.equal(
        hasTvFeatures([
            'feature:android.software.leanback',
            'feature:android.hardware.type.television',
        ].join('\n')),
        true
    );
    assert.equal(hasTvFeatures('feature:android.software.leanback'), false);
    assert.equal(isTelevisionUiMode('mCurUiMode=0x24 mUiModeLocked=true'), true);
    assert.equal(isTelevisionUiMode('mCurUiMode=0x11 mUiModeLocked=true'), false);
    assert.notEqual(DEFAULT_TV_AVD, DEFAULT_TOUCH_AVD);
});
