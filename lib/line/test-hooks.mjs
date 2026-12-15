// Test helper: lets plain `node --test` import Next.js server files. "server-only" becomes
// an empty module, and "@/x" resolves from the repo root. Import it BEFORE the dynamic
// import() of the file under test.

import { registerHooks } from 'node:module';

const ROOT = new URL('../../', import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export{}', shortCircuit: true };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`${specifier.slice(2)}.js`, ROOT).href, context);
    return nextResolve(specifier, context);
  },
});

const LINE_ENV = ['LINE_CHANNEL_ACCESS_TOKEN', 'LINE_CHANNEL_SECRET', 'LINE_TEST_GROUP_ID', 'LINE_NOTIFICATION_MODE', 'LINE_APP_BASE_URL'];

/** Replace every LINE_* variable (those not given are unset). */
export function setLineEnv(values = {}) {
  for (const name of LINE_ENV) delete process.env[name];
  Object.assign(process.env, values);
}
