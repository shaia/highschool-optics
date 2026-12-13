# גלים ואופטיקה — ספר לימוד חי

An interactive Hebrew course for Israeli five-unit high-school physics. Built on the EMLab and MechLab living-book platform with Astro, Preact, MDX, YAML, TypeScript and KaTeX.

## First release

The table of contents lists 52 lessons and 156 objectives. All 12 chapters offer practice and tests. The six lessons in Chapter 3 on refraction include guided experiments, predictions, worked examples and workbooks. Other titles link to their practice sections until their instructional text is ready.

| Chapters | Content |
| --- | --- |
| 0 | Units, geometry, graphs |
| 1–4 | Ray model, reflection, refraction, thin lenses |
| 5–7 | Pulses, periodic and standing waves, two-dimensional waves |
| 8–9 | Interference, diffraction, electromagnetic waves |
| 10 | Mixed experimental and Bagrut-style practice |
| 11 | Optional enrichment beyond the core material |

Curriculum references are the Israeli physics teachers’ [geometrical optics outline](https://ptc.weizmann.ac.il/?CategoryID=497) and [waves outline](https://ptc.weizmann.ac.il/?CategoryID=515). The organization, questions and rubrics are original course materials. No official examination paper or year-specific weighting is implied.

## Run locally

Use Node 24 or a compatible release meeting the package engine requirement.

```sh
npm ci
npm run dev
```

Open http://localhost:4321/ and choose **מתחילים בשבירת אור**. On Windows with PowerShell script execution disabled use `npm.cmd` and `npx.cmd`.

## Verify

```sh
npm run lint:content
npm test
npm run check
npm run build
npx playwright install chromium
npm run e2e -- --workers=4
```

Playwright serves the built site itself. Set E2E_PORT if port 17551 is occupied. For a local production preview run `npm run preview`. GitHub Actions runs checks on pushes and pull requests. Manual dispatch builds for the configured Pages base path and publishes after checks pass. Set Pages to use GitHub Actions before dispatching.

## Authoring and progress

- Add lesson titles and objectives to `src/course.ts`. Keep published IDs stable so saved progress still maps to the right questions.
- Add questions to the chapter YAML under `src/content/questions`. Each objective has at least three individually graded questions, including a qualitative one. Each chapter has two original multipart problems. Students self-assess written responses with the rubric.
- Use the Chapter 3 MDX and companion collections for new lessons. A published lesson must match the objectives in the map. Include six worked examples, a workbook with ten practice problems and two challenges, and a verified clip. Add a chapter summary when all its lessons are complete.
- The course stores progress in the browser under `highschool-optics:v1`. Export and import are on **המסלול שלי**. Answers are included in the static site for self-study. YouTube videos require connectivity and load only on request.
