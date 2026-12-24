---
name: design-system
description: "Show the user the design system of their Atelier product as a page behind a link: colours, type, sizes, every component in every state, how the product behaves and speaks, the published versions, and what is not made yet. Works in any phase. Use when the user asks for the design system, its link or artifact, or wants to see the colours, the typefaces or the components of their product."
---

# Atelier: the design system

Brings up the design system for the user to look at. The orchestrator makes the page from the design system's own files as they stand. You never write, rebuild or shorten it, and you change nothing in the design system here.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" system show [slug]
node "${CLAUDE_PLUGIN_ROOT}/scripts/workshop.mjs" system link [slug] <url>
```

If the path still shows a `${...}` placeholder, find `scripts/workshop.mjs` inside the installed `atelier` plugin folder. In a new session, run `sync` first, so that the page and its link are the latest.

## Steps [complete]

1. **Which one.** With one solution in the workspace, name none. With several, name the one the user means; when they did not say and the conversation does not tell, name none: the page then shows the published version all solutions share. Offer a solution's own page in one line.
2. **Write the page**: `system show [slug]`. It prints the file, how far each part is, and the link the page already has, if any.
3. **Give them a link.** When this session has a tool that publishes a page (an artifact), publish the file the command wrote, byte for byte, private to the user:
   - The command named a link: publish to that same address, as a new version, so that the link they already have shows the page as it is now. Only when that address is gone or is not yours to update, publish a new page and say that the link changed.
   - No link yet: publish a new page, titled "<product>: design system".
   - After a new page, keep its address: `system link [slug] <url>`, with the same slug or none as in step 2.

   When nothing here can publish, attach the file, or in a terminal session give its path, which opens in any browser. Say that this is the file and not a link. Never give an old link as if it showed the page as it is now.
4. **Say it in two or three sentences**: the link first, then how far the design system is, from the lines the command printed: what is confirmed, what is a draft, and what is not made yet and in which phase it comes. Do not list what the page shows.

If there is no workspace or no solution yet, say that there is no design system to show, and that `/atelier:build` starts a product. A product that was imported and not changed since has no design system of its own: its page shows what was found.

If the user wants something they saw there changed, that is work for `/atelier:build`, in their own words. Never edit the design system from here.
