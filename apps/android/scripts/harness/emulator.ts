export function selectEmulatorSerial(
    devices: string[],
    isEmulator: (serial: string) => boolean
): string | null {
    return devices.find((serial) => isEmulator(serial)) ?? null;
}
