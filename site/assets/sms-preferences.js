export const SETTINGS_KEY = `sealed-sms-preferences-v1:${new URL('../', import.meta.url).pathname}`;
export const DEFAULT_PREFERENCES = Object.freeze({ algorithm: 'aes-256-gcm', format: 'compact', showTimestamps: true, compactChat: false, enterToEncrypt: false, requireVerified: false, hideOnLeave: false });
export function normalizePreferences(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const normalized = { ...DEFAULT_PREFERENCES };
    if (['aes-256-gcm', 'aes-128-gcm'].includes(source.algorithm)) normalized.algorithm = source.algorithm;
    if (['compact', 'english', 'persian'].includes(source.format)) normalized.format = source.format;
    for (const key of ['showTimestamps', 'compactChat', 'enterToEncrypt', 'requireVerified', 'hideOnLeave']) if (typeof source[key] === 'boolean') normalized[key] = source[key];
    return normalized;
}
export function readPreferences(storage) {
    try { return normalizePreferences(JSON.parse(storage.getItem(SETTINGS_KEY))); }
    catch { return { ...DEFAULT_PREFERENCES }; }
}
export function savePreferences(storage, preferences) {
    const normalized = normalizePreferences(preferences);
    storage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
    return normalized;
}
