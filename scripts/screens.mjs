// The sizes a product is looked at in: those of the things its users really
// have, as the spec names them under technology.devices.
//
//   { "name": "the operator's own phone", "kind": "phone" }
//   { "name": "the wall display in the hall", "kind": "other", "size": "1080x1920" }
//   { "name": "the label printer", "kind": "none" }
//
// "size" is the width and height a page gets there, in CSS pixels, when it is
// known. Without it the smallest and the largest usual size of that kind
// stand in: what fits both fits what lies between, as far as code can say.
export const DEVICE_KINDS = ['phone', 'tablet', 'computer', 'other', 'none'];
const USUAL = {
  phone: [[360, 740], [430, 932]],
  tablet: [[768, 1024], [1180, 820]],
  computer: [[1280, 720], [1920, 1080]],
};
const TOUCH = new Set(['phone', 'tablet']);
// Specs written before devices had a kind say it in words.
const IN_WORDS = [
  ['phone', /phone|\bmobile\b|\bhandset\b|\bandroid\b/i],
  ['tablet', /\btablets?\b|\bipads?\b/i],
  ['computer', /\bpcs?\b|computer|laptop|desktop|notebook|workstation|\bmacs?\b|\bmacbook\b/i],
];
const text = (v) => (typeof v === 'string' ? v.trim() : '');
export const parseSize = (v) => { const m = /^(\d{2,5})\s*[x×]\s*(\d{2,5})$/i.exec(text(v)); return m && Number(m[1]) >= 120 && Number(m[2]) >= 120 ? [Number(m[1]), Number(m[2])] : null; };

// One device: { name, kinds, size, problem }.
export function readDevice(d) {
  if (typeof d === 'string') {
    const kinds = IN_WORDS.filter(([, re]) => re.test(d)).map(([k]) => k);
    return { name: d.trim(), kinds, size: null, problem: kinds.length ? null : `Device "${d.trim()}" does not say what kind of thing it is. ${DEVICES_HELP}` };
  }
  const name = text(d && d.name);
  if (!name) return { name: '(no name)', kinds: [], size: null, problem: `A device has no name. ${DEVICES_HELP}` };
  const size = parseSize(d.size);
  const said = d.size !== undefined && text(d.size) !== '';
  let problem = null;
  if (!DEVICE_KINDS.includes(d.kind)) problem = `Device "${name}" has the kind "${text(d.kind)}". ${DEVICES_HELP}`;
  else if (said && !size) problem = `Device "${name}" has the size "${text(d.size)}". A size is its width and height in CSS pixels, such as "1080x1920".`;
  else if (d.kind === 'other' && !size) problem = `Device "${name}" is of the kind "other", so its size is asked for: "size": "<width>x<height>", in CSS pixels. The user knows the thing: ask what it is, and work the size out from its model.`;
  return { name, kinds: DEVICE_KINDS.includes(d.kind) ? [d.kind] : [], size, problem };
}
export const DEVICES_HELP = 'Each entry reads { "name": "<whose, and what it is>", "kind": "phone | tablet | computer | other | none", "size": "<width>x<height>" }. "none" is for a thing no page is shown on. "size" is given when it is known, and always for "other".';
export const deviceNames = (spec) => (Array.isArray(spec && spec.technology && spec.technology.devices) ? spec.technology.devices : []).map((d) => { const r = readDevice(d); return `${r.name}${r.size ? ` (${r.size[0]} by ${r.size[1]})` : ''}`; });

// The sizes every place is opened at: [{ width, height, kind, touch, of: [device] }],
// the narrowest first. A device nobody can place is looked at as a phone and
// as a computer, never left out.
export function screenSizes(spec) {
  const sizes = new Map();
  const add = ([width, height], kind, name) => {
    const key = `${width}x${height}`;
    if (!sizes.has(key)) sizes.set(key, { width, height, kind, touch: TOUCH.has(kind), of: [] });
    if (!sizes.get(key).of.includes(name)) sizes.get(key).of.push(name);
  };
  const devices = Array.isArray(spec && spec.technology && spec.technology.devices) ? spec.technology.devices : [];
  for (const d of devices) {
    const r = readDevice(d);
    if (r.kinds.includes('none')) continue;
    if (r.size) { add(r.size, r.kinds[0] || 'other', r.name); continue; }
    const kinds = r.kinds.filter((k) => USUAL[k]);
    for (const k of kinds.length ? kinds : ['phone', 'computer']) for (const s of USUAL[k]) add(s, k, r.name);
  }
  if (!sizes.size) for (const k of ['phone', 'computer']) for (const s of USUAL[k]) add(s, k, 'no device is named in the spec');
  return [...sizes.values()].sort((a, b) => a.width - b.width || a.height - b.height);
}
export const sizeLabel = (s) => `${s.width} by ${s.height}`;
