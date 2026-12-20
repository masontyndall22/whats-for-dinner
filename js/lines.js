// APP FILE: a list typed one box at a time (ingredients, steps), or all at once as plain text.
// The text box is always the real value: the boxes fill it in, and whoever reads or sets it calls show().
import { $, h, clear } from './dom.js';
import { read, store } from './store.js';
import { norm } from './format.js';
import { isHeading } from './grocery.js';

const editors = [];
let asText = read('linesAsText') === '1'; // how this phone likes to type them, for both lists

const grow = (box) => { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 2}px`; };

// name: the text box's data-el. Beside it are `${name}-rows` (the boxes), `${name}-more` (Add) and `${name}-view` (the switch).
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
    all.forEach((b, i) => {
      const part = isHeading(b.value) && b.value.length < 60; // "For the sauce:" doesn't take a number
      if (numbered) b.previousSibling.textContent = part ? '' : (n += 1);
      b.setAttribute('aria-label', `${one} ${i + 1}`);
      b.placeholder = all.length <= hints.length ? hints[i] : '';
      b.parentNode.lastChild.setAttribute('aria-label', `Remove ${one.toLowerCase()} ${i + 1}`);
    });
  }

  function row(value = '') {
    const box = h('textarea', { rows: 1, enterkeyhint: 'next', autocomplete: 'off', autocapitalize: numbered ? 'sentences' : 'off', oninput: onInput, onkeydown: onKey });
    box.value = value;
    return h('li', {}, numbered ? h('span', { class: 'line-number', 'aria-hidden': 'true' }) : null, box,
      h('button', { type: 'button', class: 'meal-x', onclick: (e) => remove(e.currentTarget.parentNode) }, '✕'));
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
