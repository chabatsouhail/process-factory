# Design system file formats

Paths under `factory/` unless stated.

## The design system: `<slug>/design/direction/system/`

Every solution has its own copy of the system, in this folder. `begin` of the design direction fills it with the latest published version, or with an empty template (version 0) when nothing is published yet. The first design direction of the workspace builds version 1. The files below are the same in a solution's copy and in a published version (`design-system/versions/v<N>/`). Only the design lead edits the copy, and nobody edits a published version.

### `system.json`

```json
{
  "version": 1,
  "brand": {
    "name":      { "value": "Atelier Martin", "source": "profile.md" },
    "logo":      { "value": "assets/logo.svg", "source": "laundry/notes/01-2026-03-04-intake.md" },
    "colours":   { "value": "deep green #1f5f4a and white", "source": "profile.md" },
    "typefaces": { "value": "the system font of each device", "source": "assumption", "confirmed_words": "Yes, the phone's own font is fine." },
    "tone":      { "value": "plain, polite, short", "source": "profile.md" }
  },
  "interface_languages": ["fr", "ar"],
  "changelog": [
    { "version": 1, "solution": "laundry", "summary": "First version: brand, tokens, 14 components, 9 patterns." }
  ]
}
```

- `version` is a whole number. When the copy differs from the published version it started from, set it to the latest published number plus one and add a changelog line with that number, the solution and a summary. The orchestrator refuses any other number.
- Every brand fact (`name`, `logo`, `colours`, `typefaces`, `tone`) has a `value` and a `source`. The source is `profile.md`, a notes file given from the factory folder (`<slug>/notes/<file>`), or `assumption`. An assumption carries `confirmed_words`: the user's own reply, exactly. A value may be "none" when the user said so (no logo, for example).
- Asset files such as the logo live in `assets/` inside the copy, and the logo's value is its path from there.

### `tokens.json`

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

The orchestrator generates the tokens file of the prototype and of the code from this file. Every value becomes a CSS custom property named by its path: `color.brand.light` becomes `--color-brand-light`, `space.4` becomes `--space-4`, `type.body.size` becomes `--type-body-size`. Solution-only tokens (`design/direction/tokens.json`, then `design/prototype/tokens.json`) are laid over it in the same format.

### `components.md`

One `## ` section per component, the heading being its name: purpose, anatomy, states (default, focus, pressed, disabled, loading, error), when to use it and when not, accessibility notes (label, role, keyboard), touch size per device, and the tokens it uses.

### `patterns.md`

One `## ` section per interaction pattern: the problem, the pattern, an example, and the components it uses. At least: a list that shows first what needs action, confirming an irreversible step, a refused action and its message, empty, loading and error states, working offline and catching up, choosing among many, entering a number or a date on a phone.

### `content-guide.md`

In `## ` sections: voice and tone; the message formula (what happened, then what to do, never blame, never a code); capitalisation; numbers, money, dates and times; per interface language, with examples.

The orchestrator compares versions by these sections: a section with a new heading is an addition, and a section whose text changed or that is gone is a change. So keep one thing per section and do not rename a heading in passing.

### `preview/index.html`

Every token and component rendered, in plain HTML and CSS, opened by double click.

## The solution direction: `<slug>/design/direction/`

| File | Holds |
| --- | --- |
| `interaction.md` | Principles per human actor and device, from the spec's work context, and the system patterns each actor relies on most |
| `visual.md` | The visual direction: how the system is applied here, and any solution-only additions with the reason they stay out of the shared system |
| `tokens.json` | Optional. Solution-only tokens, same format as the shared tokens |
| `content-guide.md` | This solution's content: the glossary terms as they appear on screen, sample data rules, anything the shared guide leaves open |
| `messages.json` | The message catalog |
| `system-lock.json` | The pin |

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

The pin: the version and digest of the system this solution is designed against. The orchestrator writes it when the design direction is submitted, and again when the user adopts a newer version.

## The wording: `<slug>/design/wireframes/messages.json`

```json
{
  "messages": {
    "MSG-01": { "fr": "Seul le responsable de l'employé peut décider. Transmettez la demande à votre responsable." },
    "MSG-02": { "fr": "Le paiement a échoué. Vérifiez la carte ou choisissez un autre moyen." }
  }
}
```

- Written by the solution designer at the wireframes stage: one text per message of the catalog and per language of the catalog, no more and no fewer. A message that is not in the catalog cannot be worded here: it is added to the catalog first, in the design direction.
- This file is the one source of every message's words. Wireframes and prototype show them exactly, marked `data-message="MSG-01"`. The orchestrator generates the code's messages file from it. Operator guides quote it.
- A change of wording is a change to the wireframes stage.

## Additions: `design/wireframes/additions.md`, `design/prototype/additions.md`

Only when a stage needs something the direction lacks. One `## ` section per addition:

```markdown
## Signature pad
- Kind: component
- Used on: delivery-confirm.html (TK-04)
- Why nothing in the system serves: the system has no way to capture a handwritten signature.
- Reuse: another solution with proof of delivery would want it. Candidate for the shared system.
```

Kind is component, pattern or token. A token's value goes in `design/prototype/tokens.json`, in the format of the shared tokens. The design lead approves or fails each addition in its audit of the stage.
