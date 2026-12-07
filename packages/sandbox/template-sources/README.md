# Curated template sources

Each folder here is the editable source of one curated template in the template library.
Files are packed into `src/templates/generated/*.ts` by:

```bash
pnpm --filter @spark/sandbox gen:templates
```

Every file in a folder overrides the matching path of the shared starter (`src/template.ts`),
so a folder only holds what differs: `index.html`, `src/App.tsx`, `src/index.css`, components.
Do not edit the generated modules by hand; edit here and regenerate.

The three experience templates recreate the layout, typography system, motion and
interaction model of well known award sites, with original names, copy and procedural
artwork. Swap in your own photography or footage through each template's `src/media.ts`.
