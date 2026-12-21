# Third-Party Licenses

This file lists the licenses and copyrights of assets and dependencies
included in Attic.

Attic itself is licensed under the GNU General Public License, version 3 or any later version
(`LICENSE`), with an additional permission for Microsoft DirectML, the DirectX Shader Compiler and
the Visual C++ Redistributable, worded in `TERMS_OF_USE.txt`. The components and assets below keep
their own licences.

The full texts of the licences under which components are shipped are at the end of this file:
the GNU Lesser General Public License 2.1, the MIT License, the GNU General Public License 3, the
GNU Lesser General Public License 3 (which is read together with the former), the Apache License
2.0, the Mozilla Public License 2.0, the BSD 3-Clause and 2-Clause licences and the zlib License.
Creative Commons licences are given by their address, as they allow. So are the Mozilla Public
License 1.1 (https://www.mozilla.org/MPL/1.1/) and the Microsoft Public License
(https://spdx.org/licenses/MS-PL.html), under which three libraries of `OpenUtau.Cli` are published.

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
| `stable-audio-3-small-music/` | Stability AI Community License; **Gemma Terms of Use** for its text encoder | Stability AI — Stable Audio 3 small-music (ONNX export by lsb). The archive carries the Gemma Terms of Use (`LICENSE_GEMMA.md`) and their `NOTICE` (see the note on Gemma below) |
| `stable-audio-3-small-music/onnx/encoder_q4.onnx` | Stability AI Community License | Stability AI — Stable Audio 3 small-music audio encoder (ONNX export by bgkb) |
| `sdcpp/moss-image-sft-q4_k.gguf` | Apache-2.0 | OpenMOSS — MOSS-Image SFT (`OpenMOSS-Team/MOSS-Image-SFT`), converted to GGUF Q4_K by leejet (`leejet/MOSS-Image-SFT-GGUF`, commit `238daf4`). Downloaded from Hugging Face at that pinned commit, its size exceeding a release asset. The layout compiler `compile_prompt.py` of `OpenMOSS/MOSS-Image` (Apache-2.0, commit `2b46b1e`) is ported to TypeScript in `src/plugins/moss-mise-en-page.ts` |
| `sdcpp/qwen3.5-9b-q4_k_m.gguf` | Apache-2.0 | Qwen — Qwen3.5-9B, converted to GGUF Q4_K_M by Unsloth (`unsloth/Qwen3.5-9B-GGUF`, commit `3885219`), the text encoder of MOSS-Image. Downloaded from Hugging Face at that pinned commit, its size exceeding a release asset |
| `sdcpp/flux-2-klein-4b-q4_0.gguf` | Apache-2.0 | Black Forest Labs — FLUX.2 [klein] 4B (`black-forest-labs/FLUX.2-klein-4B`), converted to GGUF Q4_0 by leejet (`leejet/FLUX.2-klein-4B-GGUF`, commit `3b1f5a9`). Downloaded from Hugging Face at that pinned commit, its size exceeding a release asset |
| `sdcpp/qwen3-4b-q4_k_m.gguf` | Apache-2.0 | Qwen — Qwen3-4B, converted to GGUF Q4_K_M by Unsloth (`unsloth/Qwen3-4B-GGUF`, commit `22c9fc8`), the text encoder of FLUX.2 [klein] 4B. Downloaded from Hugging Face at that pinned commit, its size exceeding a release asset |
| `sdcpp/flux2-vae.safetensors` | Apache-2.0 | Black Forest Labs — the FLUX.2 VAE, as published by `Comfy-Org/MOSS-Image` for MOSS-Image and shared with FLUX.2 [klein] 4B |
| `sdcpp/moss-image-tokenizer.json` | Apache-2.0 | OpenMOSS — the tokenizer of MOSS-Image SFT, on the Qwen3.5 vocabulary |
| `audiocpp/chatterbox-q8_0.gguf` | MIT | Copyright (c) Resemble AI — Chatterbox (`ResembleAI/chatterbox`). GGUF conversion by the audio.cpp project, published in `audio-cpp/audio.cpp-gguf`, whose model card gives its licence as « other »; the audio.cpp engine itself is Apache-2.0 (see External Binaries) |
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
| `skytnt-midi/model_base.onnx`, `skytnt-midi/model_token.onnx`, `skytnt-midi/config.json` | Apache-2.0 | SkyTNT — midi-model tv2o-medium (`SkyTNT/midi-model`, `skytnt/midi-model-tv2o-medium`), exact ONNX graphs and configuration published by the author. The tokenizer is ported to TypeScript in `src/audio/skytnt/` from the Apache-2.0 `midi_tokenizer.py` |
| `midigenai-v5/` | MIT | Copyright (c) 2024 Nicholas Bien — midigenai v5 (`nicholasbien/midigenai`), 113M-parameter transformer; ONNX CPU int8 decoder exported by the author with onnxruntime 1.31, tokenizer and manifest from `v5/onnx/`. Web modules reused under the same licence in `src/audio/midigenai/` |
| `stable-audio-3-small-sfx/` | Stability AI Community License; **Gemma Terms of Use** for its text encoder | Stability AI — Stable Audio 3 small-sfx (ONNX export by lsb and bgkb). The archive carries the agreement (`LICENSE.md`), the Gemma Terms of Use (`LICENSE_GEMMA.md`) and their `NOTICE` (see the notes on Stable Audio 3 and Gemma below) |
| `kokoro-82m/` | Apache-2.0 | hexgrad — Kokoro-82M (`hexgrad/Kokoro-82M`), ONNX export by onnx-community (`onnx-community/Kokoro-82M-v1.0-ONNX`): the 8-bit weights, the configuration, the tokenizer and the voices |
| `openutau/Chiaki/` | **CHiAKi voicebank terms** (see the licence exception below); vocoder `dsvocoder/chiaki_vocoder_2026.12.1.onnx` under Apache-2.0 | Suzukaze Chiaki (Chiaki.C) — CHiAKi v1.8.1 DiffSinger voicebank, 81 files, 514 923 554 bytes uncompressed (`Chiaki.zip`, 451 351 649 bytes, sha256 `3fed3be7766f8f5c87be031fa808f74b7fdfa87a5db5fc3577839dcb84668ef8`), Hugging Face repository `chiakic/chiaki-diffsinger` at revision `43420b4815c1853691eab7e53837a66c093479f5`. Vocoder `chiaki_vocoder 2026.12.1` by Chiaki.C, Apache-2.0; training data VocalSet (CC BY 4.0) and NIT SONG070 F001 (CC BY 3.0). The DiffSinger engine is Team OpenVPI, Apache-2.0; OpenUtau.Cli is the MIT OpenUtau-Chiaki fork, see External Binaries |
| `sdxs-512-texte-image/` | CreativeML Open RAIL++-M (`openrail++`), **with use-based restrictions** | IDKiro — SDXS-512-0.9 (`IDKiro/sdxs-512-0.9`; Song et al., « SDXS: Real-Time One-Step Latent Diffusion Models with Image Conditions »), exported to ONNX and quantised to 8 bits for Attic; TAESD decoder by madebyollin (`madebyollin/taesd`, MIT). The archive's `README.md` gives the licence, its address and its use-based restrictions, which bind anyone who uses or redistributes the model, and records that SDXS was distilled from SD-Turbo |
| `vosk-model-small-fr-0.22.tar.gz` | Apache-2.0 | Alpha Cephei — Vosk small French model, version 0.22 |
| `vosk-model-small-en-us-0.15.tar.gz` | Apache-2.0 | Alpha Cephei — Vosk small US English model, version 0.15 |
| `sherpa-asr-whisper-tiny/` | Apache-2.0 | OpenAI — Whisper tiny (`openai/whisper-tiny`, Apache-2.0 on its model card); export for sherpa-onnx by csukuangfj, which declares no licence of its own |
| `whisper-base-en/` | Apache-2.0 | OpenAI — Whisper base.en (`openai/whisper-base.en`), ONNX export by Xenova (`Xenova/whisper-base.en`) |
| `acestep/Qwen3-Embedding-0.6B-Q8_0.gguf` | Apache-2.0 | Alibaba Qwen — Qwen3-Embedding-0.6B (`Qwen/Qwen3-Embedding-0.6B`), the text encoder of ACE-Step, converted to GGUF by Serveurperso |
| `acestep/acestep-5Hz-lm-0.6B-Q8_0.gguf` | MIT | ACE-Step — the 5 Hz language model that plans a song in ACE-Step 1.5, converted to GGUF by Serveurperso (`Serveurperso/ACE-Step-1.5-GGUF`) |
| `acestep/acestep-v15-turbo-Q6_K.gguf`, `acestep/acestep-v15-base-Q6_K.gguf`, `acestep/acestep-v15-sft-Q6_K.gguf` | MIT | ACE-Step — the three denoisers of ACE-Step 1.5 (turbo, base and supervised fine-tune), converted to GGUF by Serveurperso |
| `acestep/vae-BF16.gguf` | MIT | ACE-Step — the audio VAE of ACE-Step 1.5, converted to GGUF by Serveurperso |
| `audiocpp/muscriptor-small-f32.gguf` | **Non-commercial use only** (CC-BY-NC-4.0, https://creativecommons.org/licenses/by-nc/4.0/) | MuScriptor — muscriptor-small, converted to GGUF by the audio.cpp project, whose repository declares CC-BY-NC-4.0 for the original model. Redistributed on the same footing as the Demucs weights (see the note below): non-commercial use only |
| `audiocpp/muscriptor-medium-f32.gguf` | **Non-commercial use only** (CC-BY-NC-4.0, https://creativecommons.org/licenses/by-nc/4.0/) | Mirelo and Kyutai — MuScriptor medium (307M parameters), converted to GGUF F32 by the audio.cpp project, which declares CC-BY-NC-4.0 for the original model. Same conditions of use as the small variant; redistributed on the same footing as the Demucs weights (see the note below): non-commercial use only |
| `audiocpp/qwen3-asr-0.6b-q8_0.gguf` | Apache-2.0 | Qwen — Qwen3-ASR-0.6B (`Qwen/Qwen3-ASR-0.6B`), converted to GGUF by the audio.cpp project |
| `audiocpp/parakeet-tdt-0.6b-v3-q8_0.gguf` | CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/) | NVIDIA — Parakeet-TDT 0.6B v3 (`nvidia/parakeet-tdt-0.6b-v3`). Changed: converted to GGUF and quantised to 8 bits by the audio.cpp project |
| `audiocpp/apollo-orig.gguf` | CC-BY-SA-4.0 (https://creativecommons.org/licenses/by-sa/4.0/) | Apollo — JusperLee (`JusperLee/Apollo`). Changed: converted to GGUF by the audio.cpp project; the converted file is redistributed under the same licence |
| `audiocpp/moss-transcribe-diarize-q4_k.gguf` | Apache-2.0 | OpenMOSS — MOSS-Transcribe-Diarize (`OpenMOSS-Team/MOSS-Transcribe-Diarize`), converted to GGUF by the audio.cpp project |
| `audiocpp/qwen3-forced-aligner-0.6b-q8_0.gguf` | Apache-2.0 | Qwen — Qwen3-ForcedAligner-0.6B (`Qwen/Qwen3-ForcedAligner-0.6B`), converted to GGUF by the audio.cpp project |

#### Note — Demucs weights (`htdemucs_6s.onnx`, `htdemucs_fp16weights.onnx`)

The Demucs **source code** is MIT-licensed. Its **pretrained weights are not**: the author of
Demucs states that "the model weights are not covered by the MIT license, and are provided only
for scientific purposes" ([facebookresearch/demucs#327](https://github.com/facebookresearch/demucs/issues/327)).
The restriction comes from the training data: MUSDB18-HQ is distributed for educational purposes
only and is not to be used commercially without the copyright holders' permission, and parts of it
are CC BY-NC-SA.

These weights are used in Attic for **non-commercial purposes only**. Attic's own licence, the GNU
GPL, allows anyone to use Attic commercially, but it does not extend to these weights and does not
lift their restriction: a commercial use of Attic has to do without them. Third-party ONNX exports
that re-label these weights "MIT" do not grant rights the author did not give, and this file does
not repeat that claim.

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
organisations under one million dollars of annual revenue. That condition binds whoever uses the
model: Attic's own licence, the GNU GPL, does not extend to it and does not lift it.

Agreement: https://stability.ai/community-license-agreement — a copy is shipped with the model
archive as `LICENSE-STABILITY.md`.

ONNX export by lsb (`lsb/stable-audio-3-small-music-onnx`) and bgkb.

#### Note — Gemma (`stable-audio-3-small-music/`, `stable-audio-3-small-sfx/`)

Both Stable Audio 3 models include a Gemma model, T5Gemma, as their text encoder. Each archive
carries the Gemma Terms of Use (`LICENSE_GEMMA.md`) and the notice they require of every
distribution, reproduced here as well:

> Gemma is provided under and subject to the Gemma Terms of Use found at ai.google.dev/gemma/terms

Those terms restrict the uses of Gemma and of its derivatives, by reference to Google's Gemma
Prohibited Use Policy, and the restrictions bind anyone who uses or redistributes the model.

#### Note — Basic Pitch (`basic-pitch.onnx`)

> **Depuis le 2026-11-14, ce fichier n'est plus référencé par le manifeste** : le seul nœud qui
> l'employait, le « Transcripteur MIDI », a été retiré, la « Transcription MIDI » faisant le même
> travail. L'asset reste publié sur la release `assets` et n'est plus téléchargé par l'application.

#### Note — CHiAKi voicebank (`openutau/Chiaki/`), licence exception

CHiAKi v1.8.1 is the voice of Attic's « Chanter une mélodie » component. Its archive is **not
mirrored on Attic's `assets` release**: it is downloaded from Hugging Face at a pinned revision
(`43420b4815c1853691eab7e53837a66c093479f5` of `chiakic/chiaki-diffsinger`) and checked against
its SHA-256 (`3fed3be7766f8f5c87be031fa808f74b7fdfa87a5db5fc3577839dcb84668ef8`).

**Decision of the owner of Attic, 2026-12-17:** an exception to the rule that models are mirrored
on the `assets` release, based on the voicebank's own terms of use (`https://chiaki.ch/en/character/chiaki#chiaki-terms`).
The terms allow works made with the voice to be used and sold commercially with credit, and allow
the voicebank to be embedded in an application and distributed with it; they forbid distributing
the voicebank on its own — to share it, one links to the official download page. The archive is
451 351 649 bytes, below the two-gigabyte release-asset ceiling, so its size is not the reason
for the exception; the licence is. The exception is recorded here, in `scripts/modeles.cjs`
(`rediffusable: false`, with its reason and note) and in `scripts/modeles.test.ts`.

Required credit for a published render: **« Vocal: CHiAKi (DiffSinger) »**; the component's notice
names the voice and its version, and carries this credit. The bundled vocoder, `chiaki_vocoder_2026.12.1`, is
licensed separately under Apache-2.0 (`dsvocoder/LICENSE`, `dsvocoder/NOTICE.txt`); the
DiffSinger engine is Apache-2.0 (Team OpenVPI). The French language is classified « Practicing »
by the author; English is native.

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
| `oonx/corpus-chorals-bach-dcml-3.json` | CC0-1.0, with 489 pitches corrected after a CC BY-NC-SA 4.0 encoding (see note below) | Digital and Cognitive Musicology Lab, `DCMLab/bach_chorales` v2.0, from Ulrich Kaiser's Capella files (« Der vierstimmige Satz », Bärenreiter, 2002); corrections after Craig Sapp, `craigsapp/bach-370-chorales`; mirrored on the `assets` release |

**About the Bach chorales corpus.** The 361 notes tables of `DCMLab/bach_chorales` v2.0 are released
under CC0 1.0. On 2026-11-22 they were compared note by note with Craig Sapp's Humdrum encoding of
the 370 chorales (CC BY-NC-SA 4.0), which is not redistributed here. Where both encodings hold a note
in the same voice at the same onset and their pitches differ, outside six chorales the comparison
does not pair with confidence, the pitch was taken from Sapp: 489 pitches, each listed in the file
itself with its value before and after. No note of Sapp's encoding is added. The six chorales are
delivered unchanged and named in the file. On 2026-11-22 the owner of Attic decided to correct these
pitches and to mirror the result on the `assets` release; whether 489 corrected pitch values carry
the ShareAlike condition of their source is recorded here as an open question, not a cleared one.

The file shipped is the third version of this corpus. Each chorale is read there in the key given by
its DCML key signature and its final; its notes and its 489 corrections are those of the second
version.

### SFZ drum kit (no third party)

`sfz/kit-attic/` holds eight percussion samples and their `.sfz` file. They are **generated by Attic
itself** — the same synthesis as the Advanced Drum Sequencer, rendered to WAV by
`npm run kit:generer` — so no third-party sample, recording or library is redistributed. Listed here
because it is a bundled resource an auditor will find in the installer, not because a licence is owed.

### Music collection (`music collection/`)

The demo collection that Attic's music player, sound map, music explorer and training exercises
open by default. The list of its files, with their sizes and SHA-256, is
`scripts/music-collection.manifest.json`.

| File | License | Copyright |
|---|---|---|
| `A Birthday.mp3`, `A bunch of blue crushed glass.mp3`, `A cosmic spiral in my desk drawer.mp3`, `A gust of wind sent Emmanuelle’s hat flying.mp3`, `A.mp3`, `Air (instrumental).mp3`, `Bonjour mon coeur.mp3`, `Follow me  (instrumental).mp3`, `Icy Monday.mp3`, `Night train 4.mp3`, `The night air 2.mp3`, `Winter-Time.mp3` | CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) | Fabien Couprie — made with Suno under a Pro or Premier subscription, whose terms assign Suno's rights in the output to the subscriber. Each file keeps the metadata Suno wrote, among them the song's address on suno.com and « made with suno » |
| `space_annoucement.wav` | CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) | Fabien Couprie |
| `waterdrop.mp3` | CC0-1.0, as its own tag states | A third-party sound effect whose author is not recorded. It is not covered by the CC BY-SA licence of the rest of the collection |

Four songs set texts that are in the public domain: Christina Rossetti, « A Birthday »
(`A Birthday.mp3`); Pierre de Ronsard, on a theme by Ludwig van Beethoven (`Bonjour mon coeur.mp3`);
Robert Louis Stevenson, « Winter-Time » (`Winter-Time.mp3`); lines by Emily Dickinson and
A. E. Housman (`A bunch of blue crushed glass.mp3`). The licence covers the recordings and what
Fabien Couprie wrote; it claims no right over those texts. The files are shipped unmodified.

### External Binaries

| Binary | License | Copyright |
|---|---|---|
| `songsee` (CLI) | MIT | Copyright (c) Peter Steinberger / openclaw — Spectrogram/visualization CLI (https://github.com/openclaw/songsee), pinned at v0.1.3 |
| `OpenUtau.Cli` (`bin/openutau/`, without any voicebank) | MIT | Copyright (c) 2014 StAkira and OpenUtau contributors — OpenUtau (https://github.com/openutau/OpenUtau), from the OpenUtau-Chiaki fork (https://github.com/chiakich/OpenUtau-chiaki) at v1.2.1; the DiffSinger engine is Team OpenVPI, Apache-2.0. Built with the .NET 10 SDK and Microsoft ONNX Runtime, MIT |
| .NET libraries shipped with `OpenUtau.Cli` | LGPL-3.0, MPL-2.0, MPL-1.1, BSD-3-Clause, BSD-2-Clause, MS-PL, zlib, Apache-2.0, MIT | LGPL-3.0: NetMQ 4.0.1.13. MPL-2.0: NaCl.Net 0.1.13, AsyncIO 0.1.69. MPL-1.1: UTF.Unknown 2.5.1. BSD-3-Clause: Concentus 2.2.1 (Copyright (c) Skype Limited, Xiph.Org Foundation, CSIRO, Microsoft Corp. and others), Acornima 1.7.0 (Adam Simon). BSD-2-Clause: Jint 4.17.0 (Sebastien Ros). MS-PL: Concentus.Oggfile 1.0.6 (Copyright © Logan Stromberg, Andrew Ward), BunLabs.NAudio.Flac 2.0.1. zlib: SDL3, and SDL3-CS 3.4.14 (Copyright (C) 2024-2026 Eduard Gushchin). Apache-2.0: NumSharp 0.30.0, NeoLua 1.3.19, Serilog 4.1.0, csharp-kana 1.0.2, csharp-pinyin 1.0.0, Microsoft.Extensions.ObjectPool 5.0.10. The others are under the MIT License |
| `acestep.cpp` (`ace-lm`, `ace-synth`, `ggml*`) | MIT | Copyright (c) ServeurpersoCom — local song generation on ggml (https://github.com/ServeurpersoCom/acestep.cpp), pinned at commit `de858d8e` |
| `stable-diffusion.cpp` (`sd-cli`, `stable-diffusion.dll`, `ggml*`) | MIT | Copyright (c) 2023 leejet — image diffusion on ggml (https://github.com/leejet/stable-diffusion.cpp), pinned at commit `be48649`; ggml Copyright (c) 2023-2026 The ggml authors. Both licence texts ship next to the binaries |
| `libwebp.dll`, `libwebpmux.dll`, `libsharpyuv.dll`, `webm.dll`, and on Linux `libwebp.so.7`, `libwebpmux.so.3`, `libsharpyuv.so.0`, `libwebm.so` (with stable-diffusion.cpp) | BSD-3-Clause | Copyright (c) Google Inc. — libwebp and libwebm: on Windows as built into the upstream stable-diffusion.cpp package, on Linux built with it from its sources |
| `libgomp.so.1` (Linux only, with acestep.cpp, audio.cpp and stable-diffusion.cpp) | GPL-3.0-or-later with the GCC Runtime Library Exception (https://www.gnu.org/licenses/gcc-exception-3.1.html) | Free Software Foundation, Inc. — the GNU OpenMP runtime, taken unmodified from Ubuntu 22.04 |
| `msvcp140*.dll`, `vcruntime140*.dll`, `vcomp140.dll` (with stable-diffusion.cpp) | Microsoft Visual C++ Redistributable | Copyright (c) Microsoft Corporation — the runtime that the stable-diffusion.cpp binaries call, version 14.44, taken from the audio.cpp package that already ships it |
| `audio.cpp` (`audiocpp_cli.exe`, with the Visual C++ runtime it ships) | Apache-2.0 | Copyright 2026 ShugoAI LLC — audio.cpp, speech and audio models on ggml (https://github.com/0xShug0/audio.cpp), pinned at `v0.9.2-drama3-base-small` |
| `onnxruntime.dll`, `onnxruntime_binding.node` (with `onnxruntime-node`, Windows) | MIT | Copyright (c) Microsoft Corporation — ONNX Runtime 1.29.0 (https://github.com/microsoft/onnxruntime) |
| `DirectML.dll` (with `onnxruntime-node`, Windows) | Microsoft DirectML redistributable terms | © Microsoft Corporation — DirectML 1.15.4, as shipped in `onnxruntime-node`; its terms are those of the `Microsoft.AI.DirectML` package, version 1.15.4 (https://www.nuget.org/packages/Microsoft.AI.DirectML/1.15.4) |
| `dxcompiler.dll`, `dxil.dll` (with `onnxruntime-node`, Windows) | DirectX Shader Compiler terms | © Microsoft Corporation — DirectX Shader Compiler 1.8.2502, as shipped in `onnxruntime-node` (https://github.com/microsoft/DirectXShaderCompiler) |

### eSpeak NG (GPL-3.0-or-later), and where its source is

eSpeak NG (https://github.com/espeak-ng/espeak-ng), the speech synthesiser of Jonathan Duddington
and the eSpeak NG contributors, is licensed under the GNU General Public License, version 3 or any
later version. Its phoneme generation, compiled to WebAssembly, turns text into phonemes before a
voice is synthesised. It reaches Attic in four components:

| Component | Where it is in Attic | Licence | Source of the eSpeak NG it contains |
|---|---|---|---|
| `ephone` 1.0.2 | bundled into the worker of the French Kokoro voice | GPL-3.0-or-later | https://github.com/sjmik/ephone-js/tree/v1.0.2 — the eSpeak NG tree and the build that makes the package |
| `phonemizer` 1.2.1 | bundled with `kokoro-js`, for the English Kokoro voices | Apache-2.0 as declared by its publisher; GPL-3.0-or-later for the eSpeak NG module it embeds (`espeakng.worker.js`) | https://github.com/xenova/phonemizer.js ; the eSpeak NG revision compiled into it is not recorded by its publisher |
| `piper_phonemize.wasm`, `piper_phonemize.data` | from `piper-tts-web` 1.1.2, under `dist/piper-tts/piper/` | MIT for piper-tts-web and piper-phonemize; GPL-3.0-or-later for eSpeak NG and its data | built by `build/build.sh` of https://github.com/Poket-Jony/piper-tts-web/tree/v1.1.2, with Emscripten 3.1.74, from https://github.com/rhasspy/espeak-ng and https://github.com/wide-video/piper-phonemize taken at their default branch; the revisions used are not recorded by the publisher |
| `sherpa-onnx-wasm-combined.wasm` | under `dist/sherpa-onnx-wasm/`, mirrored on the `assets` release | Apache-2.0 for sherpa-onnx (k2-fsa), MIT for its packaging (`@siteed/sherpa-onnx.rn` 1.3.1, https://github.com/deeeed/audiolab); GPL-3.0-or-later for the eSpeak NG code it contains | https://github.com/k2-fsa/sherpa-onnx ; the revision used by the package is not recorded in the files Attic redistributes |

**Corresponding source.** Attic conveys these components in object form, and the table gives where
their source is published. Where it says that a revision is not recorded, the exact source of that
component cannot yet be designated: this is recorded here so that it is not mistaken for a cleared
one. The components under the GNU Lesser General Public License and the Mozilla Public License are
used unmodified, and their source is published by their authors: Verovio 6.3.0
(https://github.com/rism-digital/verovio), `@csound/browser` 6.17.3 (https://github.com/csound/csound),
`lamejs` 1.2.1 (https://github.com/zhuker/lamejs), `soundtouchjs` 0.3.0
(https://github.com/cutterbl/SoundTouchJS), the Melange runtime 6.0.1
(https://github.com/melange-re/melange), `mediabunny` 1.59.0
(https://github.com/Vanilagy/mediabunny), and, shipped with `OpenUtau.Cli`, NetMQ 4.0.1.13
(https://github.com/zeromq/netmq), NaCl.Net 0.1.13 (https://github.com/somdoron/nacl.net), AsyncIO
0.1.69 (https://github.com/somdoron/AsyncIO) and UTF.Unknown 2.5.1
(https://github.com/CharsetDetector/UTF-unknown). Requests about the source of any of these
components can be made at https://github.com/FabienCouprie/attic/issues.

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
| `lamejs` | LGPL-3.0, as declared by the package | lamejs contributors — a JavaScript port of the LAME MP3 encoder (https://lame.sourceforge.net), used unmodified |
| `midi-file` | MIT | midi-file contributors |
| `vite` | MIT | Vite |
| `vitest` | MIT | Vitest |
| `typescript` | Apache 2.0 | Microsoft |
| `tonal` | MIT | danigb |
| `@magenta/music` | Apache 2.0 | Google — Magenta.js (https://github.com/magenta/magenta-js), the models behind the Magenta nodes and « Harmonize (Coconet) ». The Gibbs sampling loop of Coconet (`esm/coconet/model.js` of version 1.23.1, Copyright 2019 Google LLC) is copied, modified, in `src/plugins/coconet-helpers.ts` |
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
| `ephone` | GPL-3.0-or-later | sjmik / eSpeak-NG contributors — eSpeak NG compiled to WebAssembly; see « eSpeak NG » above for its source |
| `kokoro-js` | Apache-2.0 | hexgrad — the browser runtime of the Kokoro voices (https://github.com/hexgrad/kokoro) |
| `phonemizer` | Apache-2.0, with eSpeak NG under GPL-3.0-or-later inside | Xenova — text to phonemes with eSpeak NG (https://github.com/xenova/phonemizer.js); see « eSpeak NG » above |
| `piper-tts-web` | MIT, with eSpeak NG under GPL-3.0-or-later inside | Copyright (c) 2024 Jonas Plamann — Piper voices in the browser (https://github.com/Poket-Jony/piper-tts-web), after piper-wasm (Jozef Chutka, David Christ) and vits-web (Konstantin Paulus); see « eSpeak NG » above |
| `vosk-browser` | Apache-2.0 | Ciaran O'Reilly — Vosk speech recognition compiled to WebAssembly (https://github.com/ccoreilly/vosk-browser), on Vosk (Alpha Cephei) and Kaldi |
| `mediabunny` | MPL-2.0 | Vanilagy — media reading and writing (https://github.com/Vanilagy/mediabunny), used unmodified |
| `tesseract.js`, `tesseract.js-core` | Apache-2.0 | tesseract.js contributors — Tesseract OCR in JavaScript (https://github.com/naptha/tesseract.js) and its WebAssembly core (https://github.com/naptha/tesseract.js-core), shipped with the application. Only the language data is fetched, on first use, from jsDelivr (`@tesseract.js-data`), and is not redistributed |
| `@firecrawl/pdf-inspector-wasm` | MIT | Copyright (c) 2026 Firecrawl — PDF reading in WebAssembly (https://github.com/firecrawl/pdf-inspector) |
| `melange`, `melange.js` | LGPL-2.1-or-later | Antonio Nuno Monteiro and the Melange contributors — the OCaml runtime that `libpd-wasm` calls (https://github.com/melange-re/melange) |

## NOTICE — math.js

`mathjs` is licensed under the Apache License 2.0 and carries a `NOTICE` file, whose text section 4
(d) of that licence asks to pass on. It reads:

```
math.js
https://github.com/josdejong/mathjs

Copyright (C) 2013-2026 Jos de Jong <wjosdejong@gmail.com>

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

   https://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

## GNU Lesser General Public License v2.1

The following text is the license of the `soundtouchjs` library. It is reproduced here because the library is licensed under the LGPL-2.1 and a copy of the license must accompany the software. It is also the licence of `@csound/browser` 6.17.3, and of the Melange runtime, which is licensed under the LGPL-2.1 or any later version.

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

## GNU General Public License v3

The following text is the license of Attic itself, and of eSpeak NG, which `ephone`, `phonemizer`, `piper-tts-web` and the sherpa-onnx WebAssembly module embed (see « eSpeak NG » above).

```
                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <http://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.

                            Preamble

  The GNU General Public License is a free, copyleft license for
software and other kinds of works.

  The licenses for most software and other practical works are designed
to take away your freedom to share and change the works.  By contrast,
the GNU General Public License is intended to guarantee your freedom to
share and change all versions of a program--to make sure it remains free
software for all its users.  We, the Free Software Foundation, use the
GNU General Public License for most of our software; it applies also to
any other work released this way by its authors.  You can apply it to
your programs, too.

  When we speak of free software, we are referring to freedom, not
price.  Our General Public Licenses are designed to make sure that you
have the freedom to distribute copies of free software (and charge for
them if you wish), that you receive source code or can get it if you
want it, that you can change the software or use pieces of it in new
free programs, and that you know you can do these things.

  To protect your rights, we need to prevent others from denying you
these rights or asking you to surrender the rights.  Therefore, you have
certain responsibilities if you distribute copies of the software, or if
you modify it: responsibilities to respect the freedom of others.

  For example, if you distribute copies of such a program, whether
gratis or for a fee, you must pass on to the recipients the same
freedoms that you received.  You must make sure that they, too, receive
or can get the source code.  And you must show them these terms so they
know their rights.

  Developers that use the GNU GPL protect your rights with two steps:
(1) assert copyright on the software, and (2) offer you this License
giving you legal permission to copy, distribute and/or modify it.

  For the developers' and authors' protection, the GPL clearly explains
that there is no warranty for this free software.  For both users' and
authors' sake, the GPL requires that modified versions be marked as
changed, so that their problems will not be attributed erroneously to
authors of previous versions.

  Some devices are designed to deny users access to install or run
modified versions of the software inside them, although the manufacturer
can do so.  This is fundamentally incompatible with the aim of
protecting users' freedom to change the software.  The systematic
pattern of such abuse occurs in the area of products for individuals to
use, which is precisely where it is most unacceptable.  Therefore, we
have designed this version of the GPL to prohibit the practice for those
products.  If such problems arise substantially in other domains, we
stand ready to extend this provision to those domains in future versions
of the GPL, as needed to protect the freedom of users.

  Finally, every program is threatened constantly by software patents.
States should not allow patents to restrict development and use of
software on general-purpose computers, but in those that do, we wish to
avoid the special danger that patents applied to a free program could
make it effectively proprietary.  To prevent this, the GPL assures that
patents cannot be used to render the program non-free.

  The precise terms and conditions for copying, distribution and
modification follow.

                       TERMS AND CONDITIONS

  0. Definitions.

  "This License" refers to version 3 of the GNU General Public License.

  "Copyright" also means copyright-like laws that apply to other kinds of
works, such as semiconductor masks.

  "The Program" refers to any copyrightable work licensed under this
License.  Each licensee is addressed as "you".  "Licensees" and
"recipients" may be individuals or organizations.

  To "modify" a work means to copy from or adapt all or part of the work
in a fashion requiring copyright permission, other than the making of an
exact copy.  The resulting work is called a "modified version" of the
earlier work or a work "based on" the earlier work.

  A "covered work" means either the unmodified Program or a work based
on the Program.

  To "propagate" a work means to do anything with it that, without
permission, would make you directly or secondarily liable for
infringement under applicable copyright law, except executing it on a
computer or modifying a private copy.  Propagation includes copying,
distribution (with or without modification), making available to the
public, and in some countries other activities as well.

  To "convey" a work means any kind of propagation that enables other
parties to make or receive copies.  Mere interaction with a user through
a computer network, with no transfer of a copy, is not conveying.

  An interactive user interface displays "Appropriate Legal Notices"
to the extent that it includes a convenient and prominently visible
feature that (1) displays an appropriate copyright notice, and (2)
tells the user that there is no warranty for the work (except to the
extent that warranties are provided), that licensees may convey the
work under this License, and how to view a copy of this License.  If
the interface presents a list of user commands or options, such as a
menu, a prominent item in the list meets this criterion.

  1. Source Code.

  The "source code" for a work means the preferred form of the work
for making modifications to it.  "Object code" means any non-source
form of a work.

  A "Standard Interface" means an interface that either is an official
standard defined by a recognized standards body, or, in the case of
interfaces specified for a particular programming language, one that
is widely used among developers working in that language.

  The "System Libraries" of an executable work include anything, other
than the work as a whole, that (a) is included in the normal form of
packaging a Major Component, but which is not part of that Major
Component, and (b) serves only to enable use of the work with that
Major Component, or to implement a Standard Interface for which an
implementation is available to the public in source code form.  A
"Major Component", in this context, means a major essential component
(kernel, window system, and so on) of the specific operating system
(if any) on which the executable work runs, or a compiler used to
produce the work, or an object code interpreter used to run it.

  The "Corresponding Source" for a work in object code form means all
the source code needed to generate, install, and (for an executable
work) run the object code and to modify the work, including scripts to
control those activities.  However, it does not include the work's
System Libraries, or general-purpose tools or generally available free
programs which are used unmodified in performing those activities but
which are not part of the work.  For example, Corresponding Source
includes interface definition files associated with source files for
the work, and the source code for shared libraries and dynamically
linked subprograms that the work is specifically designed to require,
such as by intimate data communication or control flow between those
subprograms and other parts of the work.

  The Corresponding Source need not include anything that users
can regenerate automatically from other parts of the Corresponding
Source.

  The Corresponding Source for a work in source code form is that
same work.

  2. Basic Permissions.

  All rights granted under this License are granted for the term of
copyright on the Program, and are irrevocable provided the stated
conditions are met.  This License explicitly affirms your unlimited
permission to run the unmodified Program.  The output from running a
covered work is covered by this License only if the output, given its
content, constitutes a covered work.  This License acknowledges your
rights of fair use or other equivalent, as provided by copyright law.

  You may make, run and propagate covered works that you do not
convey, without conditions so long as your license otherwise remains
in force.  You may convey covered works to others for the sole purpose
of having them make modifications exclusively for you, or provide you
with facilities for running those works, provided that you comply with
the terms of this License in conveying all material for which you do
not control copyright.  Those thus making or running the covered works
for you must do so exclusively on your behalf, under your direction
and control, on terms that prohibit them from making any copies of
your copyrighted material outside their relationship with you.

  Conveying under any other circumstances is permitted solely under
the conditions stated below.  Sublicensing is not allowed; section 10
makes it unnecessary.

  3. Protecting Users' Legal Rights From Anti-Circumvention Law.

  No covered work shall be deemed part of an effective technological
measure under any applicable law fulfilling obligations under article
11 of the WIPO copyright treaty adopted on 20 December 1996, or
similar laws prohibiting or restricting circumvention of such
measures.

  When you convey a covered work, you waive any legal power to forbid
circumvention of technological measures to the extent such circumvention
is effected by exercising rights under this License with respect to
the covered work, and you disclaim any intention to limit operation or
modification of the work as a means of enforcing, against the work's
users, your or third parties' legal rights to forbid circumvention of
technological measures.

  4. Conveying Verbatim Copies.

  You may convey verbatim copies of the Program's source code as you
receive it, in any medium, provided that you conspicuously and
appropriately publish on each copy an appropriate copyright notice;
keep intact all notices stating that this License and any
non-permissive terms added in accord with section 7 apply to the code;
keep intact all notices of the absence of any warranty; and give all
recipients a copy of this License along with the Program.

  You may charge any price or no price for each copy that you convey,
and you may offer support or warranty protection for a fee.

  5. Conveying Modified Source Versions.

  You may convey a work based on the Program, or the modifications to
produce it from the Program, in the form of source code under the
terms of section 4, provided that you also meet all of these conditions:

    a) The work must carry prominent notices stating that you modified
    it, and giving a relevant date.

    b) The work must carry prominent notices stating that it is
    released under this License and any conditions added under section
    7.  This requirement modifies the requirement in section 4 to
    "keep intact all notices".

    c) You must license the entire work, as a whole, under this
    License to anyone who comes into possession of a copy.  This
    License will therefore apply, along with any applicable section 7
    additional terms, to the whole of the work, and all its parts,
    regardless of how they are packaged.  This License gives no
    permission to license the work in any other way, but it does not
    invalidate such permission if you have separately received it.

    d) If the work has interactive user interfaces, each must display
    Appropriate Legal Notices; however, if the Program has interactive
    interfaces that do not display Appropriate Legal Notices, your
    work need not make them do so.

  A compilation of a covered work with other separate and independent
works, which are not by their nature extensions of the covered work,
and which are not combined with it such as to form a larger program,
in or on a volume of a storage or distribution medium, is called an
"aggregate" if the compilation and its resulting copyright are not
used to limit the access or legal rights of the compilation's users
beyond what the individual works permit.  Inclusion of a covered work
in an aggregate does not cause this License to apply to the other
parts of the aggregate.

  6. Conveying Non-Source Forms.

  You may convey a covered work in object code form under the terms
of sections 4 and 5, provided that you also convey the
machine-readable Corresponding Source under the terms of this License,
in one of these ways:

    a) Convey the object code in, or embodied in, a physical product
    (including a physical distribution medium), accompanied by the
    Corresponding Source fixed on a durable physical medium
    customarily used for software interchange.

    b) Convey the object code in, or embodied in, a physical product
    (including a physical distribution medium), accompanied by a
    written offer, valid for at least three years and valid for as
    long as you offer spare parts or customer support for that product
    model, to give anyone who possesses the object code either (1) a
    copy of the Corresponding Source for all the software in the
    product that is covered by this License, on a durable physical
    medium customarily used for software interchange, for a price no
    more than your reasonable cost of physically performing this
    conveying of source, or (2) access to copy the
    Corresponding Source from a network server at no charge.

    c) Convey individual copies of the object code with a copy of the
    written offer to provide the Corresponding Source.  This
    alternative is allowed only occasionally and noncommercially, and
    only if you received the object code with such an offer, in accord
    with subsection 6b.

    d) Convey the object code by offering access from a designated
    place (gratis or for a charge), and offer equivalent access to the
    Corresponding Source in the same way through the same place at no
    further charge.  You need not require recipients to copy the
    Corresponding Source along with the object code.  If the place to
    copy the object code is a network server, the Corresponding Source
    may be on a different server (operated by you or a third party)
    that supports equivalent copying facilities, provided you maintain
    clear directions next to the object code saying where to find the
    Corresponding Source.  Regardless of what server hosts the
    Corresponding Source, you remain obligated to ensure that it is
    available for as long as needed to satisfy these requirements.

    e) Convey the object code using peer-to-peer transmission, provided
    you inform other peers where the object code and Corresponding
    Source of the work are being offered to the general public at no
    charge under subsection 6d.

  A separable portion of the object code, whose source code is excluded
from the Corresponding Source as a System Library, need not be
included in conveying the object code work.

  A "User Product" is either (1) a "consumer product", which means any
tangible personal property which is normally used for personal, family,
or household purposes, or (2) anything designed or sold for incorporation
into a dwelling.  In determining whether a product is a consumer product,
doubtful cases shall be resolved in favor of coverage.  For a particular
product received by a particular user, "normally used" refers to a
typical or common use of that class of product, regardless of the status
of the particular user or of the way in which the particular user
actually uses, or expects or is expected to use, the product.  A product
is a consumer product regardless of whether the product has substantial
commercial, industrial or non-consumer uses, unless such uses represent
the only significant mode of use of the product.

  "Installation Information" for a User Product means any methods,
procedures, authorization keys, or other information required to install
and execute modified versions of a covered work in that User Product from
a modified version of its Corresponding Source.  The information must
suffice to ensure that the continued functioning of the modified object
code is in no case prevented or interfered with solely because
modification has been made.

  If you convey an object code work under this section in, or with, or
specifically for use in, a User Product, and the conveying occurs as
part of a transaction in which the right of possession and use of the
User Product is transferred to the recipient in perpetuity or for a
fixed term (regardless of how the transaction is characterized), the
Corresponding Source conveyed under this section must be accompanied
by the Installation Information.  But this requirement does not apply
if neither you nor any third party retains the ability to install
modified object code on the User Product (for example, the work has
been installed in ROM).

  The requirement to provide Installation Information does not include a
requirement to continue to provide support service, warranty, or updates
for a work that has been modified or installed by the recipient, or for
the User Product in which it has been modified or installed.  Access to a
network may be denied when the modification itself materially and
adversely affects the operation of the network or violates the rules and
protocols for communication across the network.

  Corresponding Source conveyed, and Installation Information provided,
in accord with this section must be in a format that is publicly
documented (and with an implementation available to the public in
source code form), and must require no special password or key for
unpacking, reading or copying.

  7. Additional Terms.

  "Additional permissions" are terms that supplement the terms of this
License by making exceptions from one or more of its conditions.
Additional permissions that are applicable to the entire Program shall
be treated as though they were included in this License, to the extent
that they are valid under applicable law.  If additional permissions
apply only to part of the Program, that part may be used separately
under those permissions, but the entire Program remains governed by
this License without regard to the additional permissions.

  When you convey a copy of a covered work, you may at your option
remove any additional permissions from that copy, or from any part of
it.  (Additional permissions may be written to require their own
removal in certain cases when you modify the work.)  You may place
additional permissions on material, added by you to a covered work,
for which you have or can give appropriate copyright permission.

  Notwithstanding any other provision of this License, for material you
add to a covered work, you may (if authorized by the copyright holders of
that material) supplement the terms of this License with terms:

    a) Disclaiming warranty or limiting liability differently from the
    terms of sections 15 and 16 of this License; or

    b) Requiring preservation of specified reasonable legal notices or
    author attributions in that material or in the Appropriate Legal
    Notices displayed by works containing it; or

    c) Prohibiting misrepresentation of the origin of that material, or
    requiring that modified versions of such material be marked in
    reasonable ways as different from the original version; or

    d) Limiting the use for publicity purposes of names of licensors or
    authors of the material; or

    e) Declining to grant rights under trademark law for use of some
    trade names, trademarks, or service marks; or

    f) Requiring indemnification of licensors and authors of that
    material by anyone who conveys the material (or modified versions of
    it) with contractual assumptions of liability to the recipient, for
    any liability that these contractual assumptions directly impose on
    those licensors and authors.

  All other non-permissive additional terms are considered "further
restrictions" within the meaning of section 10.  If the Program as you
received it, or any part of it, contains a notice stating that it is
governed by this License along with a term that is a further
restriction, you may remove that term.  If a license document contains
a further restriction but permits relicensing or conveying under this
License, you may add to a covered work material governed by the terms
of that license document, provided that the further restriction does
not survive such relicensing or conveying.

  If you add terms to a covered work in accord with this section, you
must place, in the relevant source files, a statement of the
additional terms that apply to those files, or a notice indicating
where to find the applicable terms.

  Additional terms, permissive or non-permissive, may be stated in the
form of a separately written license, or stated as exceptions;
the above requirements apply either way.

  8. Termination.

  You may not propagate or modify a covered work except as expressly
provided under this License.  Any attempt otherwise to propagate or
modify it is void, and will automatically terminate your rights under
this License (including any patent licenses granted under the third
paragraph of section 11).

  However, if you cease all violation of this License, then your
license from a particular copyright holder is reinstated (a)
provisionally, unless and until the copyright holder explicitly and
finally terminates your license, and (b) permanently, if the copyright
holder fails to notify you of the violation by some reasonable means
prior to 60 days after the cessation.

  Moreover, your license from a particular copyright holder is
reinstated permanently if the copyright holder notifies you of the
violation by some reasonable means, this is the first time you have
received notice of violation of this License (for any work) from that
copyright holder, and you cure the violation prior to 30 days after
your receipt of the notice.

  Termination of your rights under this section does not terminate the
licenses of parties who have received copies or rights from you under
this License.  If your rights have been terminated and not permanently
reinstated, you do not qualify to receive new licenses for the same
material under section 10.

  9. Acceptance Not Required for Having Copies.

  You are not required to accept this License in order to receive or
run a copy of the Program.  Ancillary propagation of a covered work
occurring solely as a consequence of using peer-to-peer transmission
to receive a copy likewise does not require acceptance.  However,
nothing other than this License grants you permission to propagate or
modify any covered work.  These actions infringe copyright if you do
not accept this License.  Therefore, by modifying or propagating a
covered work, you indicate your acceptance of this License to do so.

  10. Automatic Licensing of Downstream Recipients.

  Each time you convey a covered work, the recipient automatically
receives a license from the original licensors, to run, modify and
propagate that work, subject to this License.  You are not responsible
for enforcing compliance by third parties with this License.

  An "entity transaction" is a transaction transferring control of an
organization, or substantially all assets of one, or subdividing an
organization, or merging organizations.  If propagation of a covered
work results from an entity transaction, each party to that
transaction who receives a copy of the work also receives whatever
licenses to the work the party's predecessor in interest had or could
give under the previous paragraph, plus a right to possession of the
Corresponding Source of the work from the predecessor in interest, if
the predecessor has it or can get it with reasonable efforts.

  You may not impose any further restrictions on the exercise of the
rights granted or affirmed under this License.  For example, you may
not impose a license fee, royalty, or other charge for exercise of
rights granted under this License, and you may not initiate litigation
(including a cross-claim or counterclaim in a lawsuit) alleging that
any patent claim is infringed by making, using, selling, offering for
sale, or importing the Program or any portion of it.

  11. Patents.

  A "contributor" is a copyright holder who authorizes use under this
License of the Program or a work on which the Program is based.  The
work thus licensed is called the contributor's "contributor version".

  A contributor's "essential patent claims" are all patent claims
owned or controlled by the contributor, whether already acquired or
hereafter acquired, that would be infringed by some manner, permitted
by this License, of making, using, or selling its contributor version,
but do not include claims that would be infringed only as a
consequence of further modification of the contributor version.  For
purposes of this definition, "control" includes the right to grant
patent sublicenses in a manner consistent with the requirements of
this License.

  Each contributor grants you a non-exclusive, worldwide, royalty-free
patent license under the contributor's essential patent claims, to
make, use, sell, offer for sale, import and otherwise run, modify and
propagate the contents of its contributor version.

  In the following three paragraphs, a "patent license" is any express
agreement or commitment, however denominated, not to enforce a patent
(such as an express permission to practice a patent or covenant not to
sue for patent infringement).  To "grant" such a patent license to a
party means to make such an agreement or commitment not to enforce a
patent against the party.

  If you convey a covered work, knowingly relying on a patent license,
and the Corresponding Source of the work is not available for anyone
to copy, free of charge and under the terms of this License, through a
publicly available network server or other readily accessible means,
then you must either (1) cause the Corresponding Source to be so
available, or (2) arrange to deprive yourself of the benefit of the
patent license for this particular work, or (3) arrange, in a manner
consistent with the requirements of this License, to extend the patent
license to downstream recipients.  "Knowingly relying" means you have
actual knowledge that, but for the patent license, your conveying the
covered work in a country, or your recipient's use of the covered work
in a country, would infringe one or more identifiable patents in that
country that you have reason to believe are valid.

  If, pursuant to or in connection with a single transaction or
arrangement, you convey, or propagate by procuring conveyance of, a
covered work, and grant a patent license to some of the parties
receiving the covered work authorizing them to use, propagate, modify
or convey a specific copy of the covered work, then the patent license
you grant is automatically extended to all recipients of the covered
work and works based on it.

  A patent license is "discriminatory" if it does not include within
the scope of its coverage, prohibits the exercise of, or is
conditioned on the non-exercise of one or more of the rights that are
specifically granted under this License.  You may not convey a covered
work if you are a party to an arrangement with a third party that is
in the business of distributing software, under which you make payment
to the third party based on the extent of your activity of conveying
the work, and under which the third party grants, to any of the
parties who would receive the covered work from you, a discriminatory
patent license (a) in connection with copies of the covered work
conveyed by you (or copies made from those copies), or (b) primarily
for and in connection with specific products or compilations that
contain the covered work, unless you entered into that arrangement,
or that patent license was granted, prior to 28 March 2007.

  Nothing in this License shall be construed as excluding or limiting
any implied license or other defenses to infringement that may
otherwise be available to you under applicable patent law.

  12. No Surrender of Others' Freedom.

  If conditions are imposed on you (whether by court order, agreement or
otherwise) that contradict the conditions of this License, they do not
excuse you from the conditions of this License.  If you cannot convey a
covered work so as to satisfy simultaneously your obligations under this
License and any other pertinent obligations, then as a consequence you may
not convey it at all.  For example, if you agree to terms that obligate you
to collect a royalty for further conveying from those to whom you convey
the Program, the only way you could satisfy both those terms and this
License would be to refrain entirely from conveying the Program.

  13. Use with the GNU Affero General Public License.

  Notwithstanding any other provision of this License, you have
permission to link or combine any covered work with a work licensed
under version 3 of the GNU Affero General Public License into a single
combined work, and to convey the resulting work.  The terms of this
License will continue to apply to the part which is the covered work,
but the special requirements of the GNU Affero General Public License,
section 13, concerning interaction through a network will apply to the
combination as such.

  14. Revised Versions of this License.

  The Free Software Foundation may publish revised and/or new versions of
the GNU General Public License from time to time.  Such new versions will
be similar in spirit to the present version, but may differ in detail to
address new problems or concerns.

  Each version is given a distinguishing version number.  If the
Program specifies that a certain numbered version of the GNU General
Public License "or any later version" applies to it, you have the
option of following the terms and conditions either of that numbered
version or of any later version published by the Free Software
Foundation.  If the Program does not specify a version number of the
GNU General Public License, you may choose any version ever published
by the Free Software Foundation.

  If the Program specifies that a proxy can decide which future
versions of the GNU General Public License can be used, that proxy's
public statement of acceptance of a version permanently authorizes you
to choose that version for the Program.

  Later license versions may give you additional or different
permissions.  However, no additional obligations are imposed on any
author or copyright holder as a result of your choosing to follow a
later version.

  15. Disclaimer of Warranty.

  THERE IS NO WARRANTY FOR THE PROGRAM, TO THE EXTENT PERMITTED BY
APPLICABLE LAW.  EXCEPT WHEN OTHERWISE STATED IN WRITING THE COPYRIGHT
HOLDERS AND/OR OTHER PARTIES PROVIDE THE PROGRAM "AS IS" WITHOUT WARRANTY
OF ANY KIND, EITHER EXPRESSED OR IMPLIED, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE.  THE ENTIRE RISK AS TO THE QUALITY AND PERFORMANCE OF THE PROGRAM
IS WITH YOU.  SHOULD THE PROGRAM PROVE DEFECTIVE, YOU ASSUME THE COST OF
ALL NECESSARY SERVICING, REPAIR OR CORRECTION.

  16. Limitation of Liability.

  IN NO EVENT UNLESS REQUIRED BY APPLICABLE LAW OR AGREED TO IN WRITING
WILL ANY COPYRIGHT HOLDER, OR ANY OTHER PARTY WHO MODIFIES AND/OR CONVEYS
THE PROGRAM AS PERMITTED ABOVE, BE LIABLE TO YOU FOR DAMAGES, INCLUDING ANY
GENERAL, SPECIAL, INCIDENTAL OR CONSEQUENTIAL DAMAGES ARISING OUT OF THE
USE OR INABILITY TO USE THE PROGRAM (INCLUDING BUT NOT LIMITED TO LOSS OF
DATA OR DATA BEING RENDERED INACCURATE OR LOSSES SUSTAINED BY YOU OR THIRD
PARTIES OR A FAILURE OF THE PROGRAM TO OPERATE WITH ANY OTHER PROGRAMS),
EVEN IF SUCH HOLDER OR OTHER PARTY HAS BEEN ADVISED OF THE POSSIBILITY OF
SUCH DAMAGES.

  17. Interpretation of Sections 15 and 16.

  If the disclaimer of warranty and limitation of liability provided
above cannot be given local legal effect according to their terms,
reviewing courts shall apply local law that most closely approximates
an absolute waiver of all civil liability in connection with the
Program, unless a warranty or assumption of liability accompanies a
copy of the Program in return for a fee.

                     END OF TERMS AND CONDITIONS

            How to Apply These Terms to Your New Programs

  If you develop a new program, and you want it to be of the greatest
possible use to the public, the best way to achieve this is to make it
free software which everyone can redistribute and change under these terms.

  To do so, attach the following notices to the program.  It is safest
to attach them to the start of each source file to most effectively
state the exclusion of warranty; and each file should have at least
the "copyright" line and a pointer to where the full notice is found.

    <one line to give the program's name and a brief idea of what it does.>
    Copyright (C) <year>  <name of author>

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see <http://www.gnu.org/licenses/>.

Also add information on how to contact you by electronic and paper mail.

  If the program does terminal interaction, make it output a short
notice like this when it starts in an interactive mode:

    <program>  Copyright (C) <year>  <name of author>
    This program comes with ABSOLUTELY NO WARRANTY; for details type `show w'.
    This is free software, and you are welcome to redistribute it
    under certain conditions; type `show c' for details.

The hypothetical commands `show w' and `show c' should show the appropriate
parts of the General Public License.  Of course, your program's commands
might be different; for a GUI interface, you would use an "about box".

  You should also get your employer (if you work as a programmer) or school,
if any, to sign a "copyright disclaimer" for the program, if necessary.
For more information on this, and how to apply and follow the GNU GPL, see
<http://www.gnu.org/licenses/>.

  The GNU General Public License does not permit incorporating your program
into proprietary programs.  If your program is a subroutine library, you
may consider it more useful to permit linking proprietary applications with
the library.  If this is what you want to do, use the GNU Lesser General
Public License instead of this License.  But first, please read
<http://www.gnu.org/philosophy/why-not-lgpl.html>.
```

## GNU Lesser General Public License v3

The following text is the license of `lamejs` and of Verovio. It supplements the GNU General Public License v3 above, with which it is to be read.

```
                   GNU LESSER GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.


  This version of the GNU Lesser General Public License incorporates
the terms and conditions of version 3 of the GNU General Public
License, supplemented by the additional permissions listed below.

  0. Additional Definitions.

  As used herein, "this License" refers to version 3 of the GNU Lesser
General Public License, and the "GNU GPL" refers to version 3 of the GNU
General Public License.

  "The Library" refers to a covered work governed by this License,
other than an Application or a Combined Work as defined below.

  An "Application" is any work that makes use of an interface provided
by the Library, but which is not otherwise based on the Library.
Defining a subclass of a class defined by the Library is deemed a mode
of using an interface provided by the Library.

  A "Combined Work" is a work produced by combining or linking an
Application with the Library.  The particular version of the Library
with which the Combined Work was made is also called the "Linked
Version".

  The "Minimal Corresponding Source" for a Combined Work means the
Corresponding Source for the Combined Work, excluding any source code
for portions of the Combined Work that, considered in isolation, are
based on the Application, and not on the Linked Version.

  The "Corresponding Application Code" for a Combined Work means the
object code and/or source code for the Application, including any data
and utility programs needed for reproducing the Combined Work from the
Application, but excluding the System Libraries of the Combined Work.

  1. Exception to Section 3 of the GNU GPL.

  You may convey a covered work under sections 3 and 4 of this License
without being bound by section 3 of the GNU GPL.

  2. Conveying Modified Versions.

  If you modify a copy of the Library, and, in your modifications, a
facility refers to a function or data to be supplied by an Application
that uses the facility (other than as an argument passed when the
facility is invoked), then you may convey a copy of the modified
version:

   a) under this License, provided that you make a good faith effort to
   ensure that, in the event an Application does not supply the
   function or data, the facility still operates, and performs
   whatever part of its purpose remains meaningful, or

   b) under the GNU GPL, with none of the additional permissions of
   this License applicable to that copy.

  3. Object Code Incorporating Material from Library Header Files.

  The object code form of an Application may incorporate material from
a header file that is part of the Library.  You may convey such object
code under terms of your choice, provided that, if the incorporated
material is not limited to numerical parameters, data structure
layouts and accessors, or small macros, inline functions and templates
(ten or fewer lines in length), you do both of the following:

   a) Give prominent notice with each copy of the object code that the
   Library is used in it and that the Library and its use are
   covered by this License.

   b) Accompany the object code with a copy of the GNU GPL and this license
   document.

  4. Combined Works.

  You may convey a Combined Work under terms of your choice that,
taken together, effectively do not restrict modification of the
portions of the Library contained in the Combined Work and reverse
engineering for debugging such modifications, if you also do each of
the following:

   a) Give prominent notice with each copy of the Combined Work that
   the Library is used in it and that the Library and its use are
   covered by this License.

   b) Accompany the Combined Work with a copy of the GNU GPL and this license
   document.

   c) For a Combined Work that displays copyright notices during
   execution, include the copyright notice for the Library among
   these notices, as well as a reference directing the user to the
   copies of the GNU GPL and this license document.

   d) Do one of the following:

       0) Convey the Minimal Corresponding Source under the terms of this
       License, and the Corresponding Application Code in a form
       suitable for, and under terms that permit, the user to
       recombine or relink the Application with a modified version of
       the Linked Version to produce a modified Combined Work, in the
       manner specified by section 6 of the GNU GPL for conveying
       Corresponding Source.

       1) Use a suitable shared library mechanism for linking with the
       Library.  A suitable mechanism is one that (a) uses at run time
       a copy of the Library already present on the user's computer
       system, and (b) will operate properly with a modified version
       of the Library that is interface-compatible with the Linked
       Version.

   e) Provide Installation Information, but only if you would otherwise
   be required to provide such information under section 6 of the
   GNU GPL, and only to the extent that such information is
   necessary to install and execute a modified version of the
   Combined Work produced by recombining or relinking the
   Application with a modified version of the Linked Version. (If
   you use option 4d0, the Installation Information must accompany
   the Minimal Corresponding Source and Corresponding Application
   Code. If you use option 4d1, you must provide the Installation
   Information in the manner specified by section 6 of the GNU GPL
   for conveying Corresponding Source.)

  5. Combined Libraries.

  You may place library facilities that are a work based on the
Library side by side in a single library together with other library
facilities that are not Applications and are not covered by this
License, and convey such a combined library under terms of your
choice, if you do both of the following:

   a) Accompany the combined library with a copy of the same work based
   on the Library, uncombined with any other library facilities,
   conveyed under the terms of this License.

   b) Give prominent notice with the combined library that part of it
   is a work based on the Library, and explaining where to find the
   accompanying uncombined form of the same work.

  6. Revised Versions of the GNU Lesser General Public License.

  The Free Software Foundation may publish revised and/or new versions
of the GNU Lesser General Public License from time to time. Such new
versions will be similar in spirit to the present version, but may
differ in detail to address new problems or concerns.

  Each version is given a distinguishing version number. If the
Library as you received it specifies that a certain numbered version
of the GNU Lesser General Public License "or any later version"
applies to it, you have the option of following the terms and
conditions either of that published version or of any later version
published by the Free Software Foundation. If the Library as you
received it does not specify a version number of the GNU Lesser
General Public License, you may choose any version of the GNU Lesser
General Public License ever published by the Free Software Foundation.

  If the Library as you received it specifies that a proxy can decide
whether future versions of the GNU Lesser General Public License shall
apply, that proxy's public statement of acceptance of any version is
permanent authorization for you to choose that version for the
Library.
```

## Apache License 2.0

The following text is the license of the Apache-2.0 components listed in this file.

```

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

## Mozilla Public License 2.0

The following text is the license of `mediabunny`, whose source is at https://github.com/Vanilagy/mediabunny.

```
Mozilla Public License Version 2.0
==================================

1. Definitions
--------------

1.1. "Contributor"
    means each individual or legal entity that creates, contributes to
    the creation of, or owns Covered Software.

1.2. "Contributor Version"
    means the combination of the Contributions of others (if any) used
    by a Contributor and that particular Contributor's Contribution.

1.3. "Contribution"
    means Covered Software of a particular Contributor.

1.4. "Covered Software"
    means Source Code Form to which the initial Contributor has attached
    the notice in Exhibit A, the Executable Form of such Source Code
    Form, and Modifications of such Source Code Form, in each case
    including portions thereof.

1.5. "Incompatible With Secondary Licenses"
    means

    (a) that the initial Contributor has attached the notice described
        in Exhibit B to the Covered Software; or

    (b) that the Covered Software was made available under the terms of
        version 1.1 or earlier of the License, but not also under the
        terms of a Secondary License.

1.6. "Executable Form"
    means any form of the work other than Source Code Form.

1.7. "Larger Work"
    means a work that combines Covered Software with other material, in
    a separate file or files, that is not Covered Software.

1.8. "License"
    means this document.

1.9. "Licensable"
    means having the right to grant, to the maximum extent possible,
    whether at the time of the initial grant or subsequently, any and
    all of the rights conveyed by this License.

1.10. "Modifications"
    means any of the following:

    (a) any file in Source Code Form that results from an addition to,
        deletion from, or modification of the contents of Covered
        Software; or

    (b) any new file in Source Code Form that contains any Covered
        Software.

1.11. "Patent Claims" of a Contributor
    means any patent claim(s), including without limitation, method,
    process, and apparatus claims, in any patent Licensable by such
    Contributor that would be infringed, but for the grant of the
    License, by the making, using, selling, offering for sale, having
    made, import, or transfer of either its Contributions or its
    Contributor Version.

1.12. "Secondary License"
    means either the GNU General Public License, Version 2.0, the GNU
    Lesser General Public License, Version 2.1, the GNU Affero General
    Public License, Version 3.0, or any later versions of those
    licenses.

1.13. "Source Code Form"
    means the form of the work preferred for making modifications.

1.14. "You" (or "Your")
    means an individual or a legal entity exercising rights under this
    License. For legal entities, "You" includes any entity that
    controls, is controlled by, or is under common control with You. For
    purposes of this definition, "control" means (a) the power, direct
    or indirect, to cause the direction or management of such entity,
    whether by contract or otherwise, or (b) ownership of more than
    fifty percent (50%) of the outstanding shares or beneficial
    ownership of such entity.

2. License Grants and Conditions
--------------------------------

2.1. Grants

Each Contributor hereby grants You a world-wide, royalty-free,
non-exclusive license:

(a) under intellectual property rights (other than patent or trademark)
    Licensable by such Contributor to use, reproduce, make available,
    modify, display, perform, distribute, and otherwise exploit its
    Contributions, either on an unmodified basis, with Modifications, or
    as part of a Larger Work; and

(b) under Patent Claims of such Contributor to make, use, sell, offer
    for sale, have made, import, and otherwise transfer either its
    Contributions or its Contributor Version.

2.2. Effective Date

The licenses granted in Section 2.1 with respect to any Contribution
become effective for each Contribution on the date the Contributor first
distributes such Contribution.

2.3. Limitations on Grant Scope

The licenses granted in this Section 2 are the only rights granted under
this License. No additional rights or licenses will be implied from the
distribution or licensing of Covered Software under this License.
Notwithstanding Section 2.1(b) above, no patent license is granted by a
Contributor:

(a) for any code that a Contributor has removed from Covered Software;
    or

(b) for infringements caused by: (i) Your and any other third party's
    modifications of Covered Software, or (ii) the combination of its
    Contributions with other software (except as part of its Contributor
    Version); or

(c) under Patent Claims infringed by Covered Software in the absence of
    its Contributions.

This License does not grant any rights in the trademarks, service marks,
or logos of any Contributor (except as may be necessary to comply with
the notice requirements in Section 3.4).

2.4. Subsequent Licenses

No Contributor makes additional grants as a result of Your choice to
distribute the Covered Software under a subsequent version of this
License (see Section 10.2) or under the terms of a Secondary License (if
permitted under the terms of Section 3.3).

2.5. Representation

Each Contributor represents that the Contributor believes its
Contributions are its original creation(s) or it has sufficient rights
to grant the rights to its Contributions conveyed by this License.

2.6. Fair Use

This License is not intended to limit any rights You have under
applicable copyright doctrines of fair use, fair dealing, or other
equivalents.

2.7. Conditions

Sections 3.1, 3.2, 3.3, and 3.4 are conditions of the licenses granted
in Section 2.1.

3. Responsibilities
-------------------

3.1. Distribution of Source Form

All distribution of Covered Software in Source Code Form, including any
Modifications that You create or to which You contribute, must be under
the terms of this License. You must inform recipients that the Source
Code Form of the Covered Software is governed by the terms of this
License, and how they can obtain a copy of this License. You may not
attempt to alter or restrict the recipients' rights in the Source Code
Form.

3.2. Distribution of Executable Form

If You distribute Covered Software in Executable Form then:

(a) such Covered Software must also be made available in Source Code
    Form, as described in Section 3.1, and You must inform recipients of
    the Executable Form how they can obtain a copy of such Source Code
    Form by reasonable means in a timely manner, at a charge no more
    than the cost of distribution to the recipient; and

(b) You may distribute such Executable Form under the terms of this
    License, or sublicense it under different terms, provided that the
    license for the Executable Form does not attempt to limit or alter
    the recipients' rights in the Source Code Form under this License.

3.3. Distribution of a Larger Work

You may create and distribute a Larger Work under terms of Your choice,
provided that You also comply with the requirements of this License for
the Covered Software. If the Larger Work is a combination of Covered
Software with a work governed by one or more Secondary Licenses, and the
Covered Software is not Incompatible With Secondary Licenses, this
License permits You to additionally distribute such Covered Software
under the terms of such Secondary License(s), so that the recipient of
the Larger Work may, at their option, further distribute the Covered
Software under the terms of either this License or such Secondary
License(s).

3.4. Notices

You may not remove or alter the substance of any license notices
(including copyright notices, patent notices, disclaimers of warranty,
or limitations of liability) contained within the Source Code Form of
the Covered Software, except that You may alter any license notices to
the extent required to remedy known factual inaccuracies.

3.5. Application of Additional Terms

You may choose to offer, and to charge a fee for, warranty, support,
indemnity or liability obligations to one or more recipients of Covered
Software. However, You may do so only on Your own behalf, and not on
behalf of any Contributor. You must make it absolutely clear that any
such warranty, support, indemnity, or liability obligation is offered by
You alone, and You hereby agree to indemnify every Contributor for any
liability incurred by such Contributor as a result of warranty, support,
indemnity or liability terms You offer. You may include additional
disclaimers of warranty and limitations of liability specific to any
jurisdiction.

4. Inability to Comply Due to Statute or Regulation
---------------------------------------------------

If it is impossible for You to comply with any of the terms of this
License with respect to some or all of the Covered Software due to
statute, judicial order, or regulation then You must: (a) comply with
the terms of this License to the maximum extent possible; and (b)
describe the limitations and the code they affect. Such description must
be placed in a text file included with all distributions of the Covered
Software under this License. Except to the extent prohibited by statute
or regulation, such description must be sufficiently detailed for a
recipient of ordinary skill to be able to understand it.

5. Termination
--------------

5.1. The rights granted under this License will terminate automatically
if You fail to comply with any of its terms. However, if You become
compliant, then the rights granted under this License from a particular
Contributor are reinstated (a) provisionally, unless and until such
Contributor explicitly and finally terminates Your grants, and (b) on an
ongoing basis, if such Contributor fails to notify You of the
non-compliance by some reasonable means prior to 60 days after You have
come back into compliance. Moreover, Your grants from a particular
Contributor are reinstated on an ongoing basis if such Contributor
notifies You of the non-compliance by some reasonable means, this is the
first time You have received notice of non-compliance with this License
from such Contributor, and You become compliant prior to 30 days after
Your receipt of the notice.

5.2. If You initiate litigation against any entity by asserting a patent
infringement claim (excluding declaratory judgment actions,
counter-claims, and cross-claims) alleging that a Contributor Version
directly or indirectly infringes any patent, then the rights granted to
You by any and all Contributors for the Covered Software under Section
2.1 of this License shall terminate.

5.3. In the event of termination under Sections 5.1 or 5.2 above, all
end user license agreements (excluding distributors and resellers) which
have been validly granted by You or Your distributors under this License
prior to termination shall survive termination.

************************************************************************
*                                                                      *
*  6. Disclaimer of Warranty                                           *
*  -------------------------                                           *
*                                                                      *
*  Covered Software is provided under this License on an "as is"       *
*  basis, without warranty of any kind, either expressed, implied, or  *
*  statutory, including, without limitation, warranties that the       *
*  Covered Software is free of defects, merchantable, fit for a        *
*  particular purpose or non-infringing. The entire risk as to the     *
*  quality and performance of the Covered Software is with You.        *
*  Should any Covered Software prove defective in any respect, You     *
*  (not any Contributor) assume the cost of any necessary servicing,   *
*  repair, or correction. This disclaimer of warranty constitutes an   *
*  essential part of this License. No use of any Covered Software is   *
*  authorized under this License except under this disclaimer.         *
*                                                                      *
************************************************************************

************************************************************************
*                                                                      *
*  7. Limitation of Liability                                          *
*  --------------------------                                          *
*                                                                      *
*  Under no circumstances and under no legal theory, whether tort      *
*  (including negligence), contract, or otherwise, shall any           *
*  Contributor, or anyone who distributes Covered Software as          *
*  permitted above, be liable to You for any direct, indirect,         *
*  special, incidental, or consequential damages of any character      *
*  including, without limitation, damages for lost profits, loss of    *
*  goodwill, work stoppage, computer failure or malfunction, or any    *
*  and all other commercial damages or losses, even if such party      *
*  shall have been informed of the possibility of such damages. This   *
*  limitation of liability shall not apply to liability for death or   *
*  personal injury resulting from such party's negligence to the       *
*  extent applicable law prohibits such limitation. Some               *
*  jurisdictions do not allow the exclusion or limitation of           *
*  incidental or consequential damages, so this exclusion and          *
*  limitation may not apply to You.                                    *
*                                                                      *
************************************************************************

8. Litigation
-------------

Any litigation relating to this License may be brought only in the
courts of a jurisdiction where the defendant maintains its principal
place of business and such litigation shall be governed by laws of that
jurisdiction, without reference to its conflict-of-law provisions.
Nothing in this Section shall prevent a party's ability to bring
cross-claims or counter-claims.

9. Miscellaneous
----------------

This License represents the complete agreement concerning the subject
matter hereof. If any provision of this License is held to be
unenforceable, such provision shall be reformed only to the extent
necessary to make it enforceable. Any law or regulation which provides
that the language of a contract shall be construed against the drafter
shall not be used to construe this License against a Contributor.

10. Versions of the License
---------------------------

10.1. New Versions

Mozilla Foundation is the license steward. Except as provided in Section
10.3, no one other than the license steward has the right to modify or
publish new versions of this License. Each version will be given a
distinguishing version number.

10.2. Effect of New Versions

You may distribute the Covered Software under the terms of the version
of the License under which You originally received the Covered Software,
or under the terms of any subsequent version published by the license
steward.

10.3. Modified Versions

If you create software not governed by this License, and you want to
create a new license for such software, you may create and use a
modified version of this License if you rename the license and remove
any references to the name of the license steward (except to note that
such modified license differs from this License).

10.4. Distributing Source Code Form that is Incompatible With Secondary
Licenses

If You choose to distribute Source Code Form that is Incompatible With
Secondary Licenses under the terms of this version of the License, the
notice described in Exhibit B of this License must be attached.

Exhibit A - Source Code Form License Notice
-------------------------------------------

  This Source Code Form is subject to the terms of the Mozilla Public
  License, v. 2.0. If a copy of the MPL was not distributed with this
  file, You can obtain one at https://mozilla.org/MPL/2.0/.

If it is not possible or desirable to put the notice in a particular
file, then You may include the notice in a location (such as a LICENSE
file in a relevant directory) where a recipient would be likely to look
for such a notice.

You may add additional accurate notices of copyright ownership.

Exhibit B - "Incompatible With Secondary Licenses" Notice
---------------------------------------------------------

  This Source Code Form is "Incompatible With Secondary Licenses", as
  defined by the Mozilla Public License, v. 2.0.
```

## BSD 3-Clause License

This licence applies to libwebp, libwebm, `libpd-wasm`, `wavesurfer.js`, `node-web-audio-api`, and, with
`OpenUtau.Cli`, to Concentus and Acornima. The copyright of each is in its row above.

Redistribution and use in source and binary forms, with or without modification, are permitted
provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions
   and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions
   and the following disclaimer in the documentation and/or other materials provided with the
   distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse
   or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR
IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE
USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## BSD 2-Clause License

This licence applies to Jint, shipped with `OpenUtau.Cli`.

Redistribution and use in source and binary forms, with or without modification, are permitted
provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions
   and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions
   and the following disclaimer in the documentation and/or other materials provided with the
   distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR
IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE
USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## zlib License

This licence applies to SDL3 and SDL3-CS, shipped with `OpenUtau.Cli`.

This software is provided 'as-is', without any express or implied warranty. In no event will the
authors be held liable for any damages arising from the use of this software.

Permission is granted to anyone to use this software for any purpose, including commercial
applications, and to alter it and redistribute it freely, subject to the following restrictions:

1. The origin of this software must not be misrepresented; you must not claim that you wrote the
   original software. If you use this software in a product, an acknowledgment in the product
   documentation would be appreciated but is not required.
2. Altered source versions must be plainly marked as such, and must not be misrepresented as being
   the original software.
3. This notice may not be removed or altered from any source distribution.
