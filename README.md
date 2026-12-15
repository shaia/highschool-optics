# אופטיקה וגלים: ספר לימוד חי

An interactive, Hebrew-only course in geometric optics and waves for Israeli high-school physics at the 5-unit
level, written for a student who meets the material for the first time. It runs on the platform of
[emlab](https://github.com/shaia/emlab) and [mechlab](https://github.com/shaia/mechlab), the sister courses in
electricity and magnetism and in mechanics, and follows their lesson standard.

Each lesson is laid out as an open book: text on the right page and, on the left, a live figure the student can
touch. As the text scrolls, its steps change what the figure shows. Students commit to a prediction before
exploring, and the questions record how confident they were along with what they answered. A wrong answer given
with confidence is how the course tells a misconception apart from a gap in knowledge.

## Syllabus

The course map (`src/course.ts`) follows the Ministry's detailed 5-unit syllabus as published by the
[physics teachers' centre at the Weizmann Institute](https://ptc.weizmann.ac.il/):
[geometric optics](https://ptc.weizmann.ac.il/?CategoryID=497) ("תופעות יסודיות של האור", 19 hours) and
[mechanical and electromagnetic waves](https://ptc.weizmann.ac.il/?CategoryID=515) (from "קרינה וחומר", 28 hours).

| Chapter | Content | Hours |
| --- | --- | --- |
| 0 | Getting started: how the course works, angles and trigonometry, units, graphs | |
| 1 | Seeing objects and the ray model: sources, shadows, eclipses | 3 |
| 2 | Reflection and the plane mirror: images, field of view | 4 |
| 3 | Refraction: Snell's law, apparent depth, critical angle, prisms, dispersion | 7 |
| 4 | Thin spherical lenses: special rays, the lens equation, diverging lenses | 5 |
| 5 | Pulses in one dimension: superposition, reflection, transmission | 4 |
| 6 | Periodic waves in one dimension: v = fλ, standing waves | 4 |
| 7 | Two-dimensional waves and light: wavefronts, Huygens, ripple tank | 4 |
| 8 | Interference and diffraction: two sources, Young, single slit, grating | 10 |
| 9 | Electromagnetic waves: the spectrum, the atmosphere, limits of the wave model | 6 |
| 10 | Beyond the Bagrut: spherical mirrors, instruments, thin films, polarisation, Doppler | |

## Status

**Chapter 3 (refraction) is written in full**: six lessons, each with its live figures, six worked examples, a
question bank, a workbook (ten practice problems and two sourced challenge problems), a chapter summary and
Bagrut-style questions. Lesson 3.1 is the reference the other lessons follow.

**Chapter 4 (thin lenses) is written in full** to the same standard: five lessons, a chapter summary and three
Bagrut-style questions. The whole chapter uses one sign convention, "real is positive":
1/u + 1/v = 1/f and m = −v/u, with f < 0 for a diverging lens and v < 0 for a virtual image. F is always the
focal point on the object's side and F′ the one beyond the lens. Its physics is `src/physics/lens.ts`.

**Chapter 2 (plane mirrors) is written in full** to the same standard: five lessons, a chapter summary and
three Bagrut-style questions. Angles are measured from the normal: incidence θ₁, reflection θ₁′. Its
physics is `src/physics/mirror.ts`. Chapter 2 owns the basic ray vocabulary (incident ray, reflected ray,
normal, angle of incidence, image, virtual image), which chapters 3 and 4 had defined until it was written.

The rest of the map is visible on the home page, marked "בקרוב".

## Running it

Requires Node 22.23.4 or newer. On Windows with script execution disabled, use `npm.cmd` and `npx.cmd`.

```sh
npm ci
npm run dev        # http://localhost:4321
npm run build      # static site in dist/
npm run preview    # serve dist/
```

## Checks

```sh
npx vitest run         # physics engine and grading logic
npm run lint:content   # lesson template, objectives vs the map, question coverage, misconceptions, glossary, videos
npx astro check        # types
npx playwright test    # end-to-end, against the built site
npm run check:videos   # re-verify every YouTube clip against oEmbed (needs network; not run in CI)
```

The build fails on any formula KaTeX rejects and on any lesson or question that breaks its schema.

## Layout

| Path | Holds |
| --- | --- |
| `src/course.ts` | The course map: every chapter, planned lesson and objective |
| `src/content/lessons/` | Lessons, one MDX file each (`ch<N>/<id>-<slug>.mdx`) |
| `src/content/questions/` | Question banks, one YAML file per lesson, plus `bagrut.yaml` per chapter |
| `src/content/{misconceptions,glossary,videos}/` | Misconception register, glossary, verified YouTube clips, one file per lesson |
| `src/content/{workbook,summaries}/` | Per-lesson workbooks and chapter summaries |
| `src/physics/` | The physics engine, pure TypeScript with tests in `tests/physics/` |
| `src/sims/` | Live figures (Preact + canvas); `core/optics.ts` draws rays, normals and media |
| `src/assessment/` | Question types and grading |
| `src/progress/` | The student's progress, kept in the browser, with export and import |

Every number in a lesson, question or workbook solution is computed with `src/physics/`, not by hand.

Progress lives in the student's browser only, under `highschool-optics:v2`. The answer keys ship with the page,
so the course suits self-study, not secure testing.

Built with [Astro](https://astro.build), [Preact](https://preactjs.com) and [KaTeX](https://katex.org).
