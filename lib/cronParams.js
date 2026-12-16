// Query options of the LINE cron routes (round LINE-05; pure). No parameter = the real run,
// as Vercel Cron calls it.
//   ?dryRun=1              what would be sent; writes and sends nothing
//   ?dryRun=1&now=<ISO>    the same, as if it were that moment (dry run only)
//   ?testSend=<value>      one real card to the LINE group; no marker, no run record
// Anything else is refused: a mistyped "dryrun=1" must never become a real run.

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * @param {string} url the request URL
 * @returns {{ now: Date, dryRun: boolean, testSend: string | null } | { error: string }}
 */
export function parseCronParams(url, clock = new Date()) {
  const params = new URL(url).searchParams;
  const unknown = [...params.keys()].filter((k) => !["dryRun", "now", "testSend"].includes(k));
  if (unknown.length) return { error: `Unknown parameter: ${unknown.join(", ")}` };
  if (params.has("dryRun") && params.get("dryRun") !== "1") return { error: "dryRun must be 1" };

  const dryRun = params.has("dryRun");
  const testSend = params.get("testSend");
  if (params.has("testSend") && !testSend) return { error: "testSend needs a value" };
  if (dryRun && testSend) return { error: "Use dryRun or testSend, not both" };
  if (!params.has("now")) return { now: clock, dryRun, testSend };

  if (!dryRun) return { error: "now is allowed with dryRun=1 only" };
  // A "+" in a query string arrives as a space.
  const text = params.get("now").replace(" ", "+");
  const now = new Date(text);
  if (!ISO.test(text) || Number.isNaN(now.getTime())) return { error: "now must be an ISO time with a zone, e.g. 2026-12-20T02:00:00Z" };
  return { now, dryRun, testSend };
}
