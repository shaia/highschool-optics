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

The course map (`src/course.ts`) opens with two gentle chapters for 10th grade, where many schools start optics
and simple wave calculations. Chapter 1 follows the "מבוא לאופטיקה" unit of the Ministry programme (light
sources, straight-line propagation, the speed of light c, shadows, eclipses); chapter 2 is a first look at
waves and sound with v = d/t and v = fλ (echo, thunder and lightning, sonar). The Ministry's 2019 guidance for
the school-assessed 30% places geometric optics in 10th grade and mechanical waves in 11th.

From chapter 3 on, the map follows the Ministry's detailed 5-unit syllabus as published by the
[physics teachers' centre at the Weizmann Institute](https://ptc.weizmann.ac.il/):
[geometric optics](https://ptc.weizmann.ac.il/?CategoryID=497) ("תופעות יסודיות של האור", 19 hours) and
[mechanical and electromagnetic waves](https://ptc.weizmann.ac.il/?CategoryID=515) (from "קרינה וחומר", 28 hours).

| Chapter | Content | Hours |
| --- | --- | --- |
| 0 | Getting started: how the course works, angles and trigonometry, units, graphs | |
| 1 | Light and seeing (10th grade): sources, rays, the speed of light, shadows, eclipses | 3 |
| 2 | Waves around us (10th grade): speed, distance and time, sound, echo, a first look at v = fλ | |
| 3 | Reflection and the plane mirror: images, field of view | 4 |
| 4 | Refraction: Snell's law, apparent depth, critical angle, prisms, dispersion | 7 |
| 5 | Thin spherical lenses: special rays, the lens equation, diverging lenses | 5 |
| 6 | Pulses in one dimension: superposition, reflection, transmission | 4 |
| 7 | Periodic waves in one dimension: v = fλ, standing waves | 4 |
| 8 | Two-dimensional waves and light: wavefronts, Huygens, ripple tank | 4 |
| 9 | Interference and diffraction: two sources, Young, single slit, grating | 10 |
| 10 | Electromagnetic waves: the spectrum, the atmosphere, limits of the wave model | 6 |
| 11 | Beyond the Bagrut: spherical mirrors, instruments, thin films, polarisation, Doppler | |

## Status

**Chapter 0 (the toolkit) is written in full**: four lessons, a chapter summary and two Bagrut-style questions.
It covers how the course works, angles, trigonometry, similar triangles and the small-angle approximation in
ray diagrams, units, scientific notation and significant figures at optical scales, and graphs and
linearisation. Every example comes from optics and waves, but the chapter only prepares the later lessons'
physics without teaching it. Its figures follow the sister courses' chapter 0, rebuilt for optics:
`AngleRays`, `SmallAngle`, `ScaleRuler`, `EstimateFirst` and `StraightLineLab`; lesson 0.1 reuses figures
from chapters 2 and 3.

**Chapter 3 (plane mirrors) is written in full**: five lessons, each with its live figures, six worked
examples, a question bank, a workbook (ten practice problems and two sourced challenge problems), a chapter
summary and three Bagrut-style questions. Angles are measured from the normal: incidence θ₁, reflection θ₁′.
Its physics is `src/physics/mirror.ts`. Chapter 3 owns the basic ray vocabulary (incident ray, reflected ray,
normal, angle of incidence, image, virtual image) that chapters 4 and 5 use.

**Chapter 4 (refraction) is written in full** to the same standard: six lessons, a chapter summary and
Bagrut-style questions. Lesson 4.1 was the first lesson written and is the reference the others follow.

**Chapter 5 (thin lenses) is written in full** to the same standard: five lessons, a chapter summary and three
Bagrut-style questions. The whole chapter uses one sign convention, "real is positive":
1/u + 1/v = 1/f and m = −v/u, with f < 0 for a diverging lens and v < 0 for a virtual image. F is always the
focal point on the object's side and F′ the one beyond the lens. Its physics is `src/physics/lens.ts`.

**Chapter 6 (pulses in a one-dimensional medium) is written in full** to the same standard: five lessons, a
chapter summary and three Bagrut-style questions. It is the first chapter of the Bagrut waves unit and builds
on the gentle lessons 2.1 and 2.2 instead of repeating them. Pulses are drawn on a squared grid, as in Bagrut
questions. All its numbers come from `src/physics/pulse.ts`: piecewise-linear pulse shapes, so every grid
answer is exact. Its particle velocity is v_y = −dir·v·(slope), averaged across a corner so a node never moves.
The model also covers superposition, reflection from a fixed or free end ("image" pulses), and partial
reflection and transmission at a joint between ropes under the same tension. The figures draw the rope and
grid with `src/sims/core/rope.ts`.

**Chapter 7 (periodic waves in a one-dimensional medium) is written in full** to the same standard: six lessons,
a chapter summary and three Bagrut-style questions. It treats a periodic wave as a pulse repeated every period,
so every chapter-6 tool applies, and goes on to v = fλ, later snapshots and phase difference, superposition and
path difference (the bridge to interference of light in chapter 9), standing waves on a string tied at both
ends, and Melde's experiment as a lab with a straight-line fit. Its shared physics is `src/physics/harmonic.ts`:
one harmonic wave with exact crest, trough and rest-point positions for grid answers, phase helpers,
superposition, standing waves, the allowed frequencies of a string, and Melde's relations.

Chapters 3–5 were chapters 2–4 until the 10th-grade chapters were added in front of them; their ids moved
with them, and saved progress moved to a new storage key.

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
