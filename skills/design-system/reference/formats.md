# Design system file formats

Paths under `workshop/` unless stated.

## The design system, in two parts

Every solution has its own copy of the system, in two folders. The stage that owns a part fills it at `begin` with that part of the latest published version, or with an empty template (version 0) when nothing is published yet. The files are the same in a solution's copy and in a published version (`design-system/versions/v<N>/rules/` and `design-system/versions/v<N>/look/`). Only the Head of Design edits a copy, during the stage that owns it, and nobody edits a published version.

| Part | Solution's copy | Stage | Files |
| --- | --- | --- | --- |
| Rules | `<slug>/design/direction/system/` | design-direction | `system.json`, `patterns.md`, `content-guide.md` |
| Look | `<slug>/design/visual/system/` | visual-system | `look.json`, `tokens.json`, `components.md`, `preview/index.html`, `assets/` |

### `system.json` (rules)

```json
{
  "version": 1,
  "brand": {
    "name": { "value": "Atelier Martin", "source": "profile.md" },
    "tone": { "value": "plain, polite, short", "source": "profile.md" }
  },
  "interface_languages": ["fr", "ar"],
  "changelog": [
    { "version": 1, "solution": "laundry", "summary": "First rules: 9 patterns, content guide in two languages." }
  ]
}
```

### `look.json` (look)

```json
{
  "version": 2,
  "brand": {
    "logo":      { "value": "assets/logo.svg", "source": "laundry/notes/01-2026-03-04-intake.md" },
    "colours":   { "value": "deep green #1f5f4a and white", "source": "profile.md" },
    "typefaces": { "value": "the system font of each device", "source": "assumption", "confirmed_words": "Yes, the phone's own font is fine." }
  },
  "changelog": [
    { "version": 2, "solution": "laundry", "summary": "First look: brand, tokens, the 14 components the wireframes use." }
  ]
}
```

- `version` is a whole number: the version of the shared system in which this part last changed. When the copy differs from the published version it started from, set it to the latest published number plus one and add a changelog line with that number, the solution and a summary. The orchestrator refuses any other number. One line of numbers covers both parts, so the first look of a workspace is normally version 2.
- Every brand fact has a `value` and a `source`: `name` and `tone` in `system.json`, `logo`, `colours` and `typefaces` in `look.json`. The source is `profile.md`, a notes file given from the workshop folder (`<slug>/notes/<file>`), or `assumption`. An assumption carries `confirmed_words`: the user's own reply, exactly. A value may be "none" when the user said so (no logo, for example).
- Asset files such as the logo live in `assets/` inside the look, and the logo's value is its path from there.

### `tokens.json` (look)

```json
{
  "color": {
    "brand":      { "light": "#1f5f4a", "dark": "#7fc7ad" },
    "text":       { "light": "#1a1a1a", "dark": "#f2f2f2" },
    "surface":    { "light": "#ffffff", "dark": "#121212" },
    "danger":     { "light": "#b42318", "dark": "#f97066" }
  },
  "type":      { "body": { "size": "16px", "line": "24px", "weight": 400 }, "title": { "size": "22px", "line": "28px", "weight": 600 } },
  "space":     { "1": "4px", "2": "8px", "3": "12px", "4": "16px", "6": "24px" },
  "radius":    { "control": "8px", "card": "12px" },
  "elevation": { "card": "0 1px 2px rgba(0,0,0,.12)" },
  "touch":     { "phone": "48px", "tablet": "44px", "desktop": "32px" }
}
```

Names say what a token is for, not what it looks like. Each colour pair meets contrast for the place it is used.

The orchestrator generates the tokens file of the prototype and of the code from this file. Every value becomes a CSS custom property named by its path: `color.brand.light` becomes `--color-brand-light`, `space.4` becomes `--space-4`, `type.body.size` becomes `--type-body-size`. Solution-only tokens (`design/visual/tokens.json`, then `design/prototype/tokens.json`) are laid over it in the same format.

### `components.md` (look)

One `## ` section per component the screens use, the heading being its name: purpose, anatomy, states (default, focus, pressed, disabled, loading, error), when to use it and when not, accessibility notes (label, role, keyboard), touch size per device, and the tokens it uses.

### `patterns.md` (rules)

One `## ` section per interaction pattern: the problem, the pattern, an example, and the kinds of control it needs, named in plain words. A pattern describes behaviour and sets no colour, size or spacing. At least: a list that shows first what needs action, confirming an irreversible step, a refused action and its message, empty, loading and error states, working offline and catching up, choosing among many, entering a number or a date on a phone.

### `content-guide.md` (rules)

In `## ` sections: voice and tone; the message formula (what happened, then what to do, never blame, never a code); capitalisation; numbers, money, dates and times; per interface language, with examples.

The orchestrator compares versions by these sections: a section with a new heading is an addition, and a section whose text changed or that is gone is a change. So keep one thing per section and do not rename a heading in passing.

### `preview/index.html` (look)

Every token and component rendered, in plain HTML and CSS, opened by double click.

## The solution direction: `<slug>/design/direction/`

| File | Holds |
| --- | --- |
| `interaction.md` | Principles per human actor and device, from the spec's work context, and the system patterns each actor relies on most |
| `content-guide.md` | This solution's content: the glossary terms as they appear on screen, sample data rules, anything the shared guide leaves open |
| `messages.json` | The message catalog |
| `system-lock.json` | The pin for the rules |

## The solution's visual design: `<slug>/design/visual/`

| File | Holds |
| --- | --- |
| `visual.md` | The component inventory, then the visual direction: how the look is applied here, and any solution-only additions with the reason they stay out of the shared system |
| `tokens.json` | Optional. Solution-only tokens, same format as the shared tokens |
| `system-lock.json` | The pin for the look |

The inventory in `visual.md` is one table:

```markdown
| Component | Used on | States shown | Styling |
| --- | --- | --- | --- |
| Status badge | orders-list.html (TK-01), order.html (TK-02) | received, ready, late | added to the system in version 2 |
| Signature pad | delivery-confirm.html (TK-04) | empty, signed | solution-only |
```

### `messages.json` (the catalog)

```json
{
  "languages": ["fr"],
  "messages": [
    { "id": "MSG-01", "covers": ["R-03"], "says": "Only the employee's own supervisor may decide. Tell them to pass the request on to that supervisor." },
    { "id": "MSG-02", "covers": ["EX-02"], "says": "The payment failed. Tell them to check the card or choose another means." }
  ]
}
```

- `languages` lists the interface languages of this solution as short codes. They are the interface language of the spec, and every message is worded in each of them.
- Ids `MSG-01` onward, unique. `covers` lists the spec ids the message speaks for.
- `says` is one plain sentence on what the message must tell the person: what happened and what to do. It is a brief for the wording, not the wording.
- Every system rule of kind validation, permission, constraint or policy, and every exception, is covered by at least one message. Other rules may have messages too.

### `system-lock.json`

```json
{ "version": 1, "digest": "..." }
```

A pin: the version and digest of one part of the system this solution is designed against. There is one for the rules (`design/direction/system-lock.json`) and one for the look (`design/visual/system-lock.json`). The orchestrator writes each when its stage is submitted, and again when the user adopts a newer version.

## The wording: `<slug>/design/wireframes/messages.json`

```json
{
  "messages": {
    "MSG-01": { "fr": "Seul le responsable de l'employé peut décider. Transmettez la demande à votre responsable." },
    "MSG-02": { "fr": "Le paiement a échoué. Vérifiez la carte ou choisissez un autre moyen." }
  }
}
```

- Written by the UX Designer at the wireframes stage: one text per message of the catalog and per language of the catalog, no more and no fewer. A message that is not in the catalog cannot be worded here: it is added to the catalog first, in the design direction.
- This file is the one source of every message's words. Wireframes and prototype show them exactly, marked `data-message="MSG-01"`. The orchestrator generates the code's messages file from it. Operator guides quote it.
- A change of wording is a change to the wireframes stage.

## Additions: `design/wireframes/additions.md`, `design/prototype/additions.md`

Only when a stage needs something the system lacks: an interaction pattern at the wireframes, a component, pattern or token at the prototype. One `## ` section per addition:

```markdown
## Signature pad
- Kind: component
- Used on: delivery-confirm.html (TK-04)
- Why nothing in the system serves: the system has no way to capture a handwritten signature.
- Reuse: another solution with proof of delivery would want it. Candidate for the shared system.
```

Kind is component, pattern or token. A token's value goes in `design/prototype/tokens.json`, in the format of the shared tokens. The Head of Design approves or fails each addition in its audit of the stage. A component the wireframes use needs no addition: the visual design system stage styles it.

## interface.json (the interface, and the form of phases 4 to 6)

`design/direction/interface.json`, written by the Head of Design in the design direction and read by every later design phase, by the orchestrator and by the user at confirmation.

```json
{
  "interface": "In plain words: who or what exchanges with the product, where, and how they give it something and get something back. Taken from technology.interface of the spec.",
  "answers": {
    "wireframes":    { "form": "", "why": "", "open": "design/wireframes/<file>" },
    "visual-system": { "form": "", "why": "", "open": "design/visual/<file>" },
    "prototype":     { "form": "", "why": "", "open": "design/prototype/<file>" }
  }
}
```

- `form`: in a few words, the form this phase's answer takes for this product. It is chosen for the product and written in your own words; there is no list to pick from.
- `why`: why that form lets the people it is for judge the answer. The user reads it.
- `open`: the file a person opens first, inside that phase's folder. A file ending in `.html` is shown on the review page as pages to click through and is held to everything `stages.md` says about screens; any other file is shown as it is written. Left out, it is the usual page of a product with screens.
- A phase whose question truly does not apply is written `{ "applies": false, "why": "..." }`. The phase then holds `does-not-apply.md` in its folder, with the reason in full.

Two illustrations, which are not a complete list. A product people use through pages in a browser: `"form": "grey-box screens as HTML pages"`, `"open": "design/wireframes/index.html"`. A program used by typing commands: `"form": "an annotated transcript of every command, what is typed and what comes back, in every state"`, `"open": "design/wireframes/session.md"`.

The orchestrator refuses the design direction without this file, with an `interface` that is missing, or with a phase that has neither a form with its reason nor a reason for not applying.
