# Attic

> **A visual node-editor for AI-powered music & sound design.**  
> 600 nodes · local ML models · bilingual FR/EN · one-click workflows.

[![GitHub release](https://img.shields.io/github/v/release/FabienCouprie/attic)](https://github.com/FabienCouprie/attic/releases)
[![License](https://img.shields.io/github/license/FabienCouprie/attic)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/FabienCouprie/attic?style=social)](https://github.com/FabienCouprie/attic/stargazers)

Build audio processing graphs by connecting plugin nodes on a canvas, then execute the DAG to produce sound, stems, MIDI, lyrics, or even poetic sound maps.

> ⚠️ **Heads-up:** Attic is a hardcore “vibe coding” experiment — a stress-test of AI-assisted development and a creativity assistant. It intentionally blends serious audio tools with whimsical features to test the flexibility of the underlying framework.

## Features

- **600 plugin nodes** — effects, generators, AI models, collections, separation, visualization, color↔sound, math-formula synthesis (see [`COMPONENTS.md`](COMPONENTS.md), regenerate with `npm run docs:components`)
- **AI integration** — every model runs on the machine, in the page (Transformers.js, ONNX Runtime Web, TensorFlow.js) or beside it (ONNX Runtime, acestep.cpp, audio.cpp, stable-diffusion.cpp, OpenUtau):
  - **Speech to text** — Whisper (English), Sherpa-ONNX (Whisper tiny, thirteen languages), Vosk (French and English, one instant per word), Qwen3-ASR, Parakeet (dated words), speaker diarisation, and the alignment of a known text
  - **Voices** — SpeechT5 (7 voices), MMS-TTS (7 languages), Kokoro and Piper; voice cloning and conversion (Chatterbox); **Sing a Melody**, which sings a sequence and its lyrics (OpenUtau, CHiAKi voice)
  - **Songs** — ACE-Step: plan, render, cover, repaint, extend a song, or back a vocal
  - **MIDI** — compose from a description (text2midi), compose and continue several tracks (SkyTNT), continue, accompany and insert (midigenai), seven Magenta nodes, audio-to-MIDI transcription (MuScriptor)
  - **Your own MIDI model** — the "Model builder" family trains a model from scratch inside the application, from a labelled corpus to a piece composed on request, on the graphics card through WebGPU
  - **Separation and restoration** — Demucs 4 and 6 stems, MDX-Net, Mel-Band RoFormer (voice and backing), GTCRN denoising, Apollo restoration of compressed audio
  - **Images** — SDXS-512, MOSS-Image and FLUX.2 [klein]
  - **Text** — DistilGPT-2 and Qwen2.5-0.5B for lyrics, OPUS-MT for translation, and any model of a local Ollama server
- **Csound wrapper** — ten nodes around Csound (WebAssembly): free orchestra and score, MIDI-driven instrument, audio effect, physical-model instruments (wgbow, wgclar, wgflute, wgbrass, wgpluck2, fof2), spectral processing (pvscross, pvsvoc, mincer), ready-made orchestras, an orchestra composed by ticking instruments, and three ways to write a score (from a MIDI file, from a parameter matrix, at random)
- **Python Processor** and **Julia Processor** nodes — custom audio/MIDI/text processing in Python or Julia
- **Bilingual UI** (FR/EN) with React 19 + @xyflow/react
- **Node import/export** — package custom nodes as `.zip`, share between installations
- **Metacomponents** — encapsulate sub-graphs as reusable nodes
- **Save/load** — serializes graph + metacomponents to JSON
- **Per-node seeds** — a node that draws at random carries a `Graine` / `Seed` parameter, set where the effect happens and saved with the node like any other parameter. `0` means "draw one each run", and the node then reports the seed it used so a run worth keeping can be reproduced by copying that value back. Where randomness is an implementation detail rather than the effect — reverb tails, phase randomization, palette extraction — the default is a fixed value instead, because a render that changes on every run is a defect. `src/core/hasard-couverture.test.ts` inventories every file still calling `Math.random()` directly, checks structurally that each is either a seed draw or a unique-id generator, and fails both when a new one appears and when a migrated one is left behind
- **Prompt-to-graph** — name what you want, get a pre-wired graph (about a hundred nodes are recognised by keyword, or a local Ollama model reads the sentence)
- **Auto-update** via electron-updater (GitHub Releases) — manual check, no auto-download
- **Graph loops** — a part of the graph runs once per file, per segment, per channel or per slot, on audio, MIDI and sequences alike
- **System audio capture** — record audio from other applications
- **Configuration file** — memory budget, folders, device, strict offline mode: see [`CONFIGURATION.md`](CONFIGURATION.md)
- **Embedded subtractive synthesizer** meta-component example
- **21 effects** left in the catch-all family; the rest are sorted into fourteen families — reverberation, echo, stretching, spectrum, topology, denoising, tempo, pitch, equalisation and filters, stereo, distortion and modulation, order and inversions, instruments, MIDI patterns — including: spectrum stretch, spectral arpeggio, window shuffle, harmonic sieve and filtering by a spectrum (after the Composers' Desktop Project), tuned comb filters, varispeed under a curve, two-sound convolution, tuned resonators excited by any sound, self-regulating granular ecosystem (after Di Scipio), wavelet transform with Donoho thresholding, atomic decomposition (matching pursuit on a Gabor dictionary), particle synthesis (Brandtsegg's unified model: grains, pulsars, glissons, trainlets, granulation), spectral tracing, spectral blur, spectral freeze, inner glissando, brassage and envelope transfer (after Wishart), Doppler, tape machine, ducking, ambisonic rotation, MIDI pattern transformations (impose rhythm, note echo, thin out, ply and rotate, retrograde and palindrome), physical models (shakers, wind instruments, modal bars), scanned synthesis, wave terrain, FOF vowels, serial operations, negative harmony, voicings, Tonnetz, Markov chains, historical temperaments, tremolo, phaser, vibrato, octaver, chopper, wah-wah, polarity inversion, pitch correction, bass mono, spectral morphing, gated reverb, shimmer, stereo spatialization, auto-pan, slide stretch, bitcrusher, ring modulator, de-esser, gate/expander, spaciousness (velvet-noise early reflections), convolution reverb, formant shifter, beat repeat, granular delay (grains read a delay line, and what they output goes back into it to be granulated again), and five sonic effects from the CRESSON repertoire (flutter echo, Haas effect, ubiquity, wave, turntable)
- **Multichannel family** — a spatialiser writing trajectories into concert rings (VBAP), 5.1 to 7.1.4 (ITU-R BS.2051) or AmbiX ambisonics up to order 3; an ambisonic decoder (max-rE); sound objects rendered to any layout chosen at render time; binaural monitoring through virtual speakers; the layout travels with the audio through ordinary effects, and multichannel WAV files carry their channel mask
- **Text → MIDI node** — render a simple text notation (or an LLM's output) to MIDI + synthesized audio, powering the "LLM composer" workflow (Ollama → Text→MIDI)

## Architecture

Three-layer architecture with a strict separation rule: **never touch `core/`** — plugins define nodes, UI is generic, audio is the domain layer.

| Layer | Role | Domain-specific? |
|---|---|---|
| `core/` | Registry, DAG engine, metacomponents, validation, i18n | No |
| Domain adapter | Flux types, plugins, views, audio processing | Yes |
| `ui/` (shell) | Palette, canvas, inspector, generic node renderer | No (registry-driven) |

See [`PORTING-A-DOMAIN.md`](PORTING-A-DOMAIN.md) for the concrete plugin/UI contract
(with the two places it still leaks domain knowledge into the generic layers), and
[`ARCHITECTURE.md`](ARCHITECTURE.md) for the ongoing architecture cleanup plan.

## Tech Stack

- **Electron** 43 + **Vite** 8 + **React** 19 + **TypeScript** 6
- **@xyflow/react** — nodal canvas
- **@huggingface/transformers** 4.2 + **onnxruntime-web** — AI inference (WASM, fp32)
- **electron-updater** — automatic updates
- **Vitest** — unit tests

## Getting Started

### Prerequisites

- Node.js 22.12 or later, but not 23 or 25: Vitest 5 requires `^22.12.0 || ^24.0.0 || >=26.0.0`, and Electron 43 and Vite 8 need 22.12 at least (CI runs Node 22; tested locally with v26.5.0)
- Python 3.x (optional, for the Python Processor node)
- Julia (optional, for the Julia Processor node)
- Ollama (optional, for the LLM Ollama node)

### Install

```bash
npm install          # dependencies, plus the tolerant downloads of `postinstall`
npm run assets       # the 51 manifest models, the demo collection, the native tools — each checked by SHA-256
npm run verify:resources
```

`git clone` brings **no model**: they are excluded from git and live on the [`assets`](https://github.com/FabienCouprie/attic/releases/tag/assets) release, apart from five that come from Hugging Face: four are too large for a release, and the licence of the fifth forbids passing it on. `npm install` alone leaves a checkout that cannot run most AI nodes — its `postinstall` fetches a few packages in *tolerant* mode, which means a network failure is silent by design.

`npm run assets` is what closes that gap. It reads `scripts/modeles-manifest.json`, downloads only what is missing or the wrong size, checks every SHA-256 before putting a file in place, and unpacks each archive under the root its manifest entry declares. Run it again at any time: it takes nothing it already has.

**One thing it cannot fetch: the SoundFont** (`public/sf2`, 148,398,306 bytes). It is not in the manifest, and it is not meant to be: unlike the models, **the SoundFont stays bundled in the installer**, because it is what every MIDI instrument in the catalogue sounds through, and an app that opens silent has nothing to show. From a checkout it travels only inside `assets.zip`, so get it with:

```bash
gh release download assets -p assets.zip --dir . && 7z x assets.zip -y
```

### Development

```bash
npm run dev          # Vite dev server only
npm run dev:electron # Vite + Electron (full app)
```

### Build

```bash
npm run build           # TypeScript + Vite (renderer only)
npm run build:electron  # Full Electron app (NSIS installer for Windows)
```

`npm run build:electron` runs `scripts/build-electron.cjs`. This script temporarily sets `"packageManager": "traversal"` in `package.json` so electron-builder uses manual node_modules traversal instead of `npm list`, which exhausts memory on this app's large dependency tree. It also sets `NODE_OPTIONS=--max-old-space-size=32000`, cleans the `release/` directory before packaging, and copies the local Electron distribution aside to `electron-dist/` (passed to electron-builder via `electronDist`) so packaging doesn't re-extract and rename Electron's zip in place — a step that used to race with antivirus real-time scanning and fail intermittently with `EPERM`. The original `package.json` is restored when the build finishes.

### Publish a release

The recommended way is to push a semver tag; the GitHub Actions workflow handles the build and upload automatically:

```bash
git checkout master
git pull origin master
npm version patch   # or minor / major — updates package.json and creates a tag
git push origin master --follow-tags
```

The workflow `.github/workflows/release.yml` uses the native `GITHUB_TOKEN` (no personal token needed) and uploads the Windows installer, the Linux AppImage and their `latest.yml` and `latest-linux.yml` to GitHub Releases.

For local testing only (not recommended for production releases):

```bash
npm run build:electron
```

If you still have an old `GH_TOKEN` classic personal access token used for previous releases, revoke it at https://github.com/settings/tokens.

### Tests & Lint

```bash
npm test          # Vitest — the full unit test suite
npm run lint      # oxlint
npm run types     # type-check every project, incrementally, while you work
npx tsc -b        # the reference type check, from scratch
```

## ONNX Models

**The installer carries no AI model.** Since 2026-10-08, `public/oonx` is no longer in `build.extraResources`, and `build.files` already excluded `dist/oonx/**/*` — so nothing leads a model into the package. The 51 models of `scripts/modeles-manifest.json` each come with their size and SHA-256. Forty-six are published on the [`assets`](https://github.com/FabienCouprie/attic/releases/tag/assets) release. The other five are fetched from Hugging Face, at a pinned commit: the two files of MOSS-Image (3.3 GB and 5.7 GB) and the two of FLUX.2 [klein] (2.5 GB each) are larger than a release asset may be, and the terms of the CHiAKi voice forbid redistributing it. They are fetched on demand:

- **in the app**, through the "Fetch the AI models" toolbar icon. Its panel lists **all 51 models** — each with a state mark (`↓` to fetch, `✓` present, `—` no published source) and its weight, so nothing is downloaded before you have seen what it costs. Clicking a present model takes it again, which is how a file damaged by a full disk or an antivirus is repaired; reinstalling the app would not bring it back, since the installer carries none. Downloads go to `%APPDATA%\attic\ressources` on Windows and `~/.local/share/attic/ressources` on Linux, or to the folder named by `dossierModeles` (see [`CONFIGURATION.md`](CONFIGURATION.md)), outside the install directory, so an update never loses them;
- **by the node itself**, on its first run, for ten of them: AI Sound Effect, Compose a MIDI, the two SkyTNT nodes, the three midigenai nodes, Sing a Melody, and the MOSS and Klein image nodes. The other nodes need the toolbar icon first;
- **from a checkout**, with `npm run assets` (see Install above).

This is the price of the decision, and it should be said plainly: **an installation with no network cannot run any node that needs a model** until that model has been fetched once. A model weighs from 0.4 MB to 5.7 GB.

A few nodes take their weights outside the manifest, from Hugging Face on first use, and keep them in the browser cache: the lyrics, translation and image-caption models of Transformers.js, and the Piper voices. Optical character recognition takes its languages from jsDelivr. [`RECENSEMENT-RESEAU.md`](RECENSEMENT-RESEAU.md) lists everything Attic fetches, and from where.

The Sherpa-ONNX ASR node needs five browser WASM files in `public/sherpa-onnx-wasm/`. They are fetched from the `assets` release by `scripts/download-sherpa-wasm.cjs`, run from `postinstall`, and each is checked against a SHA-256 pinned in that script — this is executable WebAssembly, so a file that does not match is refused rather than installed. They used to come from the `@siteed/sherpa-onnx.rn` npm package: 864 MB installed for 12.8 MB actually used, none of its JavaScript ever imported, dragging a React Native toolchain (Metro, Expo) that this Electron app never loads and that carried four unfixable advisories. No upstream replacement exists — the official `sherpa-onnx` package ships only a Node build, and k2-fsa publishes no WASM release assets — so the files are pinned at the version that package shipped.

The SDXS-512 node (`texte-image`) also accepts another bundle through its "Chemin modèle" / "Model path" parameter, provided it sits in the models folder, under `oonx/`.

**Important**: Transformers.js models use `dtype: "fp32"` + `device: "wasm"` + `env.backends.onnx.wasm.proxy = true`. Quantized models (`q8`) cause `DequantizeLinear` errors with onnxruntime-web 1.26+. Two models depart from `fp32`: Qwen2.5-0.5B, in `q4f16`, and Kokoro, in `q8`, which `kokoro-js` runs on its own copy of onnxruntime-web.

## Project Structure

```
src/
  core/          # Framework (registry, DAG, types, metacomponents)
  audio/         # Audio domain (DSP, effects, generators, MIDI, FFT, model training)
  plugins/       # Plugin node definitions (600 nodes)
  ui/            # React UI (canvas, inspector, views, hooks)
  vues-domaine/  # The views drawn inside the nodes (scores, circles, editors)
  parcours/      # Guided exercises
  quiz/          # The quiz questions
  workers/       # Web Workers (DSP and AI inference, off the page's thread)
  docs/          # Generators of the reference tables, and the guards that hold them
  i18n.tsx       # Bilingual FR/EN
electron/
  main.cjs       # Main process; its channels live in the ipc-*.cjs modules beside it
  preload.cjs    # Context bridge
  *.cjs          # Engines, downloads, configuration, crash recovery, security
public/          # Files served as they are, including the log and dialog window pages
types/           # Type declarations shared by electron/, public/ and src/
scripts/         # Assets, packaging, changelog, contracts
exemples/        # The example graphs shipped with the application
tests-e2e/       # Playwright specs, in the browser and in Electron
changelog.d/     # One changelog fragment per change
```

## Documentation

- [`CHANGELOG.md`](CHANGELOG.md) — Release notes per version. A change is written as a fragment of [`changelog.d/`](changelog.d/README.md), poured into the file at release time
- [`AGENTS.md`](AGENTS.md) — The working rules of this repository: the order of checks, the commit rules, the contracts and their guards. Read it before any change
- [`CONFIGURATION.md`](CONFIGURATION.md) — `config.json`: where it is, and each of its keys
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — Diagnostic and architecture cleanup plan
- [`IMPACT.md`](IMPACT.md) — The critical paths: which files look harmless, and what breaks when they change
- [`ROADMAP.md`](ROADMAP.md) — Project roadmap (4 visions)
- [`PORTING-A-DOMAIN.md`](PORTING-A-DOMAIN.md) — How to plug a second domain (e.g. image, ETL) into the existing core/UI, and exactly where that isn't clean yet
- [`ADDING-A-NODE.md`](ADDING-A-NODE.md) — How to add a new plugin node
- [`REMOVING-A-NODE.md`](REMOVING-A-NODE.md) — How to safely remove one
- [`COMPONENTS.md`](COMPONENTS.md) — Generated catalog of every node, with its ports and parameters (regenerate with `npm run docs:components`; a test fails when it no longer matches the registry)
- [`INTERFACE.md`](INTERFACE.md), [`MODULABLES.md`](MODULABLES.md), [`DEPENDANCES-AUDIO.md`](DEPENDANCES-AUDIO.md), `COMPATIBILITE.json` — Four more generated tables: how each node is shown, which effects could still take a curve, what each audio module depends on, and what a saved graph relies on (`npm run docs:interface`, `docs:modulables`, `docs:dependances`, `docs:compatibilite`)
- `LINE-COUNT.md` — Per-file line counts of `src/`, **generated on demand and not versioned** (write it with `npm run docs:lignes`). A versioned copy was touched by every branch that added or removed a file, so two live branches conflicted on it every time; what it measures is held by `src/docs/generer-compte-lignes.test.ts`, which counts `src/` on every run
- [`BUILD-LINUX.md`](BUILD-LINUX.md) — The Linux AppImage: what is published, what has been tried, what remains
- [`RECENSEMENT-RESEAU.md`](RECENSEMENT-RESEAU.md) — Everything Attic fetches from outside, measured, and from which hosts
- [`THIRD_PARTY.md`](THIRD_PARTY.md) — Third-party code, models, tools and data, with their licences and credits
- [`MODELES-BRUITAGE.md`](MODELES-BRUITAGE.md) — Working note on sound-effect generation: why the installed Stable Audio bundle drifts to music, what was measured, and the surveyed alternatives with their licences
- [`COMPOSITION-ASSISTEE.md`](COMPOSITION-ASSISTEE.md) — Evaluation of hosting computer-assisted composition (OpenMusic): what already matches, the one representation that blocks the rest, and the licence question, which ruled porting out while Attic was under the MIT License
- [`QUANTIFICATION-RYTHMIQUE.md`](QUANTIFICATION-RYTHMIQUE.md) — State of the art before writing a line of rhythm quantisation: what GTTM frames and does not solve, the Kant–RQ–qparse lineage that outputs a rhythm tree, why the recent neural work targets a different problem, and the licences
- [`APP-BREAKDOWN.md`](APP-BREAKDOWN.md) — Historical record of the `App.tsx` → hooks extraction (a completed milestone; `App.tsx` has since grown again as features were added)
- [`SECURITY.md`](SECURITY.md) — Vulnerability reporting policy
- [`TERMS_OF_USE.txt`](TERMS_OF_USE.txt) — The licence notice the installer shows: copyright, GPL-3.0-or-later, the additional permission for DirectML; nothing to accept

## Releasing

Pushing a `v*.*.*` tag triggers the `Release Electron` workflow (`.github/workflows/release.yml`), which builds and publishes the Windows installer, then the Linux AppImage.

To measure what an installer occupies once installed: `7z x Attic-Setup-X.Y.Z.exe`, then `7z l "$PLUGINSDIR/app-64.7z"` — its last line gives the uncompressed total, which is the installed footprint.

**The SoundFont stays in the installer.** This is settled and not reopened: it is not a model one chooses to fetch, it is what every MIDI instrument in the catalogue sounds through, so an installer without it would open silent.

What it does share with the models is that it is **not stored in Git**. It travels in `assets.zip` on the dedicated [`assets`](https://github.com/FabienCouprie/attic/releases/tag/assets) release, which the workflow downloads and extracts before building: **2,060,571,648 bytes fetched to obtain 148 MB**, the archive still holding the ONNX models the installer no longer takes. That is a cost on the build, not on what ships, and it is recorded here so it is not mistaken for a question about the SoundFont itself.

If you update the models or SoundFont, recreate `assets.zip` and re-upload it to the `assets` release. **Nothing checks this**: the workflow extracts whatever `assets.zip` currently holds, so a forgotten upload silently ships an installer with stale models — no warning, no build failure.

The **Audiobox Aesthetics** model used by the Aesthetic Score and Aesthetic Comparison nodes (`audiobox-aesthetics.onnx`, 420 MB) is in the manifest like every other model, so `npm run assets` and the toolbar icon both take it; `npm run download:audiobox-aesthetics` remains as the single-model script and checks its size and SHA-256 before installing it into `public/oonx`. To regenerate it, see `scripts/export-audiobox-aesthetics.py`; a new file means a new expected SHA-256 in both the download script and the manifest.

The demo **`music collection`** — opened by default by the Music player, Sound Map and Music explorer, and used by the training exercises — is not in Git either. It is published as `music-collection.zip` on the same release, and `scripts/music-collection.manifest.json` (versioned) lists the name, size and SHA-256 of every file. `npm run download:music-collection` fetches what is missing and refuses an archive that does not match the manifest; it never overwrites a local file that differs. **If you change the collection**, run `node scripts/download-music-collection.cjs --pack <path>.zip`, which rewrites the manifest and builds the archive, upload the archive with `gh release upload assets <path>.zip --clobber`, and commit the manifest.

**Every `build.extraResources` entry is checked twice** by `scripts/verify-bundled-resources.cjs`: before packaging (the source exists and is not empty) and after (`--paquet release/win-unpacked/resources`: same file count and size inside the built app). electron-builder only *warns* when a source is missing, and packages without it — this is how the 3.x installers built by the workflow shipped without `music collection`. Both checks fail the job.

**The built application is then checked and launched before anything is uploaded.** `scripts/modules-du-paquet.cjs --paquet release/win-unpacked/resources/app` verifies that every package the main process requires (`electron/*.cjs`), with the whole chain of its dependencies, is inside the built app, and never above it: the unpacked app sits inside the repository, whose pruned `node_modules` would otherwise hide a missing package. `scripts/lancer-le-paquet.cjs release/win-unpacked/Attic.exe` then starts the built executable on a throwaway profile, strictly offline, and reads through Node's inspector that each of those packages actually loads, that the page mounts from `file:`, that the preload bridge is there and answers, and that the shipped examples are found. The built executable has three Electron fuses turned off (`build.electronFuses` in `package.json`: run as Node, `NODE_OPTIONS`, and the inspector), so the script first checks that they are, then launches a copy placed next to it, with only the inspector fuse turned back on, and deletes it afterwards (`scripts/fusibles-electron.cjs`). The Linux job does the same on `release/linux-unpacked`. `scripts/modules-du-paquet.test.ts` keeps the pruned list, which exists in three copies (both jobs of the workflow and `scripts/build-electron.cjs`), equal to what the main process requires.

**Rehearse before tagging.** The three failed release runs (v5.0.1, v5.1.1, v5.1.3) all failed while building, after the tag had been pushed. Running the workflow by hand with `essai` checked builds, checks and launches everything on both systems, from any branch or commit given as `tag`, and uploads nothing.

> **Do not build and upload the installer by hand.** It looks equivalent and is not. `electron-builder` emits `latest.yml` alongside the `.exe`, and `electron-updater` fetches that file *first*: without it, every installed client fails its update check with `Cannot find latest.yml in the latest release artifacts`, while the release page still looks complete. Releases 3.1.0 and 3.1.1 shipped that way and had no working auto-update until 3.1.3. A hand-made build also skips what the workflow does on purpose — disabling asar (packaging this app's bundled assets into a single archive exhausts memory) and pruning `dependencies` to the four modules the main process actually loads.
>
> Push the tag and let the workflow publish. If its output is wrong, fix the workflow rather than working around it.

## License

Copyright (C) 2026 Fabien Couprie. Attic is free software, licensed under the GNU General Public
License, version 3 or (at your option) any later version — see [LICENSE](LICENSE). Versions up to
5.1.3 were published under the MIT License and remain available under it.

As an additional permission under section 7 of that licence, Attic may be linked or combined with
Microsoft DirectML, the DirectX Shader Compiler and the Microsoft Visual C++ Redistributable, which
ONNX Runtime loads on Windows. [TERMS_OF_USE.txt](TERMS_OF_USE.txt), the notice the installer
shows, gives its exact wording; installing or running Attic requires accepting nothing.

The demo music collection bundled with Attic is licensed under the Creative Commons
Attribution-ShareAlike 4.0 International licence ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)),
except one third-party sound effect under CC0; [THIRD_PARTY.md](THIRD_PARTY.md) lists its files
and credits.

Powered by Stability AI — the "AI Sound Effect" node runs Stable Audio 3 small-sfx, licensed under
the [Stability AI Community License](https://stability.ai/community-license-agreement). Model
licences and required attributions are listed in [THIRD_PARTY.md](THIRD_PARTY.md); note that the
Demucs weights are provided for scientific, non-commercial use only
