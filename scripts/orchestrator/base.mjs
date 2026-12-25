// What is fixed for every command: the names, the limits and the patterns the
// other files share, and what one command keeps while it runs.
import { Tampered } from '../lib.mjs';

// What one command keeps while it runs. One object, so that every file of
// the orchestrator reads and sets the same values.
export const live = { recordNotice: '', dryRun: false, pendingSave: null, currentCommand: null, lastCtx: null, takeoverNotice: '' };
export class Refusal extends Error {}
// A solution's state. A machine that never wrote it compares it first with the
// last one saved on the server; after that its own signature vouches for it.
export class NotTheSaved extends Tampered {}
// What a copy holds, said so that nothing rides along unseen.
export const COPY_HOLDS = 'A copy holds only what the build plan names: the files under its code and test folders, and the single files listed under "project_files".';
export const COPY_HINT = `${COPY_HOLDS} If the product needs another file to be set up or tested (a package file at the top of the project, for example), the Solution Architect names it there: reopen the architecture.`;
export const BRAND_SECTION = `## Brand

Brand facts are the user's, like domain facts. Write them in their words. The Head of Design builds the design system from them and never invents one.

- Name as shown to users: open
- Logo (file path): open
- Colours: open
- Typefaces: open
- Tone of voice: open
`;
export const PROFILE_TEMPLATE = `# Workshop profile

Standing technology defaults. Every solution in this workspace starts from them, and every agent reads this file.
Write what is fixed. Leave a line as "open" to let the workshop recommend from the research.

- Where products run (say it in plain words; a website, a phone app and a program in a terminal are three of many answers): open
- Stack (language, framework, database): open
- Hosting and release (where products live and how a release reaches the people who use them): open
- Interface language(s): open
- Code conventions: open
- Constraints that always apply (client hosting, offline use, the devices people use): none stated

${BRAND_SECTION}`;
