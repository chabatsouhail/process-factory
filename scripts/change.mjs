// What a change touched. When a confirmed phase is reopened and confirmed
// again, the orchestrator compares its files with the copy it kept of the
// confirmation before, and names what changed by id. A later phase that names
// none of those ids, and whose own files did not change, is carried without
// running again. A change that cannot be tied to an id is "wide": it reaches
// everything after it. Nothing here guesses: when in doubt, the change is wide.
// The code of the build is read differently ("byFile"): a line of code often
// names no id, so a passage without one counts for every id its file names,
// and a file that names none changes nothing another phase was made from.
// No dependencies beyond Node itself.

export const ID_PATTERN = /\b(?:MSG|OUT|EX|EV|RC|RK|AS|TK|SL|WK|DQ|[EAWSRTOCQXM])-\d{2,}\b/g;
const ID_ONE = /^(?:MSG|OUT|EX|EV|RC|RK|AS|TK|SL|WK|DQ|[EAWSRTOCQXM])-\d{2,}$/;
// Keys of a JSON file that change by themselves and say nothing about the work.
const IGNORED_KEYS = new Set(['version', 'workshop_spec', '_note']);
const MAX_DIFF_CELLS = 6000000;

export const idsIn = (text) => [...new Set(String(text).match(ID_PATTERN) || [])];

function stable(node) {
  if (Array.isArray(node)) return `[${node.map(stable).join(',')}]`;
  if (node && typeof node === 'object') return `{${Object.keys(node).sort().map((k) => `${JSON.stringify(k)}:${stable(node[k])}`).join(',')}}`;
  return JSON.stringify(node === undefined ? null : node);
}

// Takes every numbered item out of a JSON value: an object with an "id" that
// is a workshop id, or the value under a key that is one. Returns what is left,
// with each item replaced by a mark, and fills `items` with id -> content.
function strip(node, items, top = false) {
  if (Array.isArray(node)) {
    const list = node.map((v) => strip(v, items));
    // A list of items only: which ones it holds is told by the items themselves.
    return list.length && list.every((v) => v && typeof v === 'object' && v.$item) ? { $items: true } : list;
  }
  if (node && typeof node === 'object') {
    const copy = {};
    for (const [k, v] of Object.entries(node)) {
      if (top && IGNORED_KEYS.has(k)) continue;
      if (ID_ONE.test(k)) { items.set(k, stable(strip(v, items))); continue; }
      copy[k] = strip(v, items);
    }
    if (typeof node.id === 'string' && ID_ONE.test(node.id)) {
      // The same id twice in one file: both contents count.
      items.set(node.id, items.has(node.id) ? `${items.get(node.id)}\n${stable(copy)}` : stable(copy));
      return { $item: node.id };
    }
    return copy;
  }
  return node;
}

function jsonChange(oldText, newText) {
  let a;
  let b;
  try { a = oldText === null ? null : JSON.parse(oldText); b = newText === null ? null : JSON.parse(newText); } catch { return { ids: [], wide: 'it is not valid JSON on one side, so its change cannot be read' }; }
  const before = new Map();
  const after = new Map();
  const restA = a === null ? null : stable(strip(a, before, true));
  const restB = b === null ? null : stable(strip(b, after, true));
  const ids = new Set();
  for (const [id, sig] of before) if (after.get(id) !== sig) ids.add(id);
  for (const id of after.keys()) if (!before.has(id)) ids.add(id);
  // A file that came or went counts by its items; one with none is wide.
  const outside = a === null || b === null ? !ids.size : restA !== restB;
  return { ids: [...ids], wide: outside ? 'something changed outside any numbered item' : null };
}

// The runs of lines that differ between two texts: [{ oldStart, oldEnd, newStart, newEnd }], ends excluded.
function hunks(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const n = endA - start;
  const m = endB - start;
  if (!n && !m) return [];
  if (!n || !m || n * m > MAX_DIFF_CELLS) return [{ oldStart: start, oldEnd: endA, newStart: start, newEnd: endB }];
  // Longest common subsequence of the middle, by rows.
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    table[i * width + j] = a[start + i] === b[start + j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
  }
  const out = [];
  let i = 0;
  let j = 0;
  let open = null;
  const close = () => { if (open) { out.push({ oldStart: start + open.i, oldEnd: start + i, newStart: start + open.j, newEnd: start + j }); open = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) { close(); i++; j++; continue; }
    if (!open) open = { i, j };
    if (j < m && (i === n || table[i * width + j + 1] >= table[(i + 1) * width + j])) j++; else i++;
  }
  close();
  return out;
}

const isBinary = (buf) => buf !== null && buf.subarray(0, 8000).includes(0);

// The heading a line of a Markdown text stands under, or '' above the first.
function headingAt(lines, index) {
  for (let k = Math.min(index, lines.length - 1); k >= 0; k--) if (/^#{1,6}\s/.test(lines[k])) return lines[k];
  return '';
}

function textChange(oldText, newText, markdown) {
  const a = oldText === null ? [] : oldText.split(/\r?\n/);
  const b = newText === null ? [] : newText.split(/\r?\n/);
  const ids = new Set();
  let wide = null;
  for (const h of hunks(a, b)) {
    const lines = [...a.slice(h.oldStart, h.oldEnd), ...b.slice(h.newStart, h.newEnd)];
    if (!lines.some((l) => l.trim())) continue; // blank lines only
    let found = idsIn(lines.join('\n'));
    // In a Markdown file a passage belongs to the heading it stands under.
    if (!found.length && markdown) found = [...new Set([...idsIn(headingAt(a, h.oldStart)), ...idsIn(headingAt(b, h.newStart))])];
    if (!found.length) { wide = wide || `a passage changed that names no id (near line ${h.newStart + 1})`; continue; }
    for (const id of found) ids.add(id);
  }
  return { ids: [...ids], wide };
}

// What changed between two sets of files, each a Map of relative path -> Buffer.
// Returns { ids, wide: [reasons], files: { added, changed, removed } }.
export function changeBetween(before, after, { byFile = false } = {}) {
  const ids = new Set();
  const wide = [];
  const files = { added: [], changed: [], removed: [] };
  const names = [...new Set([...before.keys(), ...after.keys()])].sort();
  for (const rel of names) {
    const a = before.has(rel) ? before.get(rel) : null;
    const b = after.has(rel) ? after.get(rel) : null;
    if (a !== null && b !== null && a.equals(b)) continue;
    files[a === null ? 'added' : b === null ? 'removed' : 'changed'].push(rel);
    let result;
    if (isBinary(a) || isBinary(b)) result = { ids: [], wide: 'it is not a text file' };
    else {
      const oldText = a === null ? null : a.toString('utf8');
      const newText = b === null ? null : b.toString('utf8');
      result = /\.json$/i.test(rel) ? jsonChange(oldText, newText) : textChange(oldText, newText, /\.(md|markdown)$/i.test(rel));
    }
    for (const id of result.ids) ids.add(id);
    if (result.wide && byFile) { if (!isBinary(a) && !isBinary(b)) for (const id of idsIn(`${a === null ? '' : a.toString('utf8')}\n${b === null ? '' : b.toString('utf8')}`)) ids.add(id); }
    else if (result.wide) wide.push(`${rel}: ${result.wide}`);
  }
  return { ids: [...ids].sort(), wide, files };
}
