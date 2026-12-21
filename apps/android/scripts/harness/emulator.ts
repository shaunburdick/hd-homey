export const DEFAULT_TV_AVD = 'hd_homey_tv_avd';
export const DEFAULT_TOUCH_AVD = 'test_avd';
export const TV_AVD_SETUP_HINT = [
    'Create the Android TV AVD before running in TV mode:',
    '  ANDROID_HOME=/opt/android-sdk /opt/android-sdk/cmdline-tools/latest/bin/sdkmanager "system-images;android-36;android-tv;x86_64"',
    '  echo no | ANDROID_HOME=/opt/android-sdk /opt/android-sdk/cmdline-tools/latest/bin/avdmanager create avd -n hd_homey_tv_avd -k "system-images;android-36;android-tv;x86_64" -d tv_1080p',
].join('\n');

export function selectEmulatorSerial(
    devices: string[],
    isEmulator: (serial: string) => boolean
): string | null {
    return devices.find((serial) => isEmulator(serial)) ?? null;
}

export function hasTvFeatures(featuresOutput: string): boolean {
    return featuresOutput.includes('android.software.leanback')
        && featuresOutput.includes('android.hardware.type.television');
}

export function isTelevisionUiMode(dumpsysUiMode: string): boolean {
    const match = /mCurUiMode=0x([0-9a-fA-F]+)/.exec(dumpsysUiMode);
    if (match === null) {
        return false;
    }
    const uiMode = Number.parseInt(match[1], 16);
    return (uiMode & 0x0f) === 4;
}
