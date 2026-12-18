/** Build-time identity stamped by vite.config.ts and read at call time for tests. */

declare const __HEW_VERSION__: string | undefined
declare const __HEW_BUILD_DATE__: string | undefined
declare const __HEW_BETA__: boolean | undefined

/** True only in a build made with `HEW_BETA_SHA` set. */
export function isBetaBuild(): boolean {
  return typeof __HEW_BETA__ !== 'undefined' && __HEW_BETA__ === true
}

/** The app's version string, as stamped at build time. */
export function appVersionString(): string {
  return typeof __HEW_VERSION__ !== 'undefined' ? __HEW_VERSION__ : '0.0.0'
}

/** Version and UTC build date for the Help menu. */
export function appBuildLabel(): string {
  const version = `Hew ${appVersionString()}`
  // oxlint-disable-next-line lingui/no-unlocalized-strings -- ISO date and UTC timezone abbreviation
  return typeof __HEW_BUILD_DATE__ === 'string' ? `${version} · ${__HEW_BUILD_DATE__} UTC` : version
}
