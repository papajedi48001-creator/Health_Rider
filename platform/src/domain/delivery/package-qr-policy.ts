// A package prepared today is often picked up the next day or after a weekend, so its label stays scannable
// for a week. The QR is still single use: claiming the package invalidates it at once.
export const packageQrLifetimeMs = 7 * 24 * 60 * 60 * 1000;
