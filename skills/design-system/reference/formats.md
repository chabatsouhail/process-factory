# Design system file formats

Paths under `workshop/` unless stated. The names of files and keys are fixed, because scripts read them. Every value shown in an example is a placeholder between `<` and `>`, or a sample: write this product's own.

## The design system, in two parts

Every solution has its own copy of the system, in two folders. The stage that owns a part fills it at `begin` with that part of the latest published version, or with an empty template (version 0) when nothing is published yet. The files are the same in a solution's copy and in a published version (`design-system/versions/v<N>/rules/` and `design-system/versions/v<N>/look/`). Only the Head of Design edits a copy, during the stage that owns it, and nobody edits a published version. The two parts and their files [complete]:

| Part | Solution's copy | Stage | Files |
| --- | --- | --- | --- |
| Rules | `<slug>/design/direction/system/` | design-direction | `system.json`, `patterns.md`, `content-guide.md` |
| Look | `<slug>/design/visual/system/` | visual-system | `look.json`, `tokens.json`, `components.md`, `preview/index.html`, `assets/` |

### `system.json` (rules)

```json
{
  "version": 1,
  "brand": {
    "name": { "value": "<the name as users see it>", "source": "profile.md" },
    "tone": { "value": "<how the product speaks, in the user's words>", "source": "profile.md" }
  },
  "interface_languages": ["<a language code>"],
  "changelog": [
    { "version": 1, "solution": "<slug>", "summary": "<what this version brought>" }
  ]
}
```

### `look.json` (look)

```json
{
  "version": 2,
  "brand": {
    "<a name of the product's own for one thing that makes it recognisable>": { "value": "<what it is, or the path of its file under assets/>", "source": "<slug>/notes/<the note where the user gave it>" },
    "<another>": { "value": "<what it is>", "source": "profile.md" },
    "<one the user did not give>": { "value": "<the neutral starting point proposed>", "source": "assumption", "confirmed_words": "<the user's own reply, exactly>" }
  },
  "changelog": [
    { "version": 2, "solution": "<slug>", "summary": "<what this version brought>" }
  ]
}
```

What the fields mean [complete]:

- `version` is a whole number: the version of the shared system in which this part last changed. When the copy differs from the published version it started from, set it to the latest published number plus one and add a changelog line with that number, the solution and a summary. The orchestrator refuses any other number. One line of numbers covers both parts, so the first look of a workspace is normally version 2.
- Every brand fact has a `value` and a `source`. In `system.json` the two keys are fixed: `name` and `tone`. In `look.json` the keys are the product's own, one or more: each names one thing that makes the product recognisable, found by the three questions of the method. The empty template carries `logo`, `colours` and `typefaces`, because most products with screens have those three; rename, remove or add to them so that the keys say what this product has. The source is `profile.md`, a notes file given from the workshop folder (`<slug>/notes/<file>`), or `assumption`. An assumption carries `confirmed_words`: the user's own reply, exactly. A value may be "none" when the user said so.
- A file the user handed over lives in `assets/` inside the look, and the fact's value is its path from there.

### `tokens.json` (look)

Groups of named values, as deep as the look needs. The form is fixed: a group is an object, a value is a string or a number at the end of a path. The groups and names are this look's own. Which values does the look of this product set, so that everything in the interface takes them from one place? One group per kind of value. The example is the form for a product with screens in two themes; a product that prints, speaks or writes to a terminal has other groups (the width of a line, the pace of speech, the marks that set an error apart).

```json
{
  "color": {
    "<what it is for>": { "light": "<value>", "dark": "<value>" }
  },
  "type":  { "<what it is for>": { "size": "<value>", "line": "<value>", "weight": 400 } },
  "space": { "1": "<value>", "2": "<value>" },
  "touch": { "<a way the product is used>": "<the smallest size of what is touched>" }
}
```

Names say what a token is for, not what it looks like. Each value the direction's rules ask for an actor (a contrast, a size) is met by a token, and the token says which.

The orchestrator generates the tokens file of the prototype and of the code from this file. Every value becomes a CSS custom property named by its path: `color.brand.light` becomes `--color-brand-light`, `space.4` becomes `--space-4`, `type.body.size` becomes `--type-body-size`. Solution-only tokens (`design/visual/tokens.json`, then `design/prototype/tokens.json`) are laid over it in the same format.

### `components.md` (look)

One `## ` section per row of the inventory, the heading being its name. Each section says [complete]: what it is for; what it is made of; every state the wireframes show it in, and how each state is told apart; when to use it and when not; what it must do for a person who cannot use it the way most do, and how that person operates it; the size of what is operated, for each way the product is used; and the tokens it uses. The states are the ones the wireframes found for this product. Default, focus, pressed, disabled, loading and error are the states a control on a screen most often has; a component here has the states this product shows it in, which may be fewer or others.

### `patterns.md` (rules)

One `## ` section per interaction pattern: the problem, the pattern, an example, and the kinds of control it needs, named in plain words. A pattern describes behaviour and sets no colour, size or spacing.

Which patterns? One for every situation a person meets more than once in the products of this workspace, found from the spec as the method says: where a rule can refuse, where an exception arises, where a step waits, where a step cannot be undone, where a person picks from many or from none, where the work can be interrupted. There is no minimum set. Situations that products have often had `[starting points]`:

- A collection of items, some of which need action now.
- A step that cannot be undone.
- A refused action and its message.
- Nothing to show yet, waiting, something went wrong.
- No connection, and catching up afterwards.
- Choosing one among many.
- Entering a value that is easy to get wrong.

### `content-guide.md` (rules)

In `## ` sections, per interface language, with an example each. Two sections every guide has [complete]: the voice and tone, and the message formula (what happened, then what to do, never blame, never a code). Beyond them, one section for each kind of thing this product writes that could be written two ways. Which kinds of text and value does this product show a person? Go through the entities and their attributes in the spec. Where guides have often had a section `[starting points]`:

- Capitalisation.
- Numbers and money.
- Dates and times.
- Names of people and of places.

The orchestrator compares versions by these sections: a section with a new heading is an addition, and a section whose text changed or that is gone is a change. So keep one thing per section and do not rename a heading in passing.

### `preview/index.html` (look)

Every token and component rendered, in plain HTML and CSS, opened by double click. Made when the form of this phase is pages in a browser.

## The solution direction: `<slug>/design/direction/`

`messages.json`, `interface.json` and the pin are fixed, because scripts read them. The other two names are where most products keep the answers to `conduct` and `words`; the list of the phase names the files this product uses.

The files [complete]:

| File | Holds |
| --- | --- |
| `interaction.md` | What this product does in each situation a person meets more than once, with the ids where it arises; and per human actor, the rules that follow from their work context, each naming the line it follows from |
| `content-guide.md` | This solution's words: the glossary terms as the product shows them, the rule for sample values, anything the shared guide leaves open |
| `messages.json` | The message catalog |
| `interface.json` | The interface, and the form of phases 4 to 6 (below) |
| `system-lock.json` | The pin for the rules |

## The solution's visual design: `<slug>/design/visual/`

`visual.md` is where most products keep the answers to `used` and `recognisable`. The files [complete]:

| File | Holds |
| --- | --- |
| `visual.md` | The inventory, then where each brand fact of the look shows, how the look is applied here, and any solution-only additions with the reason they stay out of the shared system |
| `tokens.json` | Optional. Solution-only tokens, same format as the shared tokens |
| `system-lock.json` | The pin for the look |

The inventory in `visual.md` is one table:

```markdown
| Component | Used on | States shown | Styling |
| --- | --- | --- | --- |
| <what it is called in the wireframes> | <each place that uses it> (TK-01) | <each state the wireframes show it in> | added to the system in version 2 |
| <another> | <the place> (TK-04) | <its states> | solution-only |
```

### `messages.json` (the catalog)

```json
{
  "languages": ["<a language code>"],
  "messages": [
    { "id": "MSG-01", "covers": ["R-03"], "says": "<what happened, as rule R-03 has it>. <what the person can do next>." },
    { "id": "MSG-02", "covers": ["EX-02"], "says": "<what happened, as exception EX-02 has it>. <what the person can do next>." }
  ]
}
```

What the fields mean [complete]:

- `languages` lists the interface languages of this solution as short codes. They are the interface language of the spec, and every message is worded in each of them.
- Ids `MSG-01` onward, unique. `covers` lists the spec ids the message speaks for.
- `says` is one plain sentence on what the message must tell the person: what happened and what to do. It is a brief for the wording, not the wording.
- Every system rule that can refuse an action (`"refuses": true` in the spec) and every exception is covered by at least one message. Other rules may have messages too.

### `system-lock.json`

```json
{ "version": 1, "digest": "..." }
```

A pin: the version and digest of one part of the system this solution is designed against. There is one for the rules (`design/direction/system-lock.json`) and one for the look (`design/visual/system-lock.json`). The orchestrator writes each when its stage is submitted, and again when the user adopts a newer version.

## The wording: `<slug>/design/wireframes/messages.json`

```json
{
  "messages": {
    "MSG-01": { "<a language code>": "<the message as the person reads it, in that language>" },
    "MSG-02": { "<a language code>": "<the message as the person reads it, in that language>" }
  }
}
```

What holds for this file [complete]:

- Written by the UX Designer at the wireframes stage: one text per message of the catalog and per language of the catalog, no more and no fewer. A message that is not in the catalog cannot be worded here: it is added to the catalog first, in the design direction.
- This file is the one source of every message's words. Wireframes and prototype show them exactly, marked `data-message="MSG-01"`. The orchestrator generates the code's messages file from it. The help for the people who use the product quotes it.
- A change of wording is a change to the wireframes stage.

## Additions: `design/wireframes/additions.md`, `design/prototype/additions.md`

Only when a stage needs something the system lacks: an interaction pattern at the wireframes, a component, pattern or token at the prototype. One `## ` section per addition:

```markdown
## <its name>
- Kind: <component, pattern or token>
- For: <the situation it is for, or what it shows>
- Used on: <each place that uses it> (TK-04)
- Why nothing in the system serves: <the pattern or component of the system that comes closest, and what it lacks>
- Names this product's own subject: <yes, and which entity, actor or word; or no, so it is a candidate for the shared system>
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

What the fields mean [complete]:

- `form`: in a few words, the form this phase's answer takes for this product. It is chosen for the product and written in your own words; there is no list to pick from.
- `why`: why that form lets the people it is for judge the answer. The user reads it.
- `open`: the file a person opens first, inside that phase's folder. A file ending in `.html` is shown on the review page as pages to click through and is held to everything `stages.md` says about screens; any other file is shown as it is written. Left out, it is the usual page of a product with screens.
- A phase whose question truly does not apply is written `{ "applies": false, "why": "..." }`. The phase then holds `does-not-apply.md` in its folder, with the reason in full.

Two illustrations, which are not a complete list. A product people use through pages in a browser: `"form": "grey-box screens as HTML pages"`, `"open": "design/wireframes/index.html"`. A program used by typing commands: `"form": "an annotated transcript of every command, what is typed and what comes back, in every state"`, `"open": "design/wireframes/session.md"`.

The orchestrator refuses the design direction without this file, with an `interface` that is missing, or with a phase that has neither a form with its reason nor a reason for not applying.
