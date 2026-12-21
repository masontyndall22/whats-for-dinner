// APP FILE: the rules for sharing recipes between groups. The Worker imports this file too.
import { keyOf } from './format.js';

// A group can't have two recipes with the same name, so a second "Chili" is saved as "Chili from The Parkers".
export function copyTitle(title, from, taken) {
  if (!taken.some((t) => keyOf(t) === keyOf(title))) return title;
  const tail = ` from ${from}`;
  return title.slice(0, 120 - tail.length).trim() + tail;
}

// Under a recipe's name: whose it was, or where it's been shared. '' for the rest.
export function sharedText(r) {
  const to = r.sharedWith || [];
  return r.from ? `From ${r.from}` : to.length === 1 ? `Shared with ${to[0].name}` : to.length ? `Shared with ${to.length} groups` : '';
}

// "Sam, The Parkers", or just the group when the sender hasn't entered a name.
export const sender = (s) => [s.fromName, s.fromGroup].filter(Boolean).join(', ');
