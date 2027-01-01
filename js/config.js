// APP FILE: each app owns this file. Never take the template's copy when pulling shell updates.
// Site settings. Nothing here is secret: the repo and site are public.

// Shown in the header, push notifications and toasts. Also change <title>, manifest.json and sw.js.
export const APP_NAME = 'What’s For Dinner';

// Finishes the sentence "Get a notification ___." in Settings and the banner.
export const PUSH_WHAT_FOR = 'when you match on a dinner or something is added';

// Prefix for everything this app stores on the phone (localStorage). Unique per app, so two apps
// served from the same github.io origin never read each other's PIN, name or cache.
export const STORAGE_PREFIX = 'whats-for-dinner';

// Cloudflare Worker URL, e.g. 'https://whats-for-dinner-api.<your-subdomain>.workers.dev'.
// Leave '' for PREVIEW MODE: the app reads data.json and saves only on this device.
export const API_BASE = 'https://whats-for-dinner-api.caffiend.workers.dev';

// VAPID public key from `node worker/gen-vapid.mjs`. Public by design; the private half lives only
// in the Worker as a secret. Leave '' until the Worker is set up (notifications stay hidden).
export const VAPID_PUBLIC_KEY = 'BNlFlhwpiToyu9noseqr7Ud6lxdg1oU2veOjnCT8Pl5FBzWjhAIfwfb75h3n9fHn7hhGbR97k1BVzhebggjnoKA';

// Sample data used in preview mode only.
export const DATA_URL = 'data.json';

// iCloud link to the share-menu Shortcut (SHARE.md). Until it's filled in, Settings doesn't offer it.
// It's public: never link a Shortcut with a PIN typed into it.
export const SHORTCUT = 'https://www.icloud.com/shortcuts/4640c83c92ec47b0963923b6bac0e310';
