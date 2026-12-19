// SHELL FILE: shared with app-template. Improve it in the template, then pull it into apps.
// Notification controls: the bell in the top bar, the one-time banner on the first tab, and Settings.
// Wording about what the app does comes from PUSH_WHAT_FOR in js/config.js, so this file stays generic.
import { $, toast } from '../dom.js';
import { get, subscribe, store, read, refreshPush, enablePush, disablePush, testPush } from '../store.js';
import { APP_NAME, PUSH_WHAT_FOR as WHAT_FOR } from '../config.js';
import { showPinField } from './settings.js';

const dismissed = () => read('alertBannerDismissed') === '1';
const dismiss = () => store('alertBannerDismissed', '1');

const STATUS_TEXT = {
  checking: 'Checking…',
  on: `On. This phone gets a notification ${WHAT_FOR}.`,
  off: `Off. Turn on to get a notification ${WHAT_FOR}.`,
  denied: `Blocked. Allow notifications for ${APP_NAME} in your phone settings, then come back.`,
  'needs-install': 'On iPhone, add the app to your Home Screen first: tap Share, then “Add to Home Screen”, then open it from there. Needs iOS 16.4 or newer.',
  unsupported: 'This browser can’t receive notifications.',
  'not-configured': 'Notifications aren’t set up on the server yet.',
};

async function turnOn() {
  try {
    await enablePush();
    toast('Notifications on');
  } catch (e) {
    toast(e.message, 4000);
  }
}

async function onToggle() {
  const { status } = get().push;
  if (status === 'on') {
    await disablePush().catch((e) => toast(e.message, 4000));
    toast('Notifications off');
  } else if (status === 'off') {
    await turnOn();
  } else {
    toast(STATUS_TEXT[status] || 'Notifications unavailable', 5000);
  }
}

function render() {
  const { status, busy } = get().push;
  const canToggle = status === 'on' || status === 'off';

  const bell = $('bell');
  bell.classList.toggle('is-on', status === 'on');
  bell.setAttribute('aria-label', status === 'on' ? 'Settings (notifications on)' : 'Settings and notifications');

  $('push-status').textContent = STATUS_TEXT[status] || '';
  const toggle = $('push-toggle');
  toggle.hidden = !canToggle;
  toggle.disabled = busy;
  toggle.textContent = busy ? 'Working…' : status === 'on' ? 'Turn off' : 'Turn on';
  $('push-test').hidden = status !== 'on';

  const banner = $('alert-banner');
  banner.hidden = dismissed() || !(status === 'off' || status === 'needs-install');
  $('alert-banner-text').textContent = status === 'needs-install'
    ? `Want a notification ${WHAT_FOR}? Add this app to your Home Screen first (Share, then “Add to Home Screen”).`
    : `Get a notification ${WHAT_FOR}.`;
  $('alert-banner-on').hidden = status !== 'off';
  $('alert-banner-on').disabled = busy;
}

export function initAlerts() {
  $('push-toggle').addEventListener('click', onToggle);
  $('push-test').addEventListener('click', async () => {
    try { await testPush(); toast('Test sent. It should arrive in a few seconds.'); } catch (e) {
      toast(e.message, 5000);
      if (e.needsPin || e.status === 401) showPinField();
    }
  });
  $('alert-banner-on').addEventListener('click', turnOn);
  $('alert-banner-dismiss').addEventListener('click', () => { dismiss(); render(); });
  subscribe((s, patch) => { if ('push' in patch) render(); });
  render();
  refreshPush();
}
