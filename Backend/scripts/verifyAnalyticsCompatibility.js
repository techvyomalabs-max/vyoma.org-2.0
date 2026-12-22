import { pathToFileURL } from 'node:url';
import { collectReportSpecs, verifyCompatibility } from '../src/modules/analytics/analyticsCompatibility.js';
import { defaultAnalyticsDeps } from '../src/modules/analytics/analytics.routes.js';

// Live compatibility verification for the analytics reports.
//
//   node scripts/verifyAnalyticsCompatibility.js                 list only (no network)
//   node scripts/verifyAnalyticsCompatibility.js --live --confirm-live-google-call
//
// The default run lists every GA4 Data API metric/dimension combination the
// 15 modules use, plus the requests checkCompatibility cannot cover (cohort,
// funnel, Realtime, Search Console), and contacts nothing.
//
// The live run is read-only (checkCompatibility only), needs an approved and
// complete server configuration (ANALYTICS_LIVE=enabled plus credentials in
// the server environment; never typed on the command line), and both flags.
// It is NOT part of any automated test and must only be run after the live
// Google connection is approved.

export async function main(argv = process.argv.slice(2), { log = console.log } = {}) {
  const live = argv.includes('--live');
  if (!live) {
    const { dataApi, otherRequests } = await collectReportSpecs();
    log(`Data API combinations to verify: ${dataApi.length}`);
    for (const s of dataApi) log(`  dimensions=[${s.dimensions.join(', ')}] metrics=[${s.metrics.join(', ')}]`);
    log('Requests that need one successful live call each (not covered by checkCompatibility):');
    for (const o of otherRequests) log(`  ${o.note}`);
    log('No network request was made.');
    return 0;
  }
  if (!argv.includes('--confirm-live-google-call')) {
    log('Refusing: a live check needs --confirm-live-google-call (and separate approval).');
    return 2;
  }
  const deps = defaultAnalyticsDeps();
  if (deps.config.state !== 'ready') {
    log(`Refusing: analytics configuration is ${deps.config.state}; missing or invalid settings: ${[...deps.config.status.missing, ...deps.config.status.invalid].join(', ') || 'none'}.`);
    return 2;
  }
  const result = await verifyCompatibility(deps.data);
  log(`Checked ${result.checked} combinations; incompatible: ${result.incompatible.length}.`);
  for (const i of result.incompatible) log(`  INCOMPATIBLE ${i.incompatible.join(', ')} in dimensions=[${i.dimensions.join(', ')}] metrics=[${i.metrics.join(', ')}]`);
  return result.incompatible.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().then((code) => process.exit(code), (err) => {
    console.error('Compatibility check failed:', err?.code || err?.message || 'error');
    process.exit(1);
  });
}
