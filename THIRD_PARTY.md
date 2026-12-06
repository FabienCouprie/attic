# Third-Party Licenses

This file lists the licenses and copyrights of assets and dependencies
included in Attic.

## Bundled Assets (extraResources)

### ONNX Models

| File | License | Copyright |
|---|---|---|
| `htdemucs_6s.onnx` | **Code MIT ; weights: scientific / non-commercial use only** (see note below) | Copyright (c) Meta Platforms, Inc. — Demucs v4 (HT-Demucs), 6-stem. ONNX export by StemSplit (`StemSplitio/htdemucs-6s-onnx`) |
| `htdemucs_fp16weights.onnx` | **Code MIT ; weights: scientific / non-commercial use only** (see note below) | Copyright (c) Meta Platforms, Inc. — Demucs v4 (HT-Demucs), fp16 weights |
| `basic-pitch.onnx` | Apache-2.0 | Copyright (c) Spotify AB — Basic Pitch (Bittner, Bosch, Rubinstein, Meseguer-Brocal, Ewert, ICASSP 2022), `saved_models/icassp_2022/nmp.onnx`, taken byte-for-byte from the upstream package |
| `modele-separation.onnx` | MIT | Ultimate Vocal Remover — MDX-Net UVR_MDXNET_9482 |
| `model_genre.onnx` | **Undeclared** (see note below) | HuBERT fine-tuned for genre classification on GTZAN. Base model: `facebook/hubert-base-ls960` (Apache-2.0). The fine-tune declared no licence, and its repository is no longer reachable |
| `gtcrn.onnx` | MIT | Copyright (c) 2024 Rong Xiaobin — GTCRN speech enhancement (https://github.com/Xiaobin-Rong/gtcrn), export `stream/onnx_models/gtcrn.onnx` |
| `audiobox-aesthetics.onnx` | CC-BY 4.0 (weights and most code); MIT (WavLM components derived from microsoft/unilm) | Copyright (c) Meta Platforms, Inc. — Audiobox Aesthetics (https://github.com/facebookresearch/audiobox-aesthetics), weights `facebook/audiobox-aesthetics` on Hugging Face, exported to ONNX (FP32) for Attic. Changes: the positional convolution's weight normalization is folded into a constant weight, and the output de-normalization is included in the graph; scores are unchanged (measured within 2e-5). |
| `stable-audio-3-small-music/` | Stability AI Community License | Stability AI — Stable Audio 3 small-music (ONNX export by lsb) |
| `stable-audio-3-small-music/onnx/encoder_q4.onnx` | Stability AI Community License | Stability AI — Stable Audio 3 small-music audio encoder (ONNX export by bgkb) |
| `sdcpp/moss-image-sft-q4_k.gguf` | Apache-2.0 | OpenMOSS — MOSS-Image SFT (`OpenMOSS-Team/MOSS-Image-SFT`), converted to GGUF Q4_K by leejet (`leejet/MOSS-Image-SFT-GGUF`, commit `238daf4`). Downloaded from Hugging Face at that pinned commit, its size exceeding a release asset |
| `sdcpp/qwen3.5-9b-q4_k_m.gguf` | Apache-2.0 | Qwen — Qwen3.5-9B, converted to GGUF Q4_K_M by Unsloth (`unsloth/Qwen3.5-9B-GGUF`, commit `3885219`), the text encoder of MOSS-Image. Downloaded from Hugging Face at that pinned commit, its size exceeding a release asset |
| `sdcpp/flux2-vae.safetensors` | Apache-2.0 | Black Forest Labs — the FLUX.2 VAE, as published by `Comfy-Org/MOSS-Image` for MOSS-Image |
| `sdcpp/moss-image-tokenizer.json` | Apache-2.0 | OpenMOSS — the tokenizer of MOSS-Image SFT, on the Qwen3.5 vocabulary |
| `audiocpp/chatterbox-q8_0.gguf` | MIT | Copyright (c) Resemble AI — Chatterbox (`ResembleAI/chatterbox`). GGUF conversion by the audio.cpp project, whose repository declares no licence of its own |
| `audiocpp/ced-base-f32.gguf` | Apache-2.0 | CED — Consistent Ensemble Distillation audio tagger. GGUF conversion published by the audio.cpp project (`audio-cpp/audio.cpp-gguf`, `CED-GGUF/`), which declares Apache-2.0 for this family. Its five hundred and twenty-seven class names come from the AudioSet ontology, published by Google under CC-BY-4.0; none of AudioSet's recordings are included |
| `audiocpp/mel-band-roformer-f16.gguf` | MIT | Mel-Band RoFormer vocal separation. GGUF conversion published by the audio.cpp project (`audio-cpp/audio.cpp-gguf`, `Mel-Band-RoFormer-GGUF/`), whose licence table gives MIT and names `mlx-community/mel-roformer-mlx` as the original weights; that repository declares MIT in turn. Its model card is empty, so no original training checkpoint is named and the attribution stops at those two publications |
| `tts-speecht5/` | MIT | Copyright (c) Microsoft Corporation — SpeechT5 (`microsoft/speecht5_tts`, `microsoft/speecht5_hifigan`). ONNX export by Xenova, which declares no licence of its own. Speaker embeddings from the CMU ARCTIC corpus, Carnegie Mellon University |
| `tts-mms/` | **weights: non-commercial use only** (CC-BY-NC 4.0) | Copyright (c) Meta Platforms, Inc. — MMS-TTS (`facebook/mms-tts`), seven languages. ONNX export by Xenova |
| `text2midi-v2/encodeur.onnx` | Apache-2.0 | AMAAI Lab — text2midi (Keshav Bhandari, Abhinaba Roy, Kyra Wang, Geeta Puri, Simon Colton, Dorien Herremans, « Text2midi: Generating Symbolic Music from Captions », AAAI 2025), weights `amaai-lab/text2midi` at commit `9bc9147`: the T5-base text encoder, exported to ONNX (FP32) for Attic by `scripts/export-text2midi.py` (see note below) |
| `text2midi-v2/croisee.onnx`, `text2midi-v2/pas.onnx` | Apache-2.0 | AMAAI Lab — text2midi, same weights: the 18-layer MIDI decoder, exported to ONNX (FP32) for Attic as its cross-attention keys and values and one cached step |
| `text2midi-v2-fp16/encodeur.onnx` | Apache-2.0 | AMAAI Lab — text2midi, same weights: the text encoder, exported to ONNX with FP16 computation for Attic |
| `text2midi-v2-fp16/croisee.onnx`, `text2midi-v2-fp16/pas.onnx` | Apache-2.0 | AMAAI Lab — text2midi, same weights: the MIDI decoder, exported to ONNX with FP16 computation for Attic, as above |
| `text2midi-v2/vocab_remi.json`, `text2midi-v2-fp16/vocab_remi.json` | Apache-2.0 | AMAAI Lab — text2midi, the REMI vocabulary `vocab_remi.pkl` (a MidiTok 3.0.3 tokenizer) at commit `9bc9147`, rewritten as JSON |
| `text2midi-v2/spiece.model`, `text2midi-v2-fp16/spiece.model` | Apache-2.0 | Google — the SentencePiece model of FLAN-T5 (`google/flan-t5-base`), taken byte-for-byte |

#### Note — Demucs weights (`htdemucs_6s.onnx`, `htdemucs_fp16weights.onnx`)

The Demucs **source code** is MIT-licensed. Its **pretrained weights are not**: the author of
Demucs states that "the model weights are not covered by the MIT license, and are provided only
for scientific purposes" ([facebookresearch/demucs#327](https://github.com/facebookresearch/demucs/issues/327)).
The restriction comes from the training data: MUSDB18-HQ is distributed for educational purposes
only and is not to be used commercially without the copyright holders' permission, and parts of it
are CC BY-NC-SA.

Attic is free, open-source and **non-commercial**, which is the basis on which these weights are
used here. Third-party ONNX exports that re-label these weights "MIT" do not grant rights the
author did not give, and this file does not repeat that claim.

**Redistribution.** On 2026-10-08 the owner of Attic decided that the scientific reserve is not
determinative and that only **commercial use** is excluded. These weights are therefore mirrored
on Attic's own `assets` release, so that an installation without bundled models can fetch them.
Anyone who takes them from there remains bound by the same limit: **non-commercial use only**, and
the attributions below.

Required attributions:

- Copyright (c) Meta Platforms, Inc. — Demucs, MIT licence for the code
  (https://github.com/facebookresearch/demucs/blob/main/LICENSE)
- HT-Demucs paper:

  ```bibtex
  @inproceedings{rouard2023hybrid,
    title={Hybrid Transformers for Music Source Separation},
    author={Rouard, Simon and Massa, Francisco and D{\'e}fossez, Alexandre},
    booktitle={IEEE International Conference on Acoustics, Speech and Signal Processing (ICASSP)},
    year={2023},
    organization={IEEE}
  }
  ```

- Training dataset: Rafii, Z., Liutkus, A., Stöter, F. R., Mimilakis, S. I., & Bittner, R. (2019).
  *MUSDB18-HQ — An uncompressed version of MUSDB18.* https://doi.org/10.5281/zenodo.3338373

#### Note — text2midi (`text2midi-v2/`, `text2midi-v2-fp16/`)

The weights and the REMI vocabulary are published by the AMAAI Lab under Apache-2.0
(`amaai-lab/text2midi` on Hugging Face, commit `9bc9147`); the code that defines the model is MIT.
Attic redistributes an ONNX export of them, in FP32 and in FP16, mirrored on the `assets` release.

Required attribution:

```bibtex
@inproceedings{bhandari2025text2midi,
  title={Text2midi: Generating Symbolic Music from Captions},
  author={Bhandari, Keshav and Roy, Abhinaba and Wang, Kyra and Puri, Geeta and Colton, Simon and Herremans, Dorien},
  booktitle={Proceedings of the 39th AAAI Conference on Artificial Intelligence (AAAI 2025)},
  year={2025}
}
```

**Training data.** The model was trained on MidiCaps (MIDI files from the Lakh MIDI Dataset,
CC-BY 4.0; captions CC BY-SA 4.0) and on SymphonyNet, whose data licence is not written anywhere
(its code is MIT). No training data is redistributed with the model.

**The text encoder is not FLAN-T5.** The reference code loads `google/flan-t5-base` and then
re-initialises every weight matrix (Xavier), after the load; the published file confirms it. The
encoder keeps only FLAN-T5's configuration and its normalisation weights. Only FLAN-T5's
SentencePiece model, `spiece.model` (Apache-2.0, Google), is taken from `google/flan-t5-base`.

**The export reproduces the reference computation, its defects included**: no position is encoded,
and the self-attention splits its heads without a transpose, so that what a position sees depends on
the length of the sequence. The decoder is exported in the layout of its training (2047 positions),
where a position's keys and values no longer change as the sequence grows: `croisee.onnx` computes
the cross-attention keys and values once, and `pas.onnx` computes one position from the cached ones.
Its fidelity, against a full pass of the unmodified reference code, is measured and written in
`scripts/export-text2midi.py`.

#### Note — Stable Audio 3 (`stable-audio-3-small-music/`)

> **Depuis 5.0.5, ce paquet n'est plus référencé par le manifeste** : les deux nœuds qui
> l'employaient, la génération musicale et sa continuation, ont été retirés. L'asset reste publié
> sur la release `assets` et n'est plus téléchargé par l'application. Le paquet de bruitage,
> `stable-audio-3-small-sfx/`, relève de la même licence et reste employé.

This Stability AI Model is licensed under the Stability AI Community License, Copyright © Stability
AI Ltd. All Rights Reserved.

The Community License allows redistribution, and requires three things of anyone who redistributes:
a copy of the agreement must travel with the model, the notice above must be kept in a notice file
(this one), and "Powered by Stability AI" must be displayed. It reserves commercial use to
organisations under one million dollars of annual revenue; Attic is free, open-source and
non-commercial.

Agreement: https://stability.ai/community-license-agreement — a copy is shipped with the model
archive as `LICENSE-STABILITY.md`.

ONNX export by lsb (`lsb/stable-audio-3-small-music-onnx`) and bgkb.

#### Note — Basic Pitch (`basic-pitch.onnx`)

> **Depuis le 2026-11-14, ce fichier n'est plus référencé par le manifeste** : le seul nœud qui
> l'employait, le « Transcripteur MIDI », a été retiré, la « Transcription MIDI » faisant le même
> travail. L'asset reste publié sur la release `assets` et n'est plus téléchargé par l'application.

#### Note — genre classifier (`model_genre.onnx`)

This file is a HuBERT fine-tune exported to ONNX. Its upstream repository declared no licence and
is no longer reachable; the base model (`facebook/hubert-base-ls960`) is Apache-2.0, and the GTZAN
dataset it was fine-tuned on is a research dataset with no formal licence. **The chain of rights
cannot be documented, and no permission can be cited for it.**

On 2026-10-08 the owner of Attic decided to redistribute it from the `assets` release all the
same, on the same non-commercial terms as the rest. This is not the Demucs case: there the licence
is known and only commercial use is excluded, whereas here nothing authorises the redistribution —
it is a risk knowingly taken, recorded here so that it is not mistaken for a cleared one. Anyone
who takes this file does so on the same footing.

### SoundFont

| File | License | Copyright |
|---|---|---|
| `FluidR3_GM.sf2` | MIT | Copyright (c) 2000-2002, 2008 Frank Wen — FluidR3 General MIDI SoundFont |

### Magenta checkpoints

| Folder | License | Copyright |
|---|---|---|
| `magenta/drums_2bar_nade_9_q2/` | **Not written** (see note below) | Google Magenta — MusicVAE drum model, checkpoint `music_vae/drums_2bar_nade_9_q2` |
| `magenta/melody_rnn/` | **Not written** (see note below) | Google Magenta — MusicRNN melody model, checkpoint `music_rnn/melody_rnn` |
| `magenta/mel_2bar_small/` | **Not written** (see note below) | Google Magenta — MusicVAE two-bar melody model, checkpoint `music_vae/mel_2bar_small` |
| `magenta/groovae_2bar_humanize/` | **Not written** (see note below) | Google Magenta — GrooVAE humanization model, checkpoint `music_vae/groovae_2bar_humanize` |
| `magenta/piano_genie/` | **Not written** (see note below) | Google Magenta — Piano Genie, checkpoint `piano_genie/model/epiano/stp_iq_auto_contour_dt_166006` |
| `magenta/coconet_bach/` | **Not written** (see note below) | Google Magenta — Coconet (Cheng-Zhi Anna Huang, Tim Cooijmans, Adam Roberts, Aaron Courville, Douglas Eck, « Counterpoint by Convolution », ISMIR 2017), checkpoint `coconet/bach` from `storage.googleapis.com/magentadata/js/checkpoints`, 553,436 + 42,478 bytes, mirrored on the `assets` release |

**About the five MusicVAE, MusicRNN, GrooVAE and Piano Genie checkpoints.** They come from
`storage.googleapis.com/magentadata/js/checkpoints`, mirrored on the `assets` release with their
SHA-256 (`scripts/download-magenta.cjs`). Read at the source on 2026-11-22: magenta-js's checkpoint
page (`music/checkpoints/README.md`) invites downloading them « to use locally or host yourself »,
and states no licence; the checkpoint folders hold weights and configuration, with no licence file;
the magenta-js repository that publishes and loads them is Apache-2.0. The licence of the weights
themselves is therefore not written, which is what this table says.

**About `coconet_bach`.** No licence is written for this checkpoint. Its folder holds the weights and
their manifest, with no licence file; it is not listed in magenta-js's checkpoint index
(`music/checkpoints/checkpoints.json`); the code that loads it, `@magenta/music`, is Apache-2.0. Its
training corpus, `czhuang/JSB-Chorales-dataset`, declares no licence either, the chorales themselves
being in the public domain. On 2026-11-22 the owner of Attic decided to mirror it on the `assets`
release all the same, and this absence is recorded here so that it is not mistaken for a cleared one.

### Corpora

| File | License | Copyright |
|---|---|---|
| `oonx/corpus-chorals-bach-dcml-2.json` | CC0-1.0, with 489 pitches corrected after a CC BY-NC-SA 4.0 encoding (see note below) | Digital and Cognitive Musicology Lab, `DCMLab/bach_chorales` v2.0, from Ulrich Kaiser's Capella files (« Der vierstimmige Satz », Bärenreiter, 2002); corrections after Craig Sapp, `craigsapp/bach-370-chorales`; mirrored on the `assets` release |

**About the Bach chorales corpus.** The 361 notes tables of `DCMLab/bach_chorales` v2.0 are released
under CC0 1.0. On 2026-11-22 they were compared note by note with Craig Sapp's Humdrum encoding of
the 370 chorales (CC BY-NC-SA 4.0), which is not redistributed here. Where both encodings hold a note
in the same voice at the same onset and their pitches differ, outside six chorales the comparison
does not pair with confidence, the pitch was taken from Sapp: 489 pitches, each listed in the file
itself with its value before and after. No note of Sapp's encoding is added. The six chorales are
delivered unchanged and named in the file. On 2026-11-22 the owner of Attic decided to correct these
pitches and to mirror the result on the `assets` release; whether 489 corrected pitch values carry
the ShareAlike condition of their source is recorded here as an open question, not a cleared one.

### SFZ drum kit (no third party)

`sfz/kit-attic/` holds eight percussion samples and their `.sfz` file. They are **generated by Attic
itself** — the same synthesis as the Advanced Drum Sequencer, rendered to WAV by
`npm run kit:generer` — so no third-party sample, recording or library is redistributed. Listed here
because it is a bundled resource an auditor will find in the installer, not because a licence is owed.

### External Binaries

| Binary | License | Copyright |
|---|---|---|
| `songsee` (CLI) | MIT | Copyright (c) Peter Steinberger / openclaw — Spectrogram/visualization CLI (https://github.com/openclaw/songsee), pinned at v0.1.3 |
| `acestep.cpp` (`ace-lm`, `ace-synth`, `ggml*`) | MIT | Copyright (c) ServeurpersoCom — local song generation on ggml (https://github.com/ServeurpersoCom/acestep.cpp), pinned at commit `de858d8e` |
| `stable-diffusion.cpp` (`sd-cli`, `stable-diffusion.dll`, `ggml*`) | MIT | Copyright (c) 2023 leejet — image diffusion on ggml (https://github.com/leejet/stable-diffusion.cpp), pinned at commit `be48649`; ggml Copyright (c) 2023-2026 The ggml authors. Both licence texts ship next to the binaries |
| `libwebp.dll`, `libwebpmux.dll`, `libsharpyuv.dll`, `webm.dll` (with stable-diffusion.cpp) | BSD-3-Clause | Copyright (c) Google Inc. — libwebp and libwebm, as built into the upstream stable-diffusion.cpp package |
| `msvcp140*.dll`, `vcruntime140*.dll`, `vcomp140.dll` (with stable-diffusion.cpp) | Microsoft Visual C++ Redistributable | Copyright (c) Microsoft Corporation — the runtime that the stable-diffusion.cpp binaries call, version 14.44, taken from the audio.cpp package that already ships it |

### Csound

Five Attic nodes run **Csound** through its WebAssembly port (`@csound/browser`, LGPL-2.1): a free
orchestra and score, a MIDI-driven instrument, an audio effect, physical-model instruments and
spectral processing. The library is used unmodified and loaded at runtime.

Csound was written by **Barry Vercoe** at the MIT Media Lab in 1986, in the line of the MUSIC N
languages begun by Max Mathews. It has been developed since by a large community, among whom
**John ffitch**, **Victor Lazzarini**, **Steven Yi**, **Michael Gogins**, **Joachim Heintz**,
**Øyvind Brandtsegg**, **Iain McCurdy**, **Andrés Cabrera**, **Rory Walsh**, **Richard Boulanger**
and **François Pinot**. The system is maintained at <https://github.com/csound/csound>.

The reference citation, as the project asks it to be given:

> Lazzarini, V., Yi, S., ffitch, J., Heintz, J., Brandtsegg, Ø., McCurdy, I. (2016).
> *Csound: A Sound and Music Computing System*. Springer. ISBN 978-3-319-45368-2.

See also Richard Boulanger (ed.), *The Csound Book* (MIT Press, 2000), the standard reference for
the language.

### DDSP and SPICE checkpoints

« DDSP Tone Transfer » used to load these at run time, from `storage.googleapis.com` and
`tfhub.dev`. Since 2026-11-23 they ship with the application, under `public/magenta/`, mirrored on
the `assets` release as `magenta-ddsp.zip` and `magenta-spice.zip`, with every file's SHA-256 in
`scripts/modeles-manifest.json`.

| Folder | License | Copyright |
|---|---|---|
| `magenta/ddsp/` | **Not written** (see note below) | Google Magenta — DDSP (Jesse Engel, Lamtharn Hantrakul, Chenjie Gu, Adam Roberts, « DDSP: Differentiable Digital Signal Processing », ICLR 2020), checkpoints `ddsp/violin`, `ddsp/flute`, `ddsp/tenor_saxophone` and `ddsp/trumpet` from `storage.googleapis.com/magentadata/js/checkpoints`, 17,077,958 bytes |
| `magenta/spice/` | Apache-2.0 | Google — SPICE (Beat Gfeller, Christian Frank, Dominik Roblek, Matt Sharifi, Marco Tagliasacchi, Mihajlo Velimirović, « SPICE: Self-supervised Pitch Estimation », 2019), TensorFlow.js model `google/spice`, version 2, 8,763,115 bytes. The licence is the one its Kaggle model page declares |

**About `magenta/ddsp/`.** No licence is written for these four checkpoints. Their folders hold the
weights, `model.json` and `settings.json`, with no licence file; the code that loads them,
`@magenta/music`, is Apache-2.0. On 2026-11-23 the owner of Attic decided to redistribute them from
the `assets` release, as for Coconet; this absence is recorded here so that it is not mistaken for
a cleared licence.

## Dependencies (npm)

| Package | License | Copyright |
|---|---|---|
| `@huggingface/transformers` | Apache 2.0 | HuggingFace |
| `@huggingface/tokenizers` | Apache 2.0 | HuggingFace |
| `onnxruntime-web` | MIT | Microsoft |
| `onnxruntime-node` | MIT | Microsoft |
| `resonance-audio` | Apache 2.0 | Google — Resonance Audio SDK |
| `@xyflow/react` | MIT | xyflow |
| `react` / `react-dom` | MIT | Meta/Facebook |
| `electron` | MIT | OpenJS Foundation |
| `electron-updater` | MIT | electron-builder |
| `electron-builder` | MIT | electron-builder |
| `adm-zip` | MIT | caolan |
| `lamejs` | LGPL | lamejs contributors |
| `midi-file` | MIT | midi-file contributors |
| `vite` | MIT | Vite |
| `vitest` | MIT | Vitest |
| `typescript` | Apache 2.0 | Microsoft |
| `tonal` | MIT | danigb |
| `@magenta/music` | Apache 2.0 | Google — Magenta.js (https://github.com/magenta/magenta-js), the models behind the Magenta nodes and « Harmonize (Coconet) » |
| `@tensorflow/tfjs` | Apache 2.0 | Copyright 2018 Google LLC — TensorFlow.js, on which `@magenta/music` runs |
| `verovio` | LGPL-3.0-or-later | Laurent Pugin and others — Verovio (https://www.verovio.org), the engraving and score-reading engine. Its two WebAssembly modules, `verovio-module.mjs` and `verovio-module-hum.mjs`, are used unmodified, loaded at runtime as separate files |
| `vexflow` | MIT | 0xfe |
| `jsdom` | MIT | jsdom contributors |
| `soundtouchjs` | LGPL-2.1 | SoundTouchJS contributors |
| `time-stretch` | MIT | Dmitry Iv. |
| `libpd-wasm` | BSD-3-Clause | hyrfilm / libpd-wasm contributors |
| `@csound/browser` | LGPL-2.1 | The Csound developers — see the note below — Csound compiled to WebAssembly (https://github.com/csound/csound/tree/master/wasm/browser). The library is used unmodified, as a separate file (`dist/csound.js`) loaded at runtime; the LGPL-2.1 text reproduced below for `soundtouchjs` applies to it as well. Note that version 7.x of this package is published under Apache 2.0; Attic pins 6.17.3, which is LGPL-2.1. |
| `meyda` | MIT | Meyda contributors |
| `mathjs` | Apache 2.0 | Jos de Jong |
| `wavesurfer.js` | BSD-3-Clause | katspaugh and contributors |
| `tone` | MIT | Yotam Mann and Tone.js contributors |
| `node-web-audio-api` | BSD-3-Clause | Ircam / Benjamin Matuszewski |
| `ephone` | GPL-3.0-or-later | sjmik / eSpeak-NG contributors |

## GNU Lesser General Public License v2.1

The following text is the license of the `soundtouchjs` library. It is reproduced here because the library is licensed under the LGPL-2.1 and a copy of the license must accompany the software.

```
                  GNU LESSER GENERAL PUBLIC LICENSE
                       Version 2.1, February 1999

 Copyright (C) 1991, 1999 Free Software Foundation, Inc.
 51 Franklin Street, Fifth Floor, Boston, MA  02110-1301  USA
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.

[This is the first released version of the Lesser GPL.  It also counts
 as the successor of the GNU Library Public License, version 2, hence
 the version number 2.1.]

                            Preamble

  The licenses for most software are designed to take away your
freedom to share and change it.  By contrast, the GNU General Public
Licenses are intended to guarantee your freedom to share and change
free software--to make sure the software is free for all its users.

  This license, the Lesser General Public License, applies to some
specially designated software packages--typically libraries--of the
Free Software Foundation and other authors who decide to use it.  You
can use it too, but we suggest you first think carefully about whether
this license or the ordinary General Public License is the better
strategy to use in any particular case, based on the explanations below.

  When we speak of free software, we are referring to freedom of use,
not price.  Our General Public Licenses are designed to make sure that
you have the freedom to distribute copies of free software (and charge
for this service if you wish); that you receive source code or can get
it if you want it; that you can change the software and use pieces of
it in new free programs; and that you are informed that you can do
these things.

  To protect your rights, we need to make restrictions that forbid
distributors to deny you these rights or to ask you to surrender these
rights.  These restrictions translate to certain responsibilities for
you if you distribute copies of the library or if you modify it.

  For example, if you distribute copies of the library, whether gratis
or for a fee, you must give the recipients all the rights that we gave
you.  You must make sure that they, too, receive or can get the source
code.  If you link other code with the library, you must provide
complete object files to the recipients, so that they can relink them
with the library after making changes to the library and recompiling
it.  And you must show them these terms so they know their rights.

  We protect your rights with a two-step method: (1) we copyright the
library, and (2) we offer you this license, which gives you legal
permission to copy, distribute and/or modify the library.

  To protect each distributor, we want to make it very clear that
there is no warranty for the free library.  Also, if the library is
modified by someone else and passed on, the recipients should know
that what they have is not the original version, so that the original
author's reputation will not be affected by problems that might be
introduced by others.

  Finally, software patents pose a constant threat to the existence of
any free program.  We wish to make sure that a company cannot
effectively restrict the users of a free program by obtaining a
restrictive license from a patent holder.  Therefore, we insist that
any patent license obtained for a version of the library must be
consistent with the full freedom of use specified in this license.

  Most GNU software, including some libraries, is covered by the
ordinary GNU General Public License.  This license, the GNU Lesser
General Public License, applies to certain designated libraries, and
is quite different from the ordinary General Public License.  We use
this license for certain libraries in order to permit linking those
libraries into non-free programs.

  When a program is linked with a library, whether statically or using
a shared library, the combination of the two is legally speaking a
combined work, a derivative of the original library.  The ordinary
General Public License therefore permits such linking only if the
entire combination fits its criteria of freedom.  The Lesser General
Public License permits more lax criteria for linking other code with
the library.

  We call this license the "Lesser" General Public License because it
does Less to protect the user's freedom than the ordinary General
Public License.  It also provides other free software developers Less
of an advantage over competing non-free programs.  These disadvantages
are the reason we use the ordinary General Public License for many
libraries.  However, the Lesser license provides advantages in certain
special circumstances.

  For example, on rare occasions, there may be a special need to
encourage the widest possible use of a certain library, so that it becomes
a de-facto standard.  To achieve this, non-free programs must be
allowed to use the library.  A more frequent case is that a free
library does the same job as widely used non-free libraries.  In this
case, there is little to gain by limiting the free library to free
software only, so we use the Lesser General Public License.

  In other cases, permission to use a particular library in non-free
programs enables a greater number of people to use a large body of
free software.  For example, permission to use the GNU C Library in
non-free programs enables many more people to use the whole GNU
operating system, as well as its variant, the GNU/Linux operating
system.

  Although the Lesser General Public License is Less protective of the
users' freedom, it does ensure that the user of a program that is
linked with the Library has the freedom and the wherewithal to run
that program using a modified version of the Library.

  The precise terms and conditions for copying, distribution and
modification follow.  Pay close attention to the difference between a
"work based on the library" and a "work that uses the library".  The
former contains code derived from the library, whereas the latter must
be combined with the library in order to run.

                  GNU LESSER GENERAL PUBLIC LICENSE
   TERMS AND CONDITIONS FOR COPYING, DISTRIBUTION AND MODIFICATION

  0. This License Agreement applies to any software library or other
program which contains a notice placed by the copyright holder or
other authorized party saying it may be distributed under the terms of
this Lesser General Public License (also called "this License").
Each licensee is addressed as "you".

  A "library" means a collection of software functions and/or data
prepared so as to be conveniently linked with application programs
(which use some of those functions and data) to form executables.

  The "Library", below, refers to any such software library or work
which has been distributed under these terms.  A "work based on the
Library" means either the Library or any derivative work under
copyright law: that is to say, a work containing the Library or a
portion of it, either verbatim or with modifications and/or translated
straightforwardly into another language.  (Hereinafter, translation is
included without limitation in the term "modification".)

  "Source code" for a work means the preferred form of the work for
making modifications to it.  For a library, complete source code means
all the source code for all modules it contains, plus any associated
interface definition files, plus the scripts used to control compilation
and installation of the library.

  Activities other than copying, distribution and modification are not
covered by this License; they are outside its scope.  The act of
running a program using the Library is not restricted, and output from
such a program is covered only if its contents constitute a work based
on the Library (independent of the use of the Library in a tool for
writing it).  Whether that is true depends on what the Library does
and what the program that uses the Library does.

  1. You may copy and distribute verbatim copies of the Library's
complete source code as you receive it, in any medium, provided that
you conspicuously and appropriately publish on each copy an
appropriate copyright notice and disclaimer of warranty; keep intact
all the notices that refer to this License and to the absence of any
warranty; and distribute a copy of this License along with the
Library.

  You may charge a fee for the physical act of transferring a copy,
and you may at your option offer warranty protection in exchange for a
fee.

  2. You may modify your copy or copies of the Library or any portion
of it, thus forming a work based on the Library, and copy and
distribute such modifications or work under the terms of Section 1
above, provided that you also meet all of these conditions:

    a) The modified work must itself be a software library.

    b) You must cause the files modified to carry prominent notices
    stating that you changed the files and the date of any change.

    c) You must cause the whole of the work to be licensed at no
    charge to all third parties under the terms of this License.

    d) If a facility in the modified Library refers to a function or a
    table of data to be supplied by an application program that uses
    the facility, other than as an argument passed when the facility
    is invoked, then you must make a good faith effort to ensure that,
    in the event an application does not supply such function or
    table, the facility still operates, and performs whatever part of
    its purpose remains meaningful.

    (For example, a function in a library to compute square roots has
    a purpose that is entirely well-defined independent of the
    application.  Therefore, Subsection 2d requires that any
    application-supplied function or table used by this function must
    be optional: if the application does not supply it, the square
    root function must still compute square roots.)

These requirements apply to the modified work as a whole.  If
identifiable sections of that work are not derived from the Library,
and can be reasonably considered independent and separate works in
themselves, then this License, and its terms, do not apply to those
sections when you distribute them as separate works.  But when you
distribute the same sections as part of a whole which is a work based
on the Library, the distribution of the whole must be on the terms of
this License, whose permissions for other licensees extend to the
entire whole, and thus to each and every part regardless of who wrote
it.

Thus, it is not the intent of this section to claim rights or contest
your rights to work written entirely by you; rather, the intent is to
exercise the right to control the distribution of derivative or
collective works based on the Library.

In addition, mere aggregation of another work not based on the Library
with the Library (or with a work based on the Library) on a volume of
a storage or distribution medium does not bring the other work under
the scope of this License.

  3. You may opt to apply the terms of the ordinary GNU General Public
License instead of this License to a given copy of the Library.  To do
this, you must alter all the notices that refer to this License, so
that they refer to the ordinary GNU General Public License, version 2,
instead of to this License.  (If a newer version than version 2 of the
ordinary GNU General Public License has appeared, then you can specify
that version instead if you wish.)  Do not make any other change in
these notices.

  Once this change is made in a given copy, it is irreversible for
that copy, so the ordinary GNU General Public License applies to all
subsequent copies and derivative works made from that copy.

  This option is useful when you wish to copy part of the code of
the Library into a program that is not a library.

  4. You may copy and distribute the Library (or a portion or
derivative of it, under Section 2) in object code or executable form
under the terms of Sections 1 and 2 above provided that you accompany
it with the complete corresponding machine-readable source code, which
must be distributed under the terms of Sections 1 and 2 above on a
medium customarily used for software interchange.

  If distribution of object code is made by offering access to copy
from a designated place, then offering equivalent access to copy the
source code from the same place satisfies the requirement to
distribute the source code, even though third parties are not
compelled to copy the source along with the object code.

  5. A program that contains no derivative of any portion of the
Library, but is designed to work with the Library by being compiled or
linked with it, is called a "work that uses the Library".  Such a
work, in isolation, is not a derivative work of the Library, and
therefore falls outside the scope of this License.

  However, linking a "work that uses the Library" with the Library
creates an executable that is a derivative of the Library (because it
contains portions of the Library), rather than a "work that uses the
library".  The executable is therefore covered by this License.
Section 6 states terms for distribution of such executables.

  When a "work that uses the Library" uses material from a header file
that is part of the Library, the object code for the work may be a
derivative work of the Library even though the source code is not.
Whether this is true is especially significant if the work can be
linked without the Library, or if the work is itself a library.  The
threshold for this to be true is not precisely defined by law.

  If such an object file uses only numerical parameters, data
structure layouts and accessors, and small macros and small inline
functions (ten lines or less in length), then the use of the object
file is unrestricted, regardless of whether it is legally a derivative
work.  (Executables containing this object code plus portions of the
Library will still fall under Section 6.)

  Otherwise, if the work is a derivative of the Library, you may
distribute the object code for the work under the terms of Section 6.
Any executables containing that work also fall under Section 6,
whether or not they are linked directly with the Library itself.

  6. As an exception to the Sections above, you may also combine or
link a "work that uses the Library" with the Library to produce a
work containing portions of the Library, and distribute that work
under terms of your choice, provided that the terms permit
modification of the work for the customer's own use and reverse
engineering for debugging such modifications.

  You must give prominent notice with each copy of the work that the
Library is used in it and that the Library and its use are covered by
this License.  You must supply a copy of this License.  If the work
during execution displays copyright notices, you must include the
copyright notice for the Library among them, as well as a reference
directing the user to the copy of this License.  Also, you must do one
of these things:

    a) Accompany the work with the complete corresponding
    machine-readable source code for the Library including whatever
    changes were used in the work (which must be distributed under
    Sections 1 and 2 above); and, if the work is an executable linked
    with the Library, with the complete machine-readable "work that
    uses the Library", as object code and/or source code, so that the
    user can modify the Library and then relink to produce a modified
    executable containing the modified Library.  (It is understood
    that the user who changes the contents of definitions files in the
    Library will not necessarily be able to recompile the application
    to use the modified definitions.)

    b) Use a suitable shared library mechanism for linking with the
    Library.  A suitable mechanism is one that (1) uses at run time a
    copy of the library already present on the user's computer system,
    rather than copying library functions into the executable, and (2)
    will operate properly with a modified version of the library, if
    the user installs one, as long as the modified version is
    interface-compatible with the version that the work was made with.

    c) Accompany the work with a written offer, valid for at
    least three years, to give the same user the materials
    specified in Subsection 6a, above, for a charge no more
    than the cost of performing this distribution.

    d) If distribution of the work is made by offering access to copy
    from a designated place, offer equivalent access to copy the above
    specified materials from the same place.

    e) Verify that the user has already received a copy of these
    materials or that you have already sent this user a copy.

  For an executable, the required form of the "work that uses the
Library" must include any data and utility programs needed for
reproducing the executable from it.  However, as a special exception,
the materials to be distributed need not include anything that is
normally distributed (in either source or binary form) with the major
components (compiler, kernel, and so on) of the operating system on
which the executable runs, unless that component itself accompanies
the executable.

  It may happen that this requirement contradicts the license
restrictions of other proprietary libraries that do not normally
accompany the operating system.  Such a contradiction means you cannot
use both them and the Library together in an executable that you
distribute.

  7. You may place library facilities that are a work based on the
Library side-by-side in a single library together with other library
facilities not covered by this License, and distribute such a combined
library, provided that the separate distribution of the work based on
the Library and of the other library facilities is otherwise
permitted, and provided that you do these two things:

    a) Accompany the combined library with a copy of the same work
    based on the Library, uncombined with any other library
    facilities.  This must be distributed under the terms of the
    Sections above.

    b) Give prominent notice with the combined library of the fact
    that part of it is a work based on the Library, and explaining
    where to find the accompanying uncombined form of the same work.

  8. You may not copy, modify, sublicense, link with, or distribute
the Library except as expressly provided under this License.  Any
attempt otherwise to copy, modify, sublicense, link with, or
distribute the Library is void, and will automatically terminate your
rights under this License.  However, parties who have received copies,
or rights, from you under this License will not have their licenses
terminated so long as such parties remain in full compliance.

  9. You are not required to accept this License, since you have not
signed it.  However, nothing else grants you permission to modify or
distribute the Library or its derivative works.  These actions are
prohibited by law if you do not accept this License.  Therefore, by
modifying or distributing the Library (or any work based on the
Library), you indicate your acceptance of this License to do so, and
all its terms and conditions for copying, distributing or modifying
the Library or works based on it.

  10. Each time you redistribute the Library (or any work based on the
Library), the recipient automatically receives a license from the
original licensor to copy, distribute, link with or modify the Library
subject to these terms and conditions.  You may not impose any further
restrictions on the recipients' exercise of the rights granted herein.
You are not responsible for enforcing compliance by third parties with
this License.

  11. If, as a consequence of a court judgment or allegation of patent
infringement or for any other reason (not limited to patent issues),
conditions are imposed on you (whether by court order, agreement or
otherwise) that contradict the conditions of this License, they do not
excuse you from the conditions of this License.  If you cannot
distribute so as to satisfy simultaneously your obligations under this
License and any other pertinent obligations, then as a consequence you
may not distribute the Library at all.  For example, if a patent
license would not permit royalty-free redistribution of the Library by
all those who receive copies directly or indirectly through you, then
the only way you could satisfy both it and this License would be to
refrain entirely from distribution of the Library.

If any portion of this section is held invalid or unenforceable under any
particular circumstance, the balance of the section is intended to apply,
and the section as a whole is intended to apply in other circumstances.

It is not the purpose of this section to induce you to infringe any
patents or other property right claims or to contest validity of any
such claims; this section has the sole purpose of protecting the
integrity of the free software distribution system which is
implemented by public license practices.  Many people have made
generous contributions to the wide range of software distributed
through that system in reliance on consistent application of that
system; it is up to the author/donor to decide if he or she is willing
to distribute software through any other system and a licensee cannot
impose that choice.

This section is intended to make thoroughly clear what is believed to
be a consequence of the rest of this License.

  12. If the distribution and/or use of the Library is restricted in
certain countries either by patents or by copyrighted interfaces, the
original copyright holder who places the Library under this License may add
an explicit geographical distribution limitation excluding those countries,
so that distribution is permitted only in or among countries not thus
excluded.  In such case, this License incorporates the limitation as if
written in the body of this License.

  13. The Free Software Foundation may publish revised and/or new
versions of the Lesser General Public License from time to time.
Such new versions will be similar in spirit to the present version,
but may differ in detail to address new problems or concerns.

Each version is given a distinguishing version number.  If the Library
specifies a version number of this License which applies to it and
"any later version", you have the option of following the terms and
conditions either of that version or of any later version published by
the Free Software Foundation.  If the Library does not specify a
license version number, you may choose any version ever published by
the Free Software Foundation.

  14. If you wish to incorporate parts of the Library into other free
programs whose distribution conditions are incompatible with these,
write to the author to ask for permission.  For software which is
copyrighted by the Free Software Foundation, write to the Free
Software Foundation; we sometimes make exceptions for this.  Our
decision will be guided by the two goals of preserving the free status
of all derivatives of our free software and of promoting the sharing
and reuse of software generally.

                            NO WARRANTY

  15. BECAUSE THE LIBRARY IS LICENSED FREE OF CHARGE, THERE IS NO
WARRANTY FOR THE LIBRARY, TO THE EXTENT PERMITTED BY APPLICABLE LAW.
EXCEPT WHEN OTHERWISE STATED IN WRITING THE COPYRIGHT HOLDERS AND/OR
OTHER PARTIES PROVIDE THE LIBRARY "AS IS" WITHOUT WARRANTY OF ANY
KIND, EITHER EXPRESSED OR IMPLIED, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE.  THE ENTIRE RISK AS TO THE QUALITY AND PERFORMANCE OF THE
LIBRARY IS WITH YOU.  SHOULD THE LIBRARY PROVE DEFECTIVE, YOU ASSUME
THE COST OF ALL NECESSARY SERVICING, REPAIR OR CORRECTION.

  16. IN NO EVENT UNLESS REQUIRED BY APPLICABLE LAW OR AGREED TO IN
WRITING WILL ANY COPYRIGHT HOLDER, OR ANY OTHER PARTY WHO MAY MODIFY
AND/OR REDISTRIBUTE THE LIBRARY AS PERMITTED ABOVE, BE LIABLE TO YOU
FOR DAMAGES, INCLUDING ANY GENERAL, SPECIAL, INCIDENTAL OR
CONSEQUENTIAL DAMAGES ARISING OUT OF THE USE OR INABILITY TO USE THE
LIBRARY (INCLUDING BUT NOT LIMITED TO LOSS OF DATA OR DATA BEING
RENDERED INACCURATE OR LOSSES SUSTAINED BY YOU OR THIRD PARTIES OR A
FAILURE OF THE LIBRARY TO OPERATE WITH ANY OTHER SOFTWARE), EVEN IF
SUCH HOLDER OR OTHER PARTY HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH
DAMAGES.

                     END OF TERMS AND CONDITIONS

           How to Apply These Terms to Your New Libraries

  If you develop a new library, and you want it to be of the greatest
possible use to the public, we recommend making it free software that
everyone can redistribute and change.  You can do so by permitting
redistribution under these terms (or, alternatively, under the terms of the
ordinary General Public License).

  To apply these terms, attach the following notices to the library.  It is
safest to attach them to the start of each source file to most effectively
convey the exclusion of warranty; and each file should have at least the
"copyright" line and a pointer to where the full notice is found.

    <one line to give the library's name and a brief idea of what it does.>
    Copyright (C) <year>  <name of author>

    This library is free software; you can redistribute it and/or
    modify it under the terms of the GNU Lesser General Public
    License as published by the Free Software Foundation; either
    version 2.1 of the License, or (at your option) any later version.

    This library is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
    Lesser General Public License for more details.

    You should have received a copy of the GNU Lesser General Public
    License along with this library; if not, write to the Free Software
    Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA  02110-1301  USA

Also add information on how to contact you by electronic and paper mail.

You should also get your employer (if you work as a programmer) or your
school, if any, to sign a "copyright disclaimer" for the library, if
necessary.  Here is a sample; alter the names:

  Yoyodyne, Inc., hereby disclaims all copyright interest in the
  library `Frob' (a library for tweaking knobs) written by James Random Hacker.

  <signature of Ty Coon>, 1 April 1990
  Ty Coon, President of Vice

That's all there is to it!
```

## MIT License Text

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
