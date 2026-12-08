/**
 * @topic #137 — Strategy Manager
 * @task #1855 — BUG: Open-pass default seams write fixture data to prod Firestore
 *
 * Env gate for Firestore write paths. `firebase-admin-init` runs a
 * parameterless `initializeApp()`, so any module importing `db` resolves
 * Application Default Credentials — under a local `npx tsx --test` or script
 * run that means the *prod* project. Dep seams that default to prod wiring
 * (`deps.writeX ?? defaultWriteX`) therefore write prod silently when a test
 * or verify script forgets to inject.
 *
 * Write boundaries assert this once: prod writes are allowed only on Cloud
 * Run (`K_SERVICE`, set on Functions v2 / Gen2 runtimes), against the
 * Firestore emulator (`FIRESTORE_EMULATOR_HOST`), or with the explicit
 * `ALLOW_PROD_WRITES=1|true` opt-in a deliberate live script sets for itself.
 * Callers name themselves so the error identifies the leaking seam.
 *
 * Reads stay ungated — inventory/verify scripts legitimately read prod.
 */

const OPT_IN_TRUTHY = new Set(['1', 'true']);

export function assertProdWritesAllowed(caller: string): void {
  if (process.env.K_SERVICE) return;
  if (process.env.FIRESTORE_EMULATOR_HOST) return;
  if (OPT_IN_TRUTHY.has((process.env.ALLOW_PROD_WRITES ?? '').toLowerCase())) {
    return;
  }
  throw new Error(
    `${caller}: refusing a prod Firestore write outside the Cloud Run runtime — ` +
      `inject the dep in tests/verify scripts, or set ALLOW_PROD_WRITES=1 for a deliberate live run`,
  );
}
