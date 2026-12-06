# scripts/export-text2midi.py — Exporte text2midi (AMAAI Lab) en ONNX pour le nœud « Composer un MIDI ».
#
# À n'exécuter que pour régénérer le modèle ; l'application ne dépend pas de Python.
#
#   python -m venv t2m-venv
#   t2m-venv/Scripts/python -m pip install "torch==2.5.1" "transformers==4.47.0" "miditok==3.0.3" sentencepiece
#   t2m-venv/Scripts/python -I -X utf8 scripts/export-text2midi.py <dossier text2midi> <dossier flan-t5-base> <sortie> <licence>
#
# <licence> est le texte de la licence Apache-2.0, celui d'https://www.apache.org/licenses/LICENSE-2.0.txt
# (sha256 cfc7749b…523d30, vérifié) ; `node_modules/ejs/LICENSE` en est une copie exacte. Il part dans
# chaque paquet sous le nom `LICENSE` : la licence exige qu'il accompagne toute rediffusion.
#
# Le paquet `onnx` n'est pas requis (voir les retouches de l'exporteur, plus bas).
#
# SOURCES. Du dépôt Hugging Face amaai-lab/text2midi, au commit 9bc9147 (Apache-2.0) :
# `pytorch_model.bin` (901 867 614 o, sha256 d94e8d7d…448bfc1), `vocab_remi.pkl` (27 256 o) et
# `transformer_model.py` (68 142 o), le code de référence, chargé tel quel. Du dépôt google/flan-t5-base
# (Apache-2.0), seulement `config.json` et `spiece.model` (791 656 o) : la construction de référence
# télécharge les 990 Mo de poids de FLAN-T5 puis les écrase (`_reset_parameters` suit `from_pretrained`),
# de sorte que l'encodeur publié n'a de FLAN-T5 que sa configuration et ses normalisations.
#
# LE DÉCODEUR TOURNE DANS LE RÉGIME DE SON ENTRAÎNEMENT, et non dans celui du `generate` publié.
#   — L'entraînement (`model/data_loader_remi.py`, `model/train_accelerate.py` du dépôt GitHub) complète
#     chaque suite par PAD jusqu'à 2048 jetons, et le décodeur lit `tgt[:, :-1]` : n = 2047, toujours.
#   — L'auto-attention découpe ses têtes par `.view(b, 8, n, -1)` SANS TRANSPOSITION : la tranche s (96
#     valeurs) de la position t devient la ligne f = 8t + s, rangée dans la pseudo-tête ⌊f / n⌋, et
#     l'attention causale ne lui montre que les lignes de [n·⌊f / n⌋, f]. Ce que voit une position dépend
#     donc de n.
#   — `generate` fait croître n de 1 à la longueur demandée : le modèle compose dans une disposition qu'il
#     n'a jamais vue. Mesuré le 2026-12-06 sur douze chorals écartés : 1,270 bit par jeton dans le régime
#     de `generate`, 0,685 dans celui de l'entraînement, poids et consigne inchangés.
# À n fixé à 2047, l'état d'une position ne change plus quand la suite grandit : ses clés et ses valeurs,
# une fois calculées, sont gardées, et chaque pas ne calcule plus que sa position. D'où trois graphes :
#
#   encodeur  input_ids int64 [1, m], attention_mask int64 [1, m]  ->  memoire float32 [1, m, 768]
#   croisee   memoire                                               ->  croiseeK, croiseeV float32 [18, m, 768]
#   pas       jeton, position, debut int64 [1], cacheK, cacheV float32 [18, W, 768],
#             croiseeK, croiseeV                                    ->  logits float32 [524], k, v float32 [18, 768]
#
# `pas` écrit le jeton de la position `position` et rend les logits du suivant, avec ses clés et valeurs
# d'auto-attention, couche par couche. `cacheK` et `cacheV` portent celles des positions `debut` à
# `position - 1`, où `debut` est la première position qu'une ligne de `position` peut voir :
# ⌊2047·⌊8·position / 2047⌋ / 8⌋. La suite ne peut pas dépasser 2047 jetons, BOS compris.
#
# LES AUTRES DÉFAUTS DE LA RÉFÉRENCE SONT GARDÉS, puisque les poids les ont appris : l'encodeur aléatoire
# (xavier, cf. plus haut), et `PositionalEncoding`, qui indexe le lot (`pe[:x.size(0)]`) et ajoute à toute
# la suite le même pe[0].
#
# CE QUI EST ÉCRIT : deux dossiers, un par précision (décision D4 du 2026-12-05, « fp32 ou fp16 au
# choix »), chacun complet pour que l'on n'en télécharge qu'un :
#   <sortie>/text2midi-v2/       encodeur, croisee, pas en float32 (439 + 85 + 372 Mo)
#   <sortie>/text2midi-v2-fp16/  les mêmes, calcul en float16 (220 + 43 + 186 Mo), carte seulement
# et dans chacun `vocab_remi.json` (la table des 524 jetons REMI, lisible sans miditok), `spiece.model`,
# `LICENSE` et un `README.md`. Les graphes prennent et rendent du float32 dans les deux précisions : les
# entrées et sorties float16 d'onnxruntime-node avaient échoué au lot 0. Les paquets d'avant
# (`text2midi`, `text2midi-fp16`, régime de `generate`) gardent leur nom : un contenu neuf en prend un.
#
# FIDÉLITÉ, MESURÉE le 2026-12-06 avec onnxruntime-node 1.29 contre la passe complète du régime de
# l'entraînement, faite par le code de référence intact (torch 2.5.1, processeur), sur 2001 positions
# (frontières des pseudo-têtes comprises) :
#   torch, pas à cache contre passe complète : logits à 2,5e-5 près, argmax toujours égal ;
#   float32, processeur : logits à 3,0e-5, loi de tirage à 0,9 à 5e-6 en variation totale, 31 ms par pas ;
#   float32, DirectML (RTX 2060) : logits à 1,6e-5, 34 ms par pas ;
#   float16, DirectML : logits à 0,105, loi à 1,2e-2, argmax égal à 99,65 %, 34 ms par pas ;
#   float16, processeur : 747 ms par pas, d'où le refus du processeur en float16.
#
# RETOUCHES DE L'EXPORTEUR, SANS EFFET SUR LE CALCUL :
# - `_add_onnxscript_fn` est rendue neutre : elle n'insère que des fonctions onnxscript personnalisées, que
#   ce modèle n'a pas, et exige pour cela le paquet `onnx` ;
# - en float16, sans pliage des constantes : plié, chaque poids transposé sortait en float32 suivi d'un
#   Cast. Les tranches de `in_proj` de l'attention croisée sont donc copiées à part : découpées dans le
#   calcul, elles auraient emporté la matrice entière.
import copy
import hashlib
import importlib.util
import json
import math
import os
import pickle
import shutil
import sys
import types
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

import torch  # noqa: E402
import torch.nn.functional as F  # noqa: E402
from torch.onnx._internal import onnx_proto_utils  # noqa: E402
from transformers import T5Config, T5EncoderModel  # noqa: E402

MODELE, T5, SORTIE, LICENCE = (Path(a) for a in sys.argv[1:5])
COMMIT = "9bc9147"
APACHE_SHA256 = "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"
assert hashlib.sha256(LICENCE.read_bytes()).hexdigest() == APACHE_SHA256, f"{LICENCE} n'est pas le texte d'Apache-2.0"

N = 2047          # la longueur que le décodeur a toujours vue à l'entraînement
TETES, D, COUCHES = 8, 768, 18
LARGEUR = D // TETES

# LES TROIS IMPORTS DE LA RÉFÉRENCE QUI NE SERVENT PAS EN GÉNÉRATION, bouchés plutôt qu'installés :
# `st_moe_pytorch` ne sert que si use_moe=True (le modèle publié tourne sans), `jsonlines` qu'à
# l'entraînement, et `rearrange` n'est jamais appelé.
for nom, attributs in {"st_moe_pytorch": ("MoE", "SparseMoEBlock"), "jsonlines": ("open",), "einops": ("rearrange",)}.items():
    bouchon = types.ModuleType(nom)
    for a in attributs:
        setattr(bouchon, a, None)
    sys.modules[nom] = bouchon


def depuis_config(cls, nom, *a, **k):
    """La construction de référence charge FLAN-T5 puis l'écrase : la configuration suffit."""
    assert nom == "google/flan-t5-base", nom
    return cls(T5Config.from_json_file(str(T5 / "config.json")))


T5EncoderModel.from_pretrained = classmethod(depuis_config)
spec = importlib.util.spec_from_file_location("transformer_model", MODELE / "transformer_model.py")
tm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tm)
onnx_proto_utils._add_onnxscript_fn = lambda proto, opsets: proto


class Encodeur(torch.nn.Module):
    def __init__(self, enc):
        super().__init__()
        self.enc = enc

    def forward(self, input_ids, attention_mask):
        return self.enc(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state.float()


def tranches(couches, rang):
    """La tranche `rang` (0 = Q, 1 = K, 2 = V) de `in_proj` de l'attention croisée, couche par couche."""
    poids = torch.stack([c.multihead_attn.in_proj_weight.chunk(3)[rang].detach().clone() for c in couches])
    biais = torch.stack([c.multihead_attn.in_proj_bias.chunk(3)[rang].detach().clone() for c in couches])
    return poids, biais


class Croisee(torch.nn.Module):
    """Les clés et valeurs de l'attention croisée : la mémoire ne change pas d'un pas à l'autre."""

    def __init__(self, m):
        super().__init__()
        for nom, rang in (("K", 1), ("V", 2)):
            w, b = tranches(m.decoder.layers, rang)
            self.register_buffer(f"w{nom}", w)
            self.register_buffer(f"b{nom}", b)

    def forward(self, memoire):
        x = memoire[0].to(self.wK.dtype)
        return ((torch.matmul(x, self.wK.transpose(1, 2)) + self.bK[:, None, :]).float(),
                (torch.matmul(x, self.wV.transpose(1, 2)) + self.bV[:, None, :]).float())


class Pas(torch.nn.Module):
    """Une position du décodeur, dans la disposition de l'entraînement (n = 2047), depuis les clés et valeurs
    gardées. Le calcul est celui de `TransformerDecoderLayer` (normes après, ReLU), ligne pour ligne."""

    def __init__(self, m):
        super().__init__()
        self.input_emb, self.projection = m.input_emb, m.projection
        self.couches, self.norme = m.decoder.layers, m.decoder.norm
        # `PositionalEncoding` ajoute pe[:taille du lot] : au lot 1, le même pe[0] à toutes les positions.
        self.register_buffer("pe0", m.pos_encoder.pe[0, 0].detach().clone())
        w, b = tranches(self.couches, 0)
        self.register_buffer("wQ", w)
        self.register_buffer("bQ", b)
        self.echelle = math.sqrt(D)

    def forward(self, jeton, position, debut, cacheK, cacheV, croiseeK, croiseeV):
        t = self.pe0.dtype
        cacheK, cacheV, croiseeK, croiseeV = (x.to(t) for x in (cacheK, cacheV, croiseeK, croiseeV))
        x = self.input_emb(jeton) * self.echelle + self.pe0                     # [1, 768]
        lignes_t = position * TETES + torch.arange(TETES)                       # les lignes de la position
        lignes = debut * TETES + torch.arange((cacheK.shape[1] + 1) * TETES)    # celles des clés, elle comprise
        depart = torch.div(lignes_t, N, rounding_mode="floor") * N              # le début de leur pseudo-tête
        permis = (lignes[None, :] >= depart[:, None]) & (lignes[None, :] <= lignes_t[:, None])
        ks, vs = [], []
        for i, c in enumerate(self.couches):
            q, k, v = c.self_attn.to_qkv(x).chunk(3, dim=-1)
            K = torch.cat([cacheK[i], k], 0).reshape(-1, LARGEUR)
            V = torch.cat([cacheV[i], v], 0).reshape(-1, LARGEUR)
            s = torch.matmul(q.reshape(TETES, LARGEUR) * (1.0 / math.sqrt(LARGEUR)), K.t())
            s = s.masked_fill(~permis, float("-inf"))
            x = c.norm1(x + c.self_attn.to_out(torch.matmul(torch.softmax(s, -1), V).reshape(1, D)))
            # L'attention croisée, têtes standard (transposées) : celle de `nn.MultiheadAttention`.
            q2 = F.linear(x, self.wQ[i], self.bQ[i]).reshape(TETES, 1, LARGEUR)
            Kc = croiseeK[i].reshape(-1, TETES, LARGEUR).transpose(0, 1)
            Vc = croiseeV[i].reshape(-1, TETES, LARGEUR).transpose(0, 1)
            s2 = torch.matmul(q2 * (1.0 / math.sqrt(LARGEUR)), Kc.transpose(1, 2))
            o2 = torch.matmul(torch.softmax(s2, -1), Vc).reshape(1, D)
            x = c.norm2(x + F.linear(o2, c.multihead_attn.out_proj.weight, c.multihead_attn.out_proj.bias))
            x = c.norm3(x + c.linear2(F.relu(c.linear1(x))))
            ks.append(k[0])
            vs.append(v[0])
        return self.projection(self.norme(x))[0].float(), torch.stack(ks).float(), torch.stack(vs).float()


def exporter(module, args, chemin, entrees, sorties, axes, plier):
    with torch.inference_mode():
        torch.onnx.export(module, args, str(chemin), input_names=entrees, output_names=sorties,
                          dynamic_axes=axes, opset_version=17, do_constant_folding=plier, dynamo=False)
    print(f"écrit {chemin} : {chemin.stat().st_size} octets", flush=True)


def vocabulaire():
    """La table des jetons REMI, rangée par identifiant, et les paramètres miditok qui la reconstruisent."""
    r = pickle.load(open(MODELE / "vocab_remi.pkl", "rb"))
    jetons = [None] * len(r.vocab)
    for t, i in r.vocab.items():
        jetons[i] = t
    assert None not in jetons and len(jetons) == 524, len(jetons)
    params = SORTIE / "params-miditok.json"
    r.save_params(params)
    miditok = json.load(open(params, encoding="utf-8"))
    params.unlink()
    return {"source": f"amaai-lab/text2midi, vocab_remi.pkl, commit {COMMIT}", "jetons": jetons, "miditok": miditok}


LISEZMOI = """---
license: apache-2.0
base_model: amaai-lab/text2midi
library_name: onnxruntime
---

# text2midi — export ONNX {precision}, régime de l'entraînement (pour Attic)

Export ONNX du modèle [amaai-lab/text2midi](https://huggingface.co/amaai-lab/text2midi), commit `{commit}`,
pour le nœud « Composer un MIDI » d'[Attic](https://github.com/FabienCouprie/attic). Engendré par
`scripts/export-text2midi.py` du dépôt d'Attic, qui documente l'export, le régime de calcul et la fidélité mesurée.

| Fichier | Rôle |
|---|---|
| `encodeur.onnx` | encodeur T5-base : `input_ids`, `attention_mask` int64 [1, m] → `memoire` float32 [1, m, 768] |
| `croisee.onnx` | clés et valeurs de l'attention croisée : `memoire` → `croiseeK`, `croiseeV` float32 [18, m, 768] |
| `pas.onnx` | une position du décodeur : `jeton`, `position`, `debut` int64 [1], `cacheK`, `cacheV` float32 [18, W, 768], `croiseeK`, `croiseeV` → `logits` float32 [524], `k`, `v` float32 [18, 768] |
| `vocab_remi.json` | les 524 jetons REMI (miditok 3.0.3), rangés par identifiant, et la configuration du tokeniseur |
| `spiece.model` | le tokeniseur SentencePiece de google/flan-t5-base (Apache-2.0) |
| `LICENSE` | le texte de la licence Apache-2.0, sous laquelle tous ces fichiers sont rediffusés |

Calcul : {calcul}

## Régime de calcul

Le décodeur a appris sur des suites complétées à 2048 jetons, et son auto-attention découpe ses têtes sans
transposition : ce que voit une position dépend de la longueur de la suite. Ces graphes reproduisent la
disposition de l'entraînement (2047 positions), où l'état d'une position ne change plus quand la suite
grandit ; chaque pas ne calcule que la sienne, depuis les clés et valeurs gardées des précédentes. Une
suite compte au plus 2047 jetons.

## Provenance et licence

Poids et vocabulaire : Keshav Bhandari, Abhinaba Roy, Kyra Wang, Geeta Puri, Simon Colton, Dorien
Herremans, « Text2midi: Generating Symbolic Music from Captions », AAAI 2025, publiés sous Apache-2.0.
Le modèle a appris sur MidiCaps (MIDI du Lakh MIDI Dataset en CC-BY 4.0, légendes en CC BY-SA 4.0) et
sur SymphonyNet, dont la licence des données n'est pas écrite.

L'encodeur n'est pas FLAN-T5 : le code de référence réinitialise ses poids (xavier) après les avoir
chargés, et le fichier publié le confirme. Il n'en garde que la configuration et les normalisations.
Aucune position n'est encodée : la référence ajoute le même vecteur à toutes.
"""


def ecrire_dossier(nom, model, f16, vocab):
    dossier = SORTIE / nom
    dossier.mkdir(parents=True, exist_ok=True)
    ids = torch.tensor([[363, 7, 3, 9, 1295, 2, 17, 5, 8, 21, 4, 1]], dtype=torch.long)
    memoire = torch.zeros(1, ids.shape[1], D)
    W = 5
    croisee = Croisee(model).eval()
    with torch.inference_mode():
        cK, cV = croisee(memoire)
    pas = (torch.tensor([7]), torch.tensor([W]), torch.tensor([0]), torch.zeros(COUCHES, W, D), torch.zeros(COUCHES, W, D), cK, cV)
    exporter(Encodeur(model.encoder), (ids, torch.ones_like(ids)), dossier / "encodeur.onnx", ["input_ids", "attention_mask"],
             ["memoire"], {"input_ids": {1: "m"}, "attention_mask": {1: "m"}, "memoire": {1: "m"}}, True)
    exporter(croisee, (memoire,), dossier / "croisee.onnx", ["memoire"], ["croiseeK", "croiseeV"],
             {"memoire": {1: "m"}, "croiseeK": {1: "m"}, "croiseeV": {1: "m"}}, not f16)
    exporter(Pas(model).eval(), pas, dossier / "pas.onnx", ["jeton", "position", "debut", "cacheK", "cacheV", "croiseeK", "croiseeV"],
             ["logits", "k", "v"], {"cacheK": {1: "W"}, "cacheV": {1: "W"}, "croiseeK": {1: "m"}, "croiseeV": {1: "m"}}, not f16)
    json.dump(vocab, open(dossier / "vocab_remi.json", "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
    shutil.copyfile(T5 / "spiece.model", dossier / "spiece.model")
    shutil.copyfile(LICENCE, dossier / "LICENSE")
    calcul = ("float16 (entrées et sorties en float32), sur la carte graphique seulement ; au processeur, le "
              "float16 est vingt fois plus lent que le float32." if f16 else "float32, sur la carte graphique ou au processeur.")
    with open(dossier / "README.md", "w", encoding="utf-8", newline="\n") as f:
        f.write(LISEZMOI.format(precision="float16" if f16 else "float32", commit=COMMIT, calcul=calcul))


SORTIE.mkdir(parents=True, exist_ok=True)
model = tm.Transformer(524, D, TETES, 2048, COUCHES, 1024, False, 8, device="cpu")
etat = torch.load(MODELE / "pytorch_model.bin", map_location="cpu", weights_only=True)
print("chargement :", model.load_state_dict(etat), flush=True)
model.eval()
vocab = vocabulaire()
ecrire_dossier("text2midi-v2", model, False, vocab)
ecrire_dossier("text2midi-v2-fp16", copy.deepcopy(model).half(), True, vocab)
