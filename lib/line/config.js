// LINE settings, read from the environment on every call (serverless: no module state).
// Pure (no I/O), so the card core and its tests can import it. The token and secret are
// not NEXT_PUBLIC_, so they are never in a browser bundle.
//   LINE_NOTIFICATION_MODE  off (default) | test — there is no "live" mode yet

const DEFAULT_APP_BASE_URL = 'https://studio.9expert.app';
const read = (name) => (process.env[name] || '').trim();

export function lineConfig() {
  return {
    channelAccessToken: read('LINE_CHANNEL_ACCESS_TOKEN'),
    channelSecret: read('LINE_CHANNEL_SECRET'),
    testGroupId: read('LINE_TEST_GROUP_ID'),
    notificationMode: read('LINE_NOTIFICATION_MODE') || 'off',
    appBaseUrl: read('LINE_APP_BASE_URL') || DEFAULT_APP_BASE_URL,
  };
}
