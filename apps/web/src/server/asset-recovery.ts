export function assetRecoveryScript(version: string, locale: 'en' | 'ja', source: string): string {
  // Raw source stays independent of helpers injected by either server bundler.
  const factory = source.replace('export function installAssetRecovery', 'function installAssetRecovery').trim()
  const config = JSON.stringify({ version, locale }).replaceAll('<', '\\u003c')
  return `(${factory})(${config})`
}
