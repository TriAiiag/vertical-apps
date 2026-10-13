// r134 (#103): fetchWithRetry moved to @jayeone/shared-logic — this file
// and its SPA twin were byte-identical (md5 c7fe0def...). Shim kept so
// existing relative imports keep working; new code should import from
// '@jayeone/shared-logic' directly.
export { fetchWithRetry } from '@jayeone/shared-logic';
