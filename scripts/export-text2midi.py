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
# CE QUI EST ÉCRIT : deux dossiers, un par précision (décision D4 du 2026-12-05, « fp32 ou fp16 au
# choix »), chacun complet pour que l'on n'en télécharge qu'un :
#   <sortie>/text2midi/       encodeur.onnx, decodeur.onnx en float32 (439 + 464 Mo), carte ou processeur
#   <sortie>/text2midi-fp16/  les mêmes, calcul en float16 (220 + 232 Mo), carte seulement
# et dans chacun `vocab_remi.json` (la table des 524 jetons REMI, lisible sans miditok), `spiece.model`,
# `LICENSE` et un `README.md`. Les deux graphes prennent et rendent du float32 dans les deux précisions : les
# entrées et sorties float16 d'onnxruntime-node avaient échoué au lot 0.
#
#   encodeur  input_ids int64 [1, m], attention_mask int64 [1, m]  ->  memoire float32 [1, m, 768]
#   decodeur  jetons int64 [1, n] (BOS = 1 en tête), memoire       ->  logits float32 [1, 524]
#
# Le décodeur ne rend que les logits de la DERNIÈRE position : c'est tout ce que lit la boucle de
# génération, et le modèle publié n'admet aucun cache (voir plus bas). Chaque pas repasse donc la suite
# entière ; la mémoire de l'encodeur, elle, se calcule une fois (la référence la recalcule à chaque pas,
# pour la même valeur).
#
# LE CALCUL EST CELUI DE LA RÉFÉRENCE, DÉFAUTS COMPRIS, et ils sont trois. L'encodeur est aléatoire
# (xavier, cf. plus haut). `PositionalEncoding` indexe le lot (`pe[:x.size(0)]`) : chaque jeton reçoit
# la même position 0. Et l'auto-attention découpe ses têtes par `.view(b, 8, n, -1)` sans transposition,
# ce qui mêle les positions : les états passés changent à chaque jeton, d'où l'absence de cache. Les
# corriger changerait le modèle que les poids ont appris.
#
# FIDÉLITÉ, MESURÉE le 2026-12-05 avec onnxruntime-node 1.29 contre le code de référence intact (torch
# 2.5.1, processeur), sur deux consignes (76 et 27 jetons de texte) et des suites de 1 à 2000 jetons :
#   float32, processeur et DirectML : mémoire à 8e-7 près, logits à 1,6e-5 près, argmax toujours égal,
#     lois de tirage à 0,9 à 2,4e-6 près en variation totale ; deux générations de 300 jetons
#     (gloutonne, et tirée avec les mêmes uniformes) identiques jeton pour jeton.
#   float16, DirectML : mémoire à 2,6e-3 près, logits à 3,2e-2 près, argmax toujours égal, lois de
#     tirage à 3,4e-3 près en variation totale. La loi est la même, la suite ne l'est plus : avec les
#     mêmes uniformes, la génération tirée diverge au pas 10, la gloutonne au pas 30, sur deux logits
#     de tête à 2e-3 l'un de l'autre. L'encodeur float32 devant le décodeur float16 n'y change rien
#     (variation totale 4,3e-3 au plus) : le paquet float16 est float16 de bout en bout.
#
# RETOUCHES, SANS EFFET SUR LE CALCUL :
# - `precompute_freqs_cis` rend un tenseur vide : la référence la calcule à chaque passe sans s'en servir
#   (l'appel de la rotation est commenté), et elle produit un tenseur complexe que l'export ne sait pas
#   écrire ;
# - l'attention croisée (`nn.MultiheadAttention`) est réécrite à l'identique par `attention_croisee` :
#   celle de torch fige dans le graphe la longueur de la mémoire vue au traçage ;
# - en float16 seulement, `scaled_dot_product_attention` est réécrite par `sdpa_explicite` : sa
#   traduction ONNX pose le masque causal en float32, et onnxruntime refuse un graphe qui mêle les types ;
# - en float16 seulement, sans pliage des constantes : plié, chaque poids transposé sortait en float32
#   suivi d'un Cast (393 Mo au lieu de 232) ;
# - `_add_onnxscript_fn` de l'exporteur est rendue neutre : elle n'insère que des fonctions onnxscript
#   personnalisées, que ce modèle n'a pas, et exige pour cela le paquet `onnx`.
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
tm.precompute_freqs_cis = lambda **k: torch.zeros(0)
onnx_proto_utils._add_onnxscript_fn = lambda proto, opsets: proto


def attention_croisee(self, query, key, value, key_padding_mask=None, need_weights=True, attn_mask=None,
                      average_attn_weights=True, is_causal=False):
    """L'attention croisée du décodeur : projections, SDPA à l'échelle 1/√96, projection de sortie, en
    `reshape(b, -1, …)` qui laisse les deux longueurs libres. Seul le cas de la référence est pris."""
    assert key_padding_mask is None and attn_mask is None and not is_causal and self.batch_first
    assert self._qkv_same_embed_dim and self.bias_k is None and not self.add_zero_attn
    E, H = self.embed_dim, self.num_heads
    w_q, w_k, w_v = self.in_proj_weight.chunk(3)
    b_q, b_k, b_v = self.in_proj_bias.chunk(3)
    b = query.shape[0]

    def tetes(t):
        return t.reshape(b, -1, H, E // H).transpose(1, 2)

    o = F.scaled_dot_product_attention(tetes(F.linear(query, w_q, b_q)), tetes(F.linear(key, w_k, b_k)),
                                       tetes(F.linear(value, w_v, b_v)))
    return F.linear(o.transpose(1, 2).reshape(b, -1, E), self.out_proj.weight, self.out_proj.bias), None


torch.nn.MultiheadAttention.forward = attention_croisee
SDPA_TORCH = F.scaled_dot_product_attention


def sdpa_explicite(q, k, v, attn_mask=None, dropout_p=0.0, is_causal=False, scale=None):
    """L'attention à produit scalaire, en clair : q mis à l'échelle 1/√d avant le produit, masque
    triangulaire inférieur, softmax, produit par v. Pour l'export en float16 seulement."""
    assert attn_mask is None and dropout_p == 0.0 and scale is None
    s = torch.matmul(q * (1.0 / math.sqrt(q.shape[-1])), k.transpose(-2, -1))
    if is_causal:
        s = s.masked_fill(~torch.ones(q.shape[-2], k.shape[-2], dtype=torch.bool).tril(), float("-inf"))
    return torch.matmul(torch.softmax(s, dim=-1), v)


class Encodeur(torch.nn.Module):
    def __init__(self, enc):
        super().__init__()
        self.enc = enc

    def forward(self, input_ids, attention_mask):
        return self.enc(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state.float()


class Decodeur(torch.nn.Module):
    """Le corps de `Transformer.forward` sans l'encodeur, et la projection de la dernière position."""

    def __init__(self, m):
        super().__init__()
        self.input_emb, self.pos_encoder = m.input_emb, m.pos_encoder
        self.decoder, self.projection = m.decoder, m.projection
        self.echelle = math.sqrt(m.d_model)

    def forward(self, jetons, memoire):
        x = self.pos_encoder(self.input_emb(jetons) * self.echelle)
        h = self.decoder(x, memoire.to(self.projection.weight.dtype), memory_mask=None,
                         memory_key_padding_mask=None, tgt_is_causal=True, memory_is_causal=False)
        return self.projection(h[:, -1]).float()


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

# text2midi — export ONNX {precision} (pour Attic)

Export ONNX du modèle [amaai-lab/text2midi](https://huggingface.co/amaai-lab/text2midi), commit `{commit}`,
pour le nœud « Composer un MIDI » d'[Attic](https://github.com/FabienCouprie/attic). Engendré par
`scripts/export-text2midi.py` du dépôt d'Attic, qui documente l'export, ses retouches et la fidélité mesurée.

| Fichier | Rôle |
|---|---|
| `encodeur.onnx` | encodeur T5-base : `input_ids`, `attention_mask` int64 [1, m] → `memoire` float32 [1, m, 768] |
| `decodeur.onnx` | décodeur 18 couches : `jetons` int64 [1, n], `memoire` → `logits` float32 [1, 524] de la dernière position |
| `vocab_remi.json` | les 524 jetons REMI (miditok 3.0.3), rangés par identifiant, et la configuration du tokeniseur |
| `spiece.model` | le tokeniseur SentencePiece de google/flan-t5-base (Apache-2.0) |
| `LICENSE` | le texte de la licence Apache-2.0, sous laquelle tous ces fichiers sont rediffusés |

Calcul : {calcul}

## Provenance et licence

Poids et vocabulaire : Keshav Bhandari, Abhinaba Roy, Kyra Wang, Geeta Puri, Simon Colton, Dorien
Herremans, « Text2midi: Generating Symbolic Music from Captions », AAAI 2025, publiés sous Apache-2.0.
Le modèle a appris sur MidiCaps (MIDI du Lakh MIDI Dataset en CC-BY 4.0, légendes en CC BY-SA 4.0) et
sur SymphonyNet, dont la licence des données n'est pas écrite.

L'encodeur n'est pas FLAN-T5 : le code de référence réinitialise ses poids (xavier) après les avoir
chargés, et le fichier publié le confirme. Il n'en garde que la configuration et les normalisations.
L'export reproduit le calcul de référence, défauts compris : aucune position n'est encodée, et
l'auto-attention mêle les positions, ce qui interdit tout cache entre deux pas.
"""


def ecrire_dossier(nom, encodeur, decodeur, f16, vocab):
    dossier = SORTIE / nom
    dossier.mkdir(parents=True, exist_ok=True)
    ids = torch.tensor([[363, 7, 3, 9, 1295, 2, 17, 5, 8, 21, 4, 1]], dtype=torch.long)
    jetons = torch.tensor([[1, 4, 200, 189, 300, 5, 6]], dtype=torch.long)
    memoire = torch.zeros(1, ids.shape[1], 768)
    F.scaled_dot_product_attention = sdpa_explicite if f16 else SDPA_TORCH
    exporter(encodeur, (ids, torch.ones_like(ids)), dossier / "encodeur.onnx", ["input_ids", "attention_mask"],
             ["memoire"], {"input_ids": {1: "m"}, "attention_mask": {1: "m"}, "memoire": {1: "m"}}, True)
    exporter(decodeur, (jetons, memoire), dossier / "decodeur.onnx", ["jetons", "memoire"], ["logits"],
             {"jetons": {1: "n"}, "memoire": {1: "m"}}, not f16)
    json.dump(vocab, open(dossier / "vocab_remi.json", "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
    shutil.copyfile(T5 / "spiece.model", dossier / "spiece.model")
    shutil.copyfile(LICENCE, dossier / "LICENSE")
    calcul = ("float16 (entrées et sorties en float32), sur la carte graphique seulement ; au processeur, le "
              "float16 est dix fois plus lent que le float32." if f16 else "float32, sur la carte graphique ou au processeur.")
    with open(dossier / "README.md", "w", encoding="utf-8", newline="\n") as f:
        f.write(LISEZMOI.format(precision="float16" if f16 else "float32", commit=COMMIT, calcul=calcul))


SORTIE.mkdir(parents=True, exist_ok=True)
model = tm.Transformer(524, 768, 8, 2048, 18, 1024, False, 8, device="cpu")
etat = torch.load(MODELE / "pytorch_model.bin", map_location="cpu", weights_only=True)
print("chargement :", model.load_state_dict(etat), flush=True)
model.eval()
vocab = vocabulaire()
ecrire_dossier("text2midi", Encodeur(model.encoder), Decodeur(model), False, vocab)
moitie = copy.deepcopy(model).half()
ecrire_dossier("text2midi-fp16", Encodeur(moitie.encoder), Decodeur(moitie), True, vocab)
