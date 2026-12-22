// APP FILE: a list typed one box at a time (ingredients, steps), or all at once as plain text.
// The text box is always the real value: the boxes fill it in, and whoever reads or sets it calls show().
import { $, $$, h, clear } from './dom.js';
import { read, store } from './store.js';
import { norm } from './format.js';
import { isHeading } from './grocery.js';

const editors = [];
let asText = read('linesAsText') === '1'; // how this phone likes to type them, for both lists

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/></svg>';

const grow = (box) => { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 2}px`; };

// name: the text box's data-el. Beside it are `${name}-rows` (the boxes), `${name}-more` (Add) and `${name}-view` (the switch).
// numbered (steps) also has `${name}-hint`, the line that explains the handles.
export function lineEditor(name, { one, hints = [], numbered = false }) {
  const text = $(name);
  const list = $(`${name}-rows`);
  const boxes = () => [...list.querySelectorAll('textarea')];
  const tidy = (line) => norm(line.replace(/^\s*[-•*▢☐]\s+/, '').replace(numbered ? /^\s*(?:step\s*)?\d+\s*[.):]\s+/i : /^$/, ''));

  // Copy the boxes into the text box, and renumber.
  function sync() {
    const all = boxes();
    text.value = all.map((b) => norm(b.value)).filter(Boolean).join('\n');
    let n = 0;
    if (numbered) $(`${name}-hint`).hidden = all.length < 2;
    all.forEach((b, i) => {
      const part = isHeading(b.value) && b.value.length < 60; // "For the sauce:" doesn't take a number
      if (numbered) b.previousSibling.textContent = part ? '' : (n += 1);
      b.setAttribute('aria-label', `${one} ${i + 1}`);
      b.placeholder = all.length <= hints.length ? hints[i] : '';
      const what = `${one.toLowerCase()} ${i + 1}`;
      if (!numbered) { b.parentNode.lastChild.setAttribute('aria-label', `Remove ${what}`); return; }
      $$('.line-grip', b.parentNode)[0].setAttribute('aria-label', `Move ${what}, or add one below`);
      $$('.line-up', b.parentNode)[0].disabled = i === 0;
      $$('.line-down', b.parentNode)[0].disabled = i === all.length - 1;
    });
  }

  function row(value = '') {
    const box = h('textarea', { rows: 1, enterkeyhint: 'next', autocomplete: 'off', autocapitalize: numbered ? 'sentences' : 'off', oninput: onInput, onkeydown: onKey });
    box.value = value;
    return h('li', {}, numbered ? h('span', { class: 'line-number', 'aria-hidden': 'true' }) : null, box,
      ...(numbered ? tools() : [h('button', { type: 'button', class: 'meal-x', onclick: (e) => remove(e.currentTarget.parentNode) }, '✕')]));
  }

  // Steps have an order, so each has a handle: drag it to move the step, or tap it for a menu under the step
  // that does the same without dragging, adds a step below, or removes this one.
  function tools() {
    const button = (cls, content, action, label) => h('button', { type: 'button', class: cls, 'aria-label': label, onclick: (e) => action(e.currentTarget.closest('li'), e.currentTarget) }, content);
    const grip = h('button', { type: 'button', class: 'meal-more line-grip', 'aria-expanded': 'false', onpointerdown: startDrag, onclick: (e) => { if (dragged) dragged = false; else open(e.currentTarget.parentNode); } });
    grip.innerHTML = GRIP;
    return [grip, h('div', { class: 'line-tools', hidden: true },
      h('div', { class: 'stepper' }, button('line-up', '↑', (li, btn) => nudge(li, -1, btn), 'Move up'), button('line-down', '↓', (li, btn) => nudge(li, 1, btn), 'Move down')),
      button('btn-link', 'Add step below', (li) => { open(null); const next = add(li); sync(); focus(next); }),
      button('btn-link is-remove', 'Remove', remove))];
  }

  // One step's menu at a time. Tapping the handle again closes it.
  function open(li) {
    for (const other of list.children) {
      const menu = other.querySelector('.line-tools');
      const on = other === li && menu.hidden;
      menu.hidden = !on;
      other.querySelector('.line-grip').setAttribute('aria-expanded', String(on));
    }
  }

  // Change the order, and let every step in "sliders" glide from where it was.
  function slide(sliders, change) {
    const was = sliders.map((el) => el.offsetTop);
    change();
    if (calm()) return;
    sliders.forEach((el, i) => { const by = was[i] - el.offsetTop; if (by) el.animate([{ translate: `0 ${by}px` }, { translate: '0 0' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
  }

  function nudge(li, by, btn) {
    const other = by < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!other) return;
    slide([li, other], () => { if (by < 0) li.after(other); else li.before(other); });
    sync();
    if (btn.disabled) li.querySelector('.stepper button:not(:disabled)').focus({ preventScroll: true }); // reached the top or bottom
    li.scrollIntoView({ block: 'nearest' }); // follow it, so it can be moved again
  }

  let dragged = false; // the tap that ends a drag shouldn't open the menu
  function startDrag(e) {
    dragged = false;
    if (e.button || !e.isPrimary || list.children.length < 2) return;
    const grip = e.currentTarget;
    const li = grip.parentNode;
    const from = e.clientY;
    let y = from;
    let held = 0;  // how far down the step it was picked up
    let frame = 0;
    grip.setPointerCapture(e.pointerId);

    // The step being dragged stays put in the page and the others move around it: iPhones drop a touch
    // when the thing being touched is taken out and put back.
    const place = () => {
      // Where things belong on screen, not where they are mid-glide, or two steps could keep swapping back and forth.
      const topOf = (el) => list.getBoundingClientRect().top + el.offsetTop - list.offsetTop;
      const want = y - held;
      const { previousElementSibling: above, nextElementSibling: below } = li;
      const middle = (el) => topOf(el) + el.offsetHeight / 2;
      if (below && want + li.offsetHeight > middle(below)) { slide([below], () => li.before(below)); sync(); }
      else if (above && want < middle(above)) { slide([above], () => li.after(above)); sync(); }
      li.style.translate = `0 ${want - topOf(li)}px`;
    };
    const tick = () => {
      // Near the top or bottom of the screen, scroll so a long recipe can be crossed in one go.
      const bottom = (window.visualViewport?.height || innerHeight) - 110;
      const speed = y < 130 ? (y - 130) / 8 : y > bottom ? (y - bottom) / 8 : 0;
      if (speed) scrollBy(0, Math.max(-14, Math.min(14, speed)));
      place();
      frame = requestAnimationFrame(tick);
    };
    const onMove = (m) => {
      y = m.clientY;
      if (dragged || Math.abs(y - from) < 6) return;
      dragged = true;
      open(null);
      held = from - li.getBoundingClientRect().top;
      li.classList.add('is-held');
      frame = requestAnimationFrame(tick);
    };
    const onEnd = () => {
      for (const [type, fn] of [['pointermove', onMove], ['pointerup', onEnd], ['pointercancel', onEnd]]) grip.removeEventListener(type, fn);
      if (!dragged) return;
      cancelAnimationFrame(frame);
      place();
      const left = li.style.translate;
      li.style.translate = '';
      li.classList.remove('is-held');
      if (!calm()) li.animate([{ translate: left }, { translate: '0 0' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
      sync();
      list.dispatchEvent(new Event('input', { bubbles: true })); // tells the form it has changed
      setTimeout(() => { dragged = false; }, 0);
    };
    for (const [type, fn] of [['pointermove', onMove], ['pointerup', onEnd], ['pointercancel', onEnd]]) grip.addEventListener(type, fn);
  }

  function focus(li, atEnd = true) {
    const box = li.querySelector('textarea');
    box.focus();
    const at = atEnd ? box.value.length : 0;
    box.setSelectionRange(at, at);
  }

  function add(after, value = '') {
    const li = row(value);
    if (after) after.after(li); else list.append(li);
    grow(li.querySelector('textarea'));
    return li;
  }

  function remove(li) {
    const next = li.previousElementSibling || li.nextElementSibling;
    if (!next) { li.querySelector('textarea').value = ''; grow(li.querySelector('textarea')); sync(); focus(li); return; }
    li.remove();
    sync();
    focus(next);
  }

  // Next on the keyboard, or pasting several lines, arrives as a line break: give each line its own box.
  function onInput(e) {
    const box = e.target;
    if (/\n/.test(box.value)) {
      const caretAtStart = box.selectionStart;
      const pasted = e.inputType === 'insertFromPaste';
      const parts = box.value.split(/\r?\n/).map((l) => (pasted ? tidy(l) : l.trim()));
      const lines = pasted ? parts.filter(Boolean) : parts;
      box.value = lines[0] || '';
      grow(box);
      let li = box.parentNode;
      if (lines[0] || pasted) for (const l of lines.slice(1)) li = add(li, l); // Next in an empty box stays put
      sync();
      focus(li, pasted || caretAtStart === 0);
      return;
    }
    grow(box);
    sync();
  }

  function onKey(e) {
    if (e.key === 'Backspace' && !e.target.value && boxes().length > 1) { e.preventDefault(); remove(e.target.parentNode); }
  }

  // Draw the view this phone uses from what's in the text box.
  function show() {
    text.hidden = !asText;
    list.hidden = asText;
    if (numbered && asText) $(`${name}-hint`).hidden = true;
    $(`${name}-more`).hidden = asText;
    $(`${name}-view`).textContent = asText ? 'Use boxes' : 'Type as text';
    if (asText) return;
    const lines = text.value.split(/\n/).map(norm).filter(Boolean);
    clear(list).append(...(lines.length ? lines : ['']).map((l) => row(l)));
    sync();
    boxes().forEach(grow);
  }

  $(`${name}-more`).addEventListener('click', () => {
    const last = list.lastElementChild;
    const empty = last && !norm(last.querySelector('textarea').value);
    const li = empty ? last : add(null);
    sync();
    focus(li);
  });
  $(`${name}-view`).addEventListener('click', () => {
    asText = !asText;
    store('linesAsText', asText ? '1' : null);
    editors.forEach((ed) => ed.show());
  });

  const editor = { show };
  editors.push(editor);
  show();
  return editor;
}

// Box heights can only be measured on screen, so draw again when the form opens.
export const showLines = () => editors.forEach((ed) => ed.show());
