# Design system file formats

Paths under `workshop/` unless stated. The names of files and keys are fixed, because scripts read them. Every value shown in an example is a placeholder between `<` and `>`, or a sample: write this product's own.

## The design system, in two parts

Every solution has its own copy of the system, in two folders. The stage that owns a part fills it at `begin` with that part of the latest published version, or with an empty template when nothing is published yet. The files are the same in a solution's copy and in a published version (`design-system/versions/v<N>/rules/` and `design-system/versions/v<N>/look/`). Only the Head of Design edits a copy, during the stage that owns it, and nobody edits a published version. The two parts and their files [complete]:

| Part | Solution's copy | Stage | Files |
| --- | --- | --- | --- |
| Rules | `<slug>/design/direction/system/` | design-direction | `system.json`, `principles.md`, `patterns.json`, `content-guide.md` |
| Look | `<slug>/design/visual/system/` | visual-system | `look.json`, `foundations.json`, `tokens.json`, `components.json`, `choosing.json`, `assets/`, and `preview/index.html`, which the orchestrator writes |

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

- `version` and `changelog` are the orchestrator's. At the hand-in it compares the copy with the latest published version; a copy that differs becomes the next version, and its changelog line says what the comparison found. Do not set either. One line of numbers covers both parts, so the first look of a workspace is normally version 2.
- Every brand fact has a `value` and a `source`. In `system.json` the two keys are fixed: `name` and `tone`. In `look.json` the keys are the product's own, one or more: each names one thing that makes the product recognisable, found by the three questions of the method. The empty template carries `logo`, `colours` and `typefaces`, because most products with screens have those three; rename, remove or add to them so that the keys say what this product has. The source is `profile.md`, a notes file given from the workshop folder (`<slug>/notes/<file>`), or `assumption`. An assumption carries `confirmed_words`: the user's own reply, exactly. A value may be "none" when the user said so.
- A file the user handed over lives in `assets/` inside the look, and the fact's value is its path from there.

### `principles.md` (rules, step 1)

One `## ` section per principle. The heading names it; the text says which of two good things wins when they pull apart, when, and at what cost.

### `patterns.json` (rules, step 2)

```json
{
  "patterns": [
    { "id": "<short-name>", "when": "<the situation a person meets more than once>",
      "starts": "<what starts it>", "sees": "<what the person sees at once>", "long": "<what happens if it takes long>",
      "fails": "<what happens if it fails>", "back": "<how the person goes back>" }
  ],
  "choose": [
    { "ask": "Can the step never be taken back?", "if": { "undo": false }, "pattern": "<id>" },
    { "ask": "Otherwise", "pattern": "<id>" }
  ]
}
```

`choose` is asked in order for every action; the first question that holds decides, and the last has no `if`. A condition tests what code can read: `undo` (true or false, from the spec), `weight`, `meaning`, `pattern`.

### `foundations.json` (look, step 4)

```json
{
  "foundations": {
    "colour": { "answer": "<which colours, and what each is for, in words>" },
    "elevation": { "applies": false, "why": "<why this product has nothing to answer here>" }
  },
  "own": [{ "id": "<short-name>", "question": "<a question this product raises>?", "answer": "<the answer>" }]
}
```

The ten keys are `colour`, `typography`, `spacing`, `sizing`, `layout`, `shape`, `elevation`, `icons`, `motion`, `timing`. Each is answered or left out with its reason.

### `tokens.json` (look, step 5)

```json
{
  "primitive": { "blue": { "700": "#1d4ed8" }, "size": { "2": "8px", "hit": "44px" } },
  "semantic": {
    "color": {
      "action": {
        "value": "{primitive.blue.700}", "foundation": "colour",
        "means": "<what it is for>", "use_when": "<when to use it>", "never_when": "<when never>",
        "goes_with": ["color.on-strong"], "for": ["<a meaning>"]
      }
    }
  },
  "component": { "<component>": { "<name>": { "value": "{semantic.color.action}" } } }
}
```

A primitive is a raw value. A semantic token points at one primitive and says what the value is for. A component token points at one semantic token. `goes_with` lists the semantic tokens it is used together with (empty when it stands alone); code computes the contrast of each pair of colours. `for` names the meanings it shows: each meaning has exactly one.

The orchestrator generates the tokens file of the prototype and of the code. Every semantic and component token becomes a custom property named by its path without the tier: `semantic.color.action` becomes `--color-action`, `semantic.space.inside` becomes `--space-inside`. A primitive is generated as `--primitive-<path>`, only so that the semantic tokens can point at it: the source check refuses any other use of one.

### `components.json` (look, steps 3 and 6)

Step 3 writes the list (`id`, `purpose`, `serves`, `acts` or `arranges`). Step 6 completes each one:

```json
{
  "components": [
    {
      "id": "button", "purpose": "<what it is for>", "serves": ["<a meaning the wireframes mark>"], "acts": true,
      "element": "button", "target": "{semantic.hit}",
      "variants": [{ "id": "primary", "means": "<what this variant means>", "one_per_place": true }],
      "states": ["default", "hover"],
      "parts": [{ "id": "root" }],
      "values": [
        { "property": "padding", "token": "{semantic.space.inside}" },
        { "property": "background-color", "token": "{semantic.color.action}", "variant": "primary" },
        { "property": "background-color", "token": "{semantic.color.action-near}", "variant": "primary", "state": "hover" }
      ]
    }
  ]
}
```

A value without `variant`, `state` or `part` holds for all of them. Every value is a semantic or a component token. A component that only arranges others has `"serves": []` and `"arranges": "<what it arranges>"`. Properties are CSS properties in a browser; `fg`, `bg`, `bold`, `dim`, `italic`, `underline`, `inverse` in a terminal; `voice`, `rate`, `pitch`, `volume`, `emphasis`, `pause` in speech.

The orchestrator generates the component styles of the prototype (`design/prototype/components.css`) and of the code (`interface.components_css` of the build plan) from this file, and the preview page.

### `choosing.json` (look, step 6)

```json
{
  "families": [
    { "kind": "action", "questions": [
      { "ask": "Can it never be taken back?", "if": { "undo": false }, "then": { "component": "button", "variant": "final" } },
      { "ask": "Is it the one action that completes the task?", "if": { "weight": "main" }, "then": { "component": "button", "variant": "primary" } },
      { "ask": "Otherwise", "then": { "component": "button", "variant": "secondary" } }
    ] }
  ]
}
```

One family per kind of meaning (`action`, `state`, `feedback`). The questions are asked in order and the first that holds decides.

### `content-guide.md` (rules)

In `## ` sections, per interface language, with an example each. Two sections every guide has [complete]: the voice and tone, and the message formula (what happened, then what to do, never blame, never a code). Beyond them, one section for each kind of thing this product writes that could be written two ways. Which kinds of text and value does this product show a person? Go through the entities and their attributes in the spec. Where guides have often had a section `[starting points]`:

- Capitalisation.
- Numbers and money.
- Dates and times.
- Names of people and of places.

The orchestrator compares versions by these sections: a section with a new heading is an addition, and a section whose text changed or that is gone is a change. So keep one thing per section and do not rename a heading in passing.

### `preview/index.html` (look)

Written by the orchestrator at step 6, for a product read in a browser: every component in every variant and state, from the definitions. Nobody edits it.

## The solution direction: `<slug>/design/direction/`

`messages.json`, `interface.json` and the pin are fixed, because scripts read them. The other two names are where most products keep the answers to `conduct` and `words`; the list of the phase names the files this product uses.

The files [complete]:

| File | Holds |
| --- | --- |
| `interaction.md` | What this product does in each situation a person meets more than once, with the ids where it arises; and per human actor, the rules that follow from their work context, each naming the line it follows from |
| `content-guide.md` | This solution's words: the glossary terms as the product shows them, the rule for sample values, anything the shared guide leaves open |
| `messages.json` | The message catalog |
| `meanings.json` | What a thing a person meets can mean, and what each person needs (below) |
| `interface.json` | The interface, the form of phases 4 to 6, and how the product is read when it runs (below) |
| `system-lock.json` | The pin for the rules |

### `meanings.json` (step 2)

```json
{
  "meanings": [
    { "id": "<short-name>", "kind": "action", "means": "<what it is, in the words of the spec>", "from": ["S-03"] }
  ],
  "people": [
    { "actor": "A-01", "contrast": 4.5, "target": 44 },
    { "actor": "A-02", "contrast": 7, "why_not": { "target": "<why this person hits nothing>" } }
  ]
}
```

`kind` is `action`, `state` or `feedback`. `from` names the spec ids the meaning comes from; every refusing rule, exception and step that cannot be undone is named by one. `contrast` is the lowest ratio of text to its ground this person can read, `target` the smallest size in px of what they must hit.

## The solution's visual design: `<slug>/design/visual/` [complete]

| File | Holds | Written by |
| --- | --- | --- |
| `visual.md` | Where each brand fact of the look shows, and how the look is applied here | Head of Design |
| `choices.json` | For every mark: the component and variant the choosing rules give, and the question that decided | The orchestrator, at step 6. Nobody edits it |
| `exceptions.json` | Optional. The two kinds of exception (below) | Head of Design |
| `system-lock.json` | The pin for the look | The orchestrator |

### `exceptions.json`

```json
{
  "exceptions": [
    { "kind": "data", "attribute": "E-02.colour", "property": "background-color" },
    { "kind": "embedded", "service": "<the outside service>" }
  ]
}
```

`data`: a value the person supplies, held by that attribute of the spec; the element that shows it carries `data-from="E-02.colour"`. `embedded`: content from someone else; the build plan lists the service under `outside_services`, and the element carries `data-embed="<service>"`. There is no third kind.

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

## The marks: `<slug>/design/wireframes/marks.json`

Written by the UX Designer with the wireframes.

```json
{
  "places": [
    {
      "id": "PL-01", "name": "<what the person calls the place>", "pattern": "<a pattern of the design direction>",
      "states": ["default", "refused"],
      "marks": [
        { "id": "MK-01", "meaning": "<a meaning>", "weight": "main" },
        { "id": "MK-02", "meaning": "<a feedback meaning>", "in": ["refused"], "message": "MSG-01" }
      ]
    }
  ]
}
```

What holds [complete]:

- Every place lists the states it can be in. Each state is opened and read when the prototype and the product are checked.
- A mark says what a thing means. It names no component: a mark holds `id`, `meaning`, `weight`, `in` and `message`, and one that holds anything else is refused. `weight` (`main`, `support`, `quiet`) is given for an action only, and a place has one `main` action in a state.
- `in` lists the states the thing shows in; left out, it shows in all. `message` names the catalogue message it shows.
- Every refusing rule, exception and step that cannot be undone has a mark, in the place where it arises.

## Markers: how code tells things apart [complete]

| Read as | A component | A mark, a message |
| --- | --- | --- |
| `browser` | `data-ds="<component>" data-variant="<variant>"` on its root; `data-part="<part>"` on its other parts | `data-mark="MK-01"`, `data-message="MSG-01"` on the same element |
| `terminal` | Before it: `ESC ] 5113 ; ds=<component>;variant=<variant>;mark=MK-01;message=MSG-01 BEL`. After it: `ESC ] 5113 ; end BEL` | In the same sequence |
| `speech` | In SSML, before it: `<mark name="ds=<component>;variant=<variant>;mark=MK-01"/>`. After it: `<mark name="end"/>` | In the same mark |

## Openers: how each place is brought into each state

`design/prototype/openers.json` for the prototype (UI Designer); the file named by `interface.open.openers` of the build plan for the product (QA Engineer, inside a test folder).

```json
{
  "openers": [
    { "place": "PL-01", "state": "default", "url": "design/prototype/index.html" },
    { "place": "PL-01", "state": "refused", "url": "design/prototype/index.html", "steps": [{ "fill": "#days", "value": "99" }, { "click": "[data-mark=MK-01]" }, { "for": "[data-message]" }] }
  ]
}
```

In a browser an opener names a `url` (a file path, or a path under the address the product answers at) and optional `steps`: `click`, `fill` with `value`, and `for`, which waits for something to show. In a terminal or in speech it names `run`: a command that prints that place in that state. A place or a state without an opener fails.

A browser opens every place in every state once at each size of the devices the spec names (`technology.devices`): a phone small and large, a tablet upright and lying, a computer small and large, or the exact size where the spec gives one. Phones and tablets are opened as touch devices. At each size the orchestrator refuses a page that scrolls sideways, that holds something outside the window, that cuts off a text, or that lacks `<meta name="viewport" content="width=device-width, initial-scale=1">`. When a kind of device needs other steps to reach the state, the opener gives them under `on`, by kind, in place of `steps`:

```json
{ "place": "PL-02", "state": "default", "url": "design/prototype/index.html", "steps": [{ "click": "#list" }], "on": { "phone": [{ "click": "#menu" }, { "click": "#list" }] } }
```

## interface.json (the interface, and the form of phases 4 to 6)

`design/direction/interface.json`, written by the Head of Design in the design direction and read by every later design phase, by the orchestrator and by the user at confirmation.

```json
{
  "interface": "In plain words: who or what exchanges with the product, where, and how they give it something and get something back. Taken from technology.interface of the spec.",
  "read_as": "browser",
  "answers": {
    "wireframes":    { "form": "", "why": "", "open": "design/wireframes/<file>" },
    "visual-system": { "form": "", "why": "", "open": "design/visual/<file>" },
    "prototype":     { "form": "", "why": "", "open": "design/prototype/<file>" }
  }
}
```

What the fields mean [complete]:

- `read_as`: how the orchestrator reads the product when it runs: `browser` (pages), `terminal` (text a program prints) or `speech` (SSML sent to a voice). Left out, a product whose wireframes or prototype are HTML pages is read in a browser; any other product must say.
- `form`: in a few words, the form this phase's answer takes for this product. It is chosen for the product and written in your own words; there is no list to pick from.
- `why`: why that form lets the people it is for judge the answer. The user reads it.
- `open`: the file a person opens first, inside that phase's folder. A file ending in `.html` is shown on the review page as pages to click through and is held to everything `stages.md` says about screens; any other file is shown as it is written. Left out, it is the usual page of a product with screens.
- A phase whose question truly does not apply is written `{ "applies": false, "why": "..." }`. The phase then holds `does-not-apply.md` in its folder, with the reason in full.

Two illustrations, which are not a complete list. A product people use through pages in a browser: `"form": "grey-box screens as HTML pages"`, `"open": "design/wireframes/index.html"`. A program used by typing commands: `"form": "an annotated transcript of every command, what is typed and what comes back, in every state"`, `"open": "design/wireframes/session.md"`.

The orchestrator refuses the design direction without this file, with an `interface` that is missing, or with a phase that has neither a form with its reason nor a reason for not applying.
