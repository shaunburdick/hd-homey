import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AndroidDriver } from './adb';

// Fake adb that fails shell commands with a transport error for the first
// two invocations, then succeeds; modes are selected via ADB_FAKE_MODE.
const FAKE_ADB = [
    '#!/bin/sh',
    'printf "%s\\n" "$*" >> "$ADB_FAKE_LOG"',
    'case "$*" in',
    '  *wait-for-device*) exit 0 ;;',
    'esac',
    'n=0',
    'if [ -f "$ADB_FAKE_COUNT" ]; then n=$(cat "$ADB_FAKE_COUNT"); fi',
    'n=$((n + 1))',
    'printf "%s" "$n" > "$ADB_FAKE_COUNT"',
    'if [ "$ADB_FAKE_MODE" = "offline-twice" ] && [ "$n" -le 2 ]; then',
    '  echo "adb: device offline" >&2; exit 1',
    'fi',
    'if [ "$ADB_FAKE_MODE" = "offline-always" ]; then',
    '  echo "adb: device offline" >&2; exit 1',
    'fi',
    'if [ "$ADB_FAKE_MODE" = "denied" ]; then',
    '  echo "adb: error: device unauthorized" >&2; exit 1',
    'fi',
    'echo "shell-ok"',
    'exit 0',
    '',
].join('\n');

interface FakeAdb {
    driver: AndroidDriver;
    count: () => number;
    log: () => string;
    cleanup: () => void;
}

function createFakeAdb(mode: string): FakeAdb {
    const dir = mkdtempSync(join(tmpdir(), 'hd-homey-fake-adb-'));
    const adbPath = join(dir, 'adb');
    const logPath = join(dir, 'calls.log');
    const countPath = join(dir, 'count');
    writeFileSync(adbPath, FAKE_ADB);
    chmodSync(adbPath, 0o755);
    process.env.ADB_FAKE_LOG = logPath;
    process.env.ADB_FAKE_COUNT = countPath;
    process.env.ADB_FAKE_MODE = mode;
    return {
        driver: new AndroidDriver({
            adbPath,
            serial: 'emulator-5554',
            packageName: 'com.hdhomey.app.debug',
            mode: 'tv',
        }),
        count: () => (existsSync(countPath) ? Number(readFileSync(countPath, 'utf8')) : 0),
        log: () => (existsSync(logPath) ? readFileSync(logPath, 'utf8') : ''),
        cleanup: () => {
            rmSync(dir, { recursive: true, force: true });
        },
    };
}

test('shell retries transient device-offline failures and then succeeds', () => {
    const fake = createFakeAdb('offline-twice');
    try {
        const output = fake.driver.shell(['input', 'keyevent', 'KEYCODE_DPAD_DOWN']);
        assert.equal(output.trim(), 'shell-ok');
        assert.equal(fake.count(), 3);
        assert.match(fake.log(), /wait-for-device/);
    } finally {
        fake.cleanup();
    }
});

test('shell gives up after bounded attempts when the device stays offline', () => {
    const fake = createFakeAdb('offline-always');
    try {
        assert.throws(
            () => fake.driver.shell(['input', 'keyevent', 'KEYCODE_DPAD_DOWN']),
            /device offline/
        );
        assert.equal(fake.count(), 3);
    } finally {
        fake.cleanup();
    }
});

test('shell does not retry non-transport adb failures', () => {
    const fake = createFakeAdb('denied');
    try {
        assert.throws(
            () => fake.driver.shell(['input', 'keyevent', 'KEYCODE_DPAD_DOWN']),
            /device unauthorized/
        );
        assert.equal(fake.count(), 1);
    } finally {
        fake.cleanup();
    }
});
