// APP FILE (nothing in it is specific to this app): keeps the screen on, and makes a timer's sound.

// ---------- Screen ----------
// iPhones allow this in an app opened from the Home Screen from iOS 18.4. The phone drops it whenever the app is
// left, and can refuse it (Low Power Mode), so it's asked for again on coming back and on the next tap.

let wanted = false;
let lock = null;
let asking = false;
let tell = () => {};

async function ask() {
  if (!wanted || lock || asking || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
  asking = true;
  try {
    const got = await navigator.wakeLock.request('screen');
    if (!wanted) got.release().catch(() => {});
    else {
      lock = got;
      got.addEventListener('release', () => { if (lock === got) lock = null; tell(Boolean(lock)); });
    }
  } catch { /* refused: try again on the next tap */ }
  asking = false;
  tell(Boolean(lock));
}

export function keepAwake(on) {
  if (on === wanted) return;
  wanted = on;
  if (on) ask();
  else { const old = lock; lock = null; old?.release().catch(() => {}); tell(false); }
}

// onChange(true) once the screen really is being kept on.
export function initAwake(onChange) {
  tell = onChange;
  document.addEventListener('visibilitychange', ask);
  document.addEventListener('click', ask);
}

// ---------- Sound ----------
// Phones only allow sound after a tap, so unlockSound() runs from the tap that starts a timer, and from any later one.

let audio = null;
let ringing = 0;

export function unlockSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  audio ||= new Audio();
  if (audio.state !== 'running') audio.resume().catch(() => {});
}

// iPhones mute a web app's sounds in silent mode unless they count as playback, like a song or an alarm would.
// Playback also pauses other apps' music, so it's only asked for while there's something to hear.
function loud(on) {
  try { if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto'; } catch { /* not on this phone */ }
}

function notes() {
  const start = audio.currentTime + 0.05;
  for (const [after, pitch] of [[0, 1047], [0.18, 1319], [0.36, 1568]]) {
    const tone = audio.createOscillator();
    const level = audio.createGain();
    const at = start + after;
    tone.type = 'square'; // carries over a fan better than a pure tone
    tone.frequency.value = pitch;
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(0.6, at + 0.015);
    level.gain.setValueAtTime(0.6, at + 0.1);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.17);
    tone.connect(level).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.18);
  }
}

function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio) return;
  if (audio.state === 'running') notes();
  else audio.resume().then(() => { if (audio.state === 'running') notes(); }).catch(() => {}); // a call or another app paused it
}

// Rings for up to a minute. Touching the screen anywhere stops it.
export function ring() {
  hush();
  loud(true);
  let left = 40;
  beep();
  ringing = setInterval(() => { left -= 1; if (left > 0) beep(); else hush(); }, 1500);
}
export function hush() {
  if (!ringing) return;
  clearInterval(ringing);
  ringing = 0;
  loud(false);
}

// One chime, exactly as a timer would make it. Runs from a tap.
export function testSound() {
  if (ringing) return;
  loud(true);
  unlockSound();
  beep();
  setTimeout(() => { if (!ringing) loud(false); }, 1500);
}
