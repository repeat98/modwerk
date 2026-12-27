/** Only a conclusive identity or integrity mismatch invalidates a saved OS. */
export class InvalidFirmware extends Error {}
/** An interrupted read leaves the file unverified and available to try again. */
export class FirmwareReaderError extends Error {}
