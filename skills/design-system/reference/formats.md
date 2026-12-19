# Design system file formats

Paths under `factory/` unless stated.

## The shared system: `design-system/`

`init` creates the folder from an empty template (version 0). The first design direction of the workspace builds version 1.

### `design-system/system.json`

```json
{
  "version": 1,
  "brand": {
    "name":      { "value": "Atelier Martin", "source": "profile.md" },
    "logo":      { "value": "design-system/assets/logo.svg", "source": "laundry/notes/01-2026-03-04-intake.md" },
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

- `version` is a whole number. Raise it by one whenever anything in the folder changes, and add a changelog line.
- Every brand fact (`name`, `logo`, `colours`, `typefaces`, `tone`) has a `value` and a `source`. The source is `profile.md`, a notes file given from the factory folder (`<slug>/notes/<file>`), or `assumption`. An assumption carries `confirmed_words`: the user's own reply, exactly. A value may be "none" when the user said so (no logo, for example).
- Asset files such as the logo live in `design-system/assets/`.

### `design-system/tokens.json`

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

### `design-system/components.md`

One section per component: purpose, anatomy, states (default, focus, pressed, disabled, loading, error), when to use it and when not, accessibility notes (label, role, keyboard), touch size per device, and the tokens it uses.

### `design-system/patterns.md`

One section per interaction pattern: the problem, the pattern, an example, and the components it uses. At least: a list that shows first what needs action, confirming an irreversible step, a refused action and its message, empty, loading and error states, working offline and catching up, choosing among many, entering a number or a date on a phone.

### `design-system/content-guide.md`

Voice and tone; the message formula (what happened, then what to do, never blame, never a code); capitalisation; numbers, money, dates and times; per interface language, with examples.

### `design-system/preview/index.html`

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

### `messages.json`

```json
{
  "languages": ["fr"],
  "messages": [
    { "id": "MSG-01", "covers": ["R-03"], "text": { "fr": "Seul le responsable de l'employé peut décider. Transmettez la demande à votre responsable." } },
    { "id": "MSG-02", "covers": ["EX-02"], "text": { "fr": "Le paiement a échoué. Vérifiez la carte ou choisissez un autre moyen." } }
  ]
}
```

- Ids `MSG-01` onward, unique. `covers` lists the spec ids the message speaks for.
- `text` is one string per interface language.
- Every system rule of kind validation, permission, constraint or policy, and every exception, is covered by at least one message. Other rules may have messages too.
- Screens mark where a message appears with `data-message="MSG-01"`. Code names the id next to the message. Operator guides explain each message by id.

### `system-lock.json`

```json
{ "version": 1, "digest": "<the digest printed by: factory.mjs system>" }
```

Written last, after the final change to the shared system.
