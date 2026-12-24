// Which parts of what reaches the prompt hook are the user's own words. Kept
// apart, with nothing imported, because two things read it: the rules of the
// guard, and the small program around them that still works when they do not.

// Turns that Claude Code starts by itself also reach this hook. They are not
// the user writing, so they are neither counted nor kept.
const NOT_THE_USER = /^\s*<(task-notification|system-reminder)\b/i;

// In a claude.ai project, what the person writes reaches the session inside an
// envelope, beside words of other sessions. Only the person's own parts are
// theirs; an envelope without any is not the user writing.
// Each part is one message of theirs. A message that another session passes
// on was written earlier than it arrives here: when the envelope says when,
// that time is kept, so that an old "yes" cannot confirm what was shown later.
const ENVELOPE = /<coordinator-relay>|<wake\b[^>]*>/i;
function writtenAt(tag, arrived) {
  const m = tag.match(/\b(?:at|ts|time|sent[-_]at|written[-_]at|timestamp|created[-_]at)="([^"]+)"/i);
  if (!m) return arrived;
  const raw = m[1].trim();
  const ms = /^\d{10}(\.\d+)?$/.test(raw) ? Number(raw) * 1000 : /^\d{13}$/.test(raw) ? Number(raw) : Date.parse(raw);
  // A time that cannot be read, or one in the future, says nothing.
  return Number.isFinite(ms) && ms > 0 && ms <= Date.parse(arrived) ? new Date(ms).toISOString() : arrived;
}
export function theUsersMessages(prompt, arrived) {
  const real = (m) => m.text.trim() && !NOT_THE_USER.test(m.text);
  if (!ENVELOPE.test(prompt)) return [{ text: prompt, at: arrived }].filter(real);
  const parts = [];
  const plain = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').trim();
  const take = (m) => parts.push({ index: m.index, text: plain(m[2]), at: writtenAt(m[1], arrived) });
  for (const m of prompt.matchAll(/(<cited\b[^>]*\bauthor="user"[^>]*>)([\s\S]*?)<\/cited>/gi)) take(m);
  for (const m of prompt.matchAll(/(<message\b(?=[^>]*\bfrom="human")(?=[^>]*\btrust="principal")[^>]*>)([\s\S]*?)<\/message>/gi)) take(m);
  return parts.filter(real).sort((a, b) => a.index - b.index).map(({ text, at }) => ({ text, at }));
}
