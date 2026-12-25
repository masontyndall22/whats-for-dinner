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

function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (audio?.state !== 'running') return;
  for (const [after, pitch] of [[0, 880], [0.22, 1175]]) {
    const tone = audio.createOscillator();
    const loud = audio.createGain();
    const at = audio.currentTime + after;
    tone.frequency.value = pitch;
    loud.gain.setValueAtTime(0.0001, at);
    loud.gain.exponentialRampToValueAtTime(0.5, at + 0.02);
    loud.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    tone.connect(loud).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.22);
  }
}

// Rings for up to a minute. Touching the screen anywhere stops it.
export function ring() {
  hush();
  let left = 40;
  beep();
  ringing = setInterval(() => { left -= 1; if (left > 0) beep(); else hush(); }, 1500);
}
export function hush() { clearInterval(ringing); ringing = 0; }
