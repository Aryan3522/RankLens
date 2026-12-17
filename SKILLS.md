# Project Skills Manifest

This project uses **35 agent skills** installed under [`.agents/skills/`](.agents/skills/), with **34** tracked in [`skills-lock.json`](skills-lock.json) and **1** (`impeccable`) installed directly in `.agents/skills/impeccable/`.

Provide this file to an AI coding agent in another project to replicate the exact same skill set.

---

## Summary by Source

| Source Repository | Count | Notes |
| --- | ---: | --- |
| `emilkowalski/skills` | 19 | UI craft, Framer Motion, layout shift, mobile feel, prototyping |
| `CloudAI-X/threejs-skills` | 13 | Three.js, React Three Fiber, shaders, WebGPU/TSL, asset pipeline |
| `Leonxlnx/taste-skill` | 1 | Installed locally as `design-taste-frontend` (upstream `skills/taste-skill/SKILL.md`) |
| `anthropics/skills` | 1 | `frontend-design` |
| `pbakaus/impeccable` | 1 | `impeccable` (`v4.13.8`, installed in `.agents/skills/impeccable/`, not in `skills-lock.json`) |
| **Total** | **35** | |

---

## How Another Agent Should Add These Skills

### Option A: Install from Upstream GitHub Sources

Install the locked skills from their GitHub repositories (for example using `npx skills add <owner/repo> --skill <skill-name>` or your agent's skill installer):

1. **`emilkowalski/skills`** (commit `8191efe18fc813cc77854c0b7dc10960d18130fa`):
   - `animate`
   - `animation-performance`
   - `animation-vocabulary`
   - `apple-design`
   - `ask-emil`
   - `ask-sonner`
   - `break-ui`
   - `choreograph`
   - `emil-design-eng`
   - `find-animation-opportunities`
   - `fix-layout-shift`
   - `gestures`
   - `improve-animations`
   - `interrupt-ui`
   - `learn-taste`
   - `mobile-native`
   - `prototype`
   - `remove-animations`
   - `review-animations`
2. **`CloudAI-X/threejs-skills`** (commit `0e181866f095b5f06d005133876e926515390d95`):
   - `threejs-animation`
   - `threejs-asset-pipeline`
   - `threejs-fundamentals`
   - `threejs-geometry`
   - `threejs-interaction`
   - `threejs-lighting`
   - `threejs-loaders`
   - `threejs-materials`
   - `threejs-performance`
   - `threejs-postprocessing`
   - `threejs-react-three-fiber`
   - `threejs-shaders`
   - `threejs-textures`
3. **`Leonxlnx/taste-skill`** (commit `952435f63acece7d2fcb4b4d3c1786c1c43603e0`):
   - Upstream path `skills/taste-skill/SKILL.md` (installed here as `design-taste-frontend`)
4. **`anthropics/skills`**:
   - `frontend-design` (`skills/frontend-design/SKILL.md`)
5. **`pbakaus/impeccable`** (`v4.13.8`, docs: `https://impeccable.style`):
   - `impeccable` (includes `SKILL.md`, `agents/`, `reference/`, `scripts/`)

### Option B: Copy Directly from This Repository

Copy the entire `.agents/skills/` directory and `skills-lock.json` into the target project's root, then update `.agents/AGENTS.md` (or the target project's agent instructions) if you want agents to reference them automatically.

---

## Complete Skill Inventory (35 Skills)

### 1. UI Craft, Motion & Design Engineering (`emilkowalski/skills` — 19)

| Skill | Local Folder | Upstream Path | Description |
| --- | --- | --- | --- |
| `animate` | `.agents/skills/animate` | `skills/animate/SKILL.md` | Build animations from scratch: purpose, tool, properties, easing, duration, interruption, and exit. |
| `animation-performance` | `.agents/skills/animation-performance` | `skills/animation-performance/SKILL.md` | Keep web animations inside the frame budget with composite-only properties and off-main-thread motion. |
| `animation-vocabulary` | `.agents/skills/animation-vocabulary` | `skills/animation-vocabulary/SKILL.md` | Reverse-lookup glossary turning vague motion descriptions into exact animation terms. |
| `apple-design` | `.agents/skills/apple-design` | `skills/apple-design/SKILL.md` | Apple-style interface design, springs, gesture-driven UI, translucent depth, typography, and reduced motion. |
| `ask-emil` | `.agents/skills/ask-emil` | `skills/ask-emil/SKILL.md` | Router skill to pick which `emilkowalski/skills` skill or workflow fits a given situation. |
| `ask-sonner` | `.agents/skills/ask-sonner` | `skills/ask-sonner/SKILL.md` | Guide for installing, styling, theming, and troubleshooting the Sonner React toast library. |
| `break-ui` | `.agents/skills/break-ui` | `skills/break-ui/SKILL.md` | Stress-test UI with worst-case data (long strings, empty states, extreme counts, non-Latin text) behind a toggle. |
| `choreograph` | `.agents/skills/choreograph` | `skills/choreograph/SKILL.md` | Sequence and overlap multi-element animations, staggers, hero entrances, and container view swaps. |
| `emil-design-eng` | `.agents/skills/emil-design-eng` | `skills/emil-design-eng/SKILL.md` | Component polish, press/hover states, popover origins, tooltips, clip-paths, and interaction details. |
| `find-animation-opportunities` | `.agents/skills/find-animation-opportunities` | `skills/find-animation-opportunities/SKILL.md` | Read-only audit to identify missing animations with exact values while rejecting unnecessary motion. |
| `fix-layout-shift` | `.agents/skills/fix-layout-shift` | `skills/fix-layout-shift/SKILL.md` | Find and fix CLS and layout shifts across load, font arrival, data updates, and interactions. |
| `gestures` | `.agents/skills/gestures` | `skills/gestures/SKILL.md` | Build 1:1 interruptible drag, swipe, fling, drawer, sheet, and pull-to-refresh interactions. |
| `improve-animations` | `.agents/skills/improve-animations` | `skills/improve-animations/SKILL.md` | Read-only codebase motion survey producing a prioritized audit and implementation roadmap. |
| `interrupt-ui` | `.agents/skills/interrupt-ui` | `skills/interrupt-ui/SKILL.md` | Test and fix mid-animation interruptions so dialogs, menus, and transitions never jump or block input. |
| `learn-taste` | `.agents/skills/learn-taste` | `skills/learn-taste/SKILL.md` | Convert user design corrections into persistent rules in `DESIGN.md`, project skills, or lint checks. |
| `mobile-native` | `.agents/skills/mobile-native` | `skills/mobile-native/SKILL.md` | Mobile web polish: sticky hover, tap highlight, `100vh`, input zoom, safe areas, and touch scroll behavior. |
| `prototype` | `.agents/skills/prototype` | `skills/prototype/SKILL.md` | Build multiple genuinely divergent UI variants behind a live visual picker before integrating the winner. |
| `remove-animations` | `.agents/skills/remove-animations` | `skills/remove-animations/SKILL.md` | Subtract unnecessary animations on high-frequency surfaces, keyboard actions, and decorative UI. |
| `review-animations` | `.agents/skills/review-animations` | `skills/review-animations/SKILL.md` | Critique animation and motion diffs against a strict design-engineering craft bar. |

### 2. Three.js & React Three Fiber (`CloudAI-X/threejs-skills` — 13)

| Skill | Local Folder | Upstream Path | Description |
| --- | --- | --- | --- |
| `threejs-animation` | `.agents/skills/threejs-animation` | `skills/threejs-animation/SKILL.md` | Keyframe, skeletal, morph-target, procedural motion, and clip blending (WebGL & WebGPU/TSL). |
| `threejs-asset-pipeline` | `.agents/skills/threejs-asset-pipeline` | `skills/threejs-asset-pipeline/SKILL.md` | Optimize and validate glTF models with `gltf-transform`, Draco, meshopt, KTX2, WebP/AVIF, and `gltfjsx`. |
| `threejs-fundamentals` | `.agents/skills/threejs-fundamentals` | `skills/threejs-fundamentals/SKILL.md` | Scene setup, fog, cameras, renderer/tone mapping, animation loops, transforms, and cleanup. |
| `threejs-geometry` | `.agents/skills/threejs-geometry` | `skills/threejs-geometry/SKILL.md` | Built-in shapes, 3D text, custom buffer attributes, merging, instancing, batching, and point clouds. |
| `threejs-interaction` | `.agents/skills/threejs-interaction` | `skills/threejs-interaction/SKILL.md` | Raycasting, camera controls, transform gizmos, drag, hover, and box selection. |
| `threejs-lighting` | `.agents/skills/threejs-lighting` | `skills/threejs-lighting/SKILL.md` | Physical light units, shadow maps, HDR environment lighting, light probes, and lighting performance. |
| `threejs-loaders` | `.agents/skills/threejs-loaders` | `skills/threejs-loaders/SKILL.md` | Loading glTF (Draco/meshopt/KTX2), textures, HDR/EXR environments, progress, caching, and disposal. |
| `threejs-materials` | `.agents/skills/threejs-materials` | `skills/threejs-materials/SKILL.md` | Unlit, PBR, toon, point, line, blending/stencil settings, and WebGPU node/TSL materials. |
| `threejs-performance` | `.agents/skills/threejs-performance` | `skills/threejs-performance/SKILL.md` | Render stats, draw-call reduction, LOD, fill rate, shadow tuning, shader stalls, and GPU compute. |
| `threejs-postprocessing` | `.agents/skills/threejs-postprocessing` | `skills/threejs-postprocessing/SKILL.md` | Composer pass chains, bloom, depth of field, ambient occlusion, and WebGPU/TSL post-processing. |
| `threejs-react-three-fiber` | `.agents/skills/threejs-react-three-fiber` | `skills/threejs-react-three-fiber/SKILL.md` | Declarative React Three Fiber + drei scene graphs, frame loops, hooks, pointer events, and adaptive perf. |
| `threejs-shaders` | `.agents/skills/threejs-shaders` | `skills/threejs-shaders/SKILL.md` | Custom GLSL vertex/fragment shaders, shader chunks, instanced attributes, and WebGPU TSL node materials. |
| `threejs-textures` | `.agents/skills/threejs-textures` | `skills/threejs-textures/SKILL.md` | Image loading, color spaces, UVs, canvas/HDR/KTX2 textures, render targets, and texture memory. |

### 3. Frontend Design & Auditing (3)

| Skill | Local Folder | Source | Upstream Path / Version | Description |
| --- | --- | --- | --- | --- |
| `design-taste-frontend` | `.agents/skills/design-taste-frontend` | `Leonxlnx/taste-skill` | `skills/taste-skill/SKILL.md` (`tasteskill 2.5.1`) | Anti-slop frontend design skill for intentional layouts, typography, copy, and browser-gated quality checks. |
| `frontend-design` | `.agents/skills/frontend-design` | `anthropics/skills` | `skills/frontend-design/SKILL.md` | Distinctive visual design direction, typography pairing, deliberate layout, and non-templated UI choices. |
| `impeccable` | `.agents/skills/impeccable` | `pbakaus/impeccable` | `v4.13.8` (`https://impeccable.style`) | Full frontend design, audit, critique, polish, simplify, harden, accessibility, and `DESIGN.md` workflow. |

---

## Project-Specific Note

In this repository (`futureuikit`), [`GEMINI.md`](GEMINI.md) and [`.agents/AGENTS.md`](.agents/AGENTS.md) override conflicting skill defaults (such as drop shadows, non-Framer-Motion animation engines, external starter kits, or swapping the design token palette). When transferring these skills to another project, adapt or remove those overrides to match the target project's rules.
