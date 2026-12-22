// plugins/midigenai.ts — Trois composants pour prolonger, accompagner et réécrire un MIDI.
//
// Chacun reçoit un fichier MIDI sur son entrée « MIDI », rend le fichier transformé sur sa sortie
// « MIDI », et s'appuie sur le modèle midigenai v5 (MIT, 113 millions de paramètres, paquet ONNX
// int8 de 114,6 Mo). La boucle et le tokeniseur viennent des modules web de l'auteur, repris sous
// licence MIT dans `audio/midigenai/` ; seul le graphe ONNX tourne dans son processus de calcul, par
// le pont `midigenai:*`. Les trois tâches, et la mise des notes écrites dans le morceau reçu, sont
// dans `audio/midigenai/taches.ts`.
//
// LE MORCEAU EST EXAMINÉ AVANT D'OUVRIR LE MODÈLE : un fichier abîmé, vide ou trop court se refuse tout
// de suite, en clair, et non après un téléchargement de 78 Mo.
import type { ContexteAudio, FicheAudio } from "../audio/types-domaine";
import { RefusDeTour } from "../audio/boucle-midi-assemblage";
import { ouvrirMidigenai, type PontMidigenai } from "../audio/midigenai/client";
import type { Tirage } from "../audio/midigenai/generator.mjs";
import type { Partition } from "../audio/midigenai/midi.mjs";
import { examinerMidi, mesuresInconnues, type MorceauRecu } from "../audio/midigenai/morceau";
import { ecrireLAccompagnement, ecrireLaSuite, ecrireLInsertion } from "../audio/midigenai/taches";
import { planInfill, prepareWindow, type Midigen } from "../audio/midigenai/tasks.mjs";
import { ErreurAnnulation, estAnnulation } from "../core/annulation";
import { resoudreGraine } from "../core/hasard";
import { langueCourante, traduire } from "../i18n";
import { couperAuSignal } from "./arret-des-travaux";
import { fiche, lecteurDe, reglagePartage, type ContexteQuiDeclare } from "./fiche";
import { avecDoc } from "./notices";
import { annoncerModele } from "./message-modele";
import { messageEchecPont } from "./pont-electron";
import {
  NOTICE_ACCOMPAGNER_MIDIGENAI, NOTICE_ACCOMPAGNER_MIDIGENAI_EN,
  NOTICE_CONTINUER_MIDIGENAI, NOTICE_CONTINUER_MIDIGENAI_EN,
  NOTICE_INSERER_MIDIGENAI, NOTICE_INSERER_MIDIGENAI_EN,
} from "./midigenai-notices";

const en = () => langueCourante() === "en";
const CANAL = "midigenai:ouvrir";

const INSTRUMENTS = [
  { id: "", fr: "Automatique", en: "Automatic" },
  { id: "Piano", fr: "Piano", en: "Piano" },
  { id: "Bass", fr: "Basse", en: "Bass" },
  { id: "Guitar", fr: "Guitare", en: "Guitar" },
  { id: "Strings", fr: "Cordes", en: "Strings" },
  { id: "Ensemble", fr: "Ensemble", en: "Ensemble" },
  { id: "Brass", fr: "Cuivres", en: "Brass" },
  { id: "Reed", fr: "Anches", en: "Reed" },
  { id: "Pipe", fr: "Flûtes", en: "Flutes" },
  { id: "SynthLead", fr: "Synthé solo", en: "Synth lead" },
  { id: "SynthPad", fr: "Nappe de synthé", en: "Synth pad" },
  { id: "Organ", fr: "Orgue", en: "Organ" },
  { id: "Drums", fr: "Batterie", en: "Drums" },
  { id: "Percussive", fr: "Percussions", en: "Percussion" },
] as const;

const parametreTemperature = (defaut: number) => reglagePartage({
  nom: "Température", nomEn: "Temperature", type: "curseur" as const,
  plage: [0.1, 2], pas: 0.05, defaut,
  doc: "L'écart au choix préféré du modèle : basse, il prend ce qu'il préfère ; haute, il s'en écarte.",
  docEn: "The departure from the model's preferred choice: low, it takes what it prefers; high, it strays from it.",
});

const parametreTopK = () => reglagePartage({
  nom: "Top-k", nomEn: "Top-k", type: "curseur" as const,
  plage: [1, 200], pas: 1, defaut: 50,
  doc: "Le nombre de choix les plus probables entre lesquels le tirage se fait à chaque jeton ; à 1, le modèle prend toujours le plus probable.",
  docEn: "The number of most probable choices the draw is made among at each token; at 1, the model always takes the most probable one.",
});

const parametreGraine = () => reglagePartage({
  nom: "Graine", nomEn: "Seed", type: "curseur" as const, graine: true,
  plage: [0, 999999], pas: 1, defaut: 0,
  doc: "Fixe le tirage. À zéro, une graine est tirée à chaque exécution, et le message donne laquelle.",
  docEn: "Fixes the draw. At zero, a seed is drawn at each run, and the message gives which one.",
});

function pontMidigenai(): PontMidigenai | null {
  const p = typeof window !== "undefined" ? window.api : undefined;
  if (!p) return null;
  for (const nom of ["midigenaiOuvrir", "midigenaiDemarrer", "midigenaiPas", "midigenaiLiberer"] as const) {
    if (typeof p[nom] !== "function") return null;
  }
  return p;
}

const echec = (message: string) => ({ valeurs: [null], erreur: true, message });

async function octetsDuMidi(entree: unknown): Promise<Uint8Array | null> {
  if (entree instanceof Blob) return new Uint8Array(await entree.arrayBuffer());
  if (entree instanceof Uint8Array) return entree;
  if (entree instanceof ArrayBuffer) return new Uint8Array(entree);
  return null;
}

const fichierMidi = (octets: Uint8Array, nom: string) =>
  new File([new Uint8Array(octets) as unknown as BlobPart], nom, { type: "audio/midi" });

function secondes(ms: number): string {
  const s = (ms / 1000).toFixed(1);
  return en() ? `${s} s` : `${s.replace(".", ",")} s`;
}

/** Les refus que les modules de l'auteur lèvent en anglais, dans les mots du nœud. */
function refusLisible(err: unknown): string | null {
  const nom = (err as { name?: unknown } | null)?.name;
  if (nom === "PassageTropDense") {
    return en()
      ? "This passage holds too many notes for the model: shorten it, or thin out its tracks."
      : "Ce passage porte trop de notes pour le modèle : le raccourcir, ou alléger ses pistes.";
  }
  if (nom === "TrackChoiceError") {
    return en()
      ? "No note begins and ends within the kept bars: raise « Bars »."
      : "Aucune note ne commence et ne finit dans les mesures retenues : augmenter « Mesures ».";
  }
  if (nom === "InfillError") {
    return en()
      ? "The bars around the passage are empty: the model has nothing to go by."
      : "Les mesures autour du passage sont vides : le modèle n'a rien sur quoi s'appuyer.";
  }
  return null;
}

/** Le refus d'un passage dont le modèle ne connaît pas la mesure, ou `null`. */
function refusDeMesure(mg: Midigen, passage: Partition): string | null {
  const noms = mesuresInconnues(mg, passage);
  if (noms.length === 0) return null;
  return en()
    ? `The model does not know the time signature ${noms.join(", ")} of this passage.`
    : `Le modèle ne connaît pas la mesure ${noms.join(", ")} de ce passage.`;
}

const sansNote = () => (en() ? "The model added no note." : "Le modèle n'a ajouté aucune note.");

/** Ce qu'une tâche a rendu : le fichier, et ce que le message en dit. */
interface Rendu { midi: Uint8Array; faits: string[] }

/**
 * Le chemin commun des trois composants : le pont, le morceau, le modèle, la tâche, le message.
 *
 * `verifier` dit ce que le morceau ne permet pas, AVANT que le modèle ne s'ouvre. Un fichier abîmé lève :
 * l'exécuteur sait le dire (`MidiIllisible`).
 */
async function ecrire<N extends string>(
  ctx: ContexteQuiDeclare<N, "Température" | "Top-k" | "Graine">,
  noeud: { nomDeFichier: string; temperature: number; annoncer: () => Promise<void> },
  verifier: (morceau: MorceauRecu) => string | null,
  tache: (mg: Midigen, octets: Uint8Array, tirage: Tirage) => Promise<Rendu | string>,
) {
  const lu = lecteurDe<"Température" | "Top-k" | "Graine">(ctx as ContexteAudio);
  const pont = pontMidigenai();
  if (!pont) return echec(traduire("msg.n_cessite_electron"));
  const octets = await octetsDuMidi(lu.entree(0));
  if (!octets || octets.length === 0) return echec(en() ? "No MIDI received." : "Aucun MIDI reçu.");
  let morceau: MorceauRecu;
  try {
    morceau = examinerMidi(octets);
  } catch (e) {
    if (!(e instanceof RefusDeTour)) throw e;
    return echec(en() ? "This MIDI file counts its time in SMPTE frames, which is not read." : "Ce fichier MIDI compte son temps en images SMPTE, qui ne se lisent pas.");
  }
  if (morceau.notes === 0) return echec(en() ? "The MIDI file holds no note." : "Le fichier MIDI ne porte aucune note.");
  const refus = verifier(morceau);
  if (refus) return echec(refus);
  const graine = resoudreGraine(lu.paramNombre("Graine", 0));

  await noeud.annoncer();
  const debut = performance.now();
  try {
    const pret = await couperAuSignal(lu.signal, () => ouvrirMidigenai(pont));
    const rendu = await couperAuSignal(lu.signal, () => tache(pret.mg, octets, {
      temperature: Math.max(0.1, lu.paramNombre("Température", noeud.temperature)),
      topK: Math.round(Math.min(200, Math.max(1, lu.paramNombre("Top-k", 50)))),
      seed: graine,
      signal: lu.signal,
      onToken: (_jeton, rang) => {
        if (rang > 0 && rang % 10 === 0) lu.onProgress?.(en() ? `midigenai: ${rang} tokens…` : `midigenai : ${rang} jetons…`);
      },
    }));
    if (typeof rendu === "string") return echec(rendu);
    return {
      valeurs: [fichierMidi(rendu.midi, noeud.nomDeFichier)],
      message: [
        `${pret.paquet} · ${pret.fournisseur}`, ...rendu.faits,
        en() ? `seed ${graine}` : `graine ${graine}`, secondes(performance.now() - debut),
      ].join(" · "),
    };
  } catch (err) {
    if (estAnnulation(err)) throw err;
    if (lu.signal?.aborted) throw new ErreurAnnulation();
    return echec(refusLisible(err) ?? messageEchecPont(err, CANAL));
  }
}

export const fiches = ([
  fiche({
    id: "continuer-midi-midigenai",
    nom: "Continuer un MIDI (midigenai)", nomEn: "Continue a MIDI (midigenai)",
    nomDicte: "continuer le morceau", nomDicteEn: "continue the piece",
    univers: "Entrées", famille: "Gen AI midi (midigenai)",
    resume: "Prolonge un morceau MIDI reçu par une suite écrite avec midigenai.",
    resumeEn: "Extends a received MIDI piece with a continuation written by midigenai.",
    notice: NOTICE_CONTINUER_MIDIGENAI,
    noticeEn: NOTICE_CONTINUER_MIDIGENAI_EN,
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Longueur", nomEn: "Length", type: "curseur", plage: [32, 2048], pas: 32, defaut: 512,
        unite: "jetons", uniteEn: "tokens",
        doc: "Le nombre maximal de jetons écrits au-delà du morceau reçu ; la génération peut s'arrêter plus tôt.",
        docEn: "The maximum number of tokens written past the received piece; generation may stop earlier." },
      parametreTemperature(1.2),
      parametreTopK(),
      parametreGraine(),
    ],
    executer: (ctx) => ecrire(ctx, {
      nomDeFichier: "suite-midigenai.mid", temperature: 1.2,
      annoncer: () => annoncerModele(ctx, "continuer-midi-midigenai",
        en() ? "Generating the continuation with midigenai…" : "Génération de la suite par midigenai…"),
    }, () => null, async (mg, octets, tirage) => {
      const maxNewTokens = Math.round(Math.min(2048, Math.max(32, ctx.paramNombre("Longueur", 512))) / 32) * 32;
      const r = await ecrireLaSuite(mg, octets, { ...tirage, maxNewTokens });
      if (r.notes === 0) return sansNote();
      const inconnues = mesuresInconnues(mg, r.lu).join(", ");
      return {
        midi: r.midi,
        faits: [
          en() ? `${r.jetons} tokens` : `${r.jetons} jetons`,
          ...(r.mesure > 1
            ? [en() ? `long piece: the model read its end, from bar ${r.mesure} of ${r.mesures}` : `morceau long : le modèle en a lu la fin, depuis la mesure ${r.mesure} sur ${r.mesures}`]
            : []),
          ...(inconnues ? [en() ? `time signature unknown to the model: ${inconnues}` : `mesure inconnue du modèle : ${inconnues}`] : []),
          en() ? `${r.notes} notes added` : `${r.notes} notes ajoutées`,
          `${Math.round(r.bpm * 100) / 100} BPM`,
        ],
      };
    }),
  }),

  fiche({
    id: "accompagner-midi-midigenai",
    nom: "Accompagner un MIDI (midigenai)", nomEn: "Accompany a MIDI (midigenai)",
    nomDicte: "accompagner le morceau", nomDicteEn: "accompany the piece",
    univers: "Entrées", famille: "Gen AI midi (midigenai)",
    resume: "Ajoute une partie d'accompagnement aux premières mesures d'un morceau MIDI avec midigenai.",
    resumeEn: "Adds an accompaniment part to the first bars of a MIDI piece with midigenai.",
    notice: NOTICE_ACCOMPAGNER_MIDIGENAI,
    noticeEn: NOTICE_ACCOMPAGNER_MIDIGENAI_EN,
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Instrument", nomEn: "Instrument", type: "choix",
        options: INSTRUMENTS.map((i) => i.fr), optionsEn: INSTRUMENTS.map((i) => i.en),
        optionIds: INSTRUMENTS.map((i) => i.id), defaut: INSTRUMENTS[0].fr, defautEn: INSTRUMENTS[0].en,
        doc: "La famille d'instruments de la partie ajoutée ; « Automatique » laisse le modèle ajouter les instruments que le morceau appelle.",
        docEn: "The instrument family of the added part; « Automatic » lets the model add the instruments the piece calls for." },
      { nom: "Mesures", nomEn: "Bars", type: "curseur", plage: [1, 32], pas: 1, defaut: 8,
        unite: "mesures", uniteEn: "bars",
        doc: "Le nombre de mesures à accompagner à partir de la première ; borné à la longueur du fichier.",
        docEn: "The number of bars to accompany from the first one; bounded by the length of the file." },
      parametreTemperature(1.0),
      parametreTopK(),
      parametreGraine(),
    ],
    executer: (ctx) => ecrire(ctx, {
      nomDeFichier: "accompagnement-midigenai.mid", temperature: 1.0,
      annoncer: () => annoncerModele(ctx, "accompagner-midi-midigenai",
        en() ? "Writing the accompaniment with midigenai…" : "Écriture de l'accompagnement par midigenai…"),
    }, () => null, async (mg, octets, tirage) => {
      const choisi = INSTRUMENTS.find((i) => i.id === ctx.paramTexte("Instrument", "")) ?? INSTRUMENTS[0];
      const mesures = Math.round(Math.min(32, Math.max(1, ctx.paramNombre("Mesures", 8))));
      const refus = refusDeMesure(mg, prepareWindow(octets, mesures).window);
      if (refus) return refus;
      const r = await ecrireLAccompagnement(mg, octets, { ...tirage, mesures, instrument: choisi.id || null });
      if (r.notes === 0) return sansNote();
      return {
        midi: r.midi,
        faits: [
          en() ? `${r.mesures} bars` : `${r.mesures} mesures`,
          ...(r.lues < r.jouees ? [en() ? `the model read ${r.lues} of the ${r.jouees} tracks` : `le modèle a lu ${r.lues} des ${r.jouees} pistes`] : []),
          en() ? `${r.notes} notes added` : `${r.notes} notes ajoutées`,
          en() ? `instrument: ${choisi.en}` : `instrument : ${choisi.fr}`,
        ],
      };
    }),
  }),

  fiche({
    id: "inserer-midi-midigenai",
    nom: "Insérer dans un MIDI (midigenai)", nomEn: "Insert into a MIDI (midigenai)",
    nomDicte: "réécrire des mesures", nomDicteEn: "rewrite bars",
    univers: "Entrées", famille: "Gen AI midi (midigenai)",
    resume: "Remplace quelques mesures d'un morceau MIDI par une version neuve écrite avec midigenai.",
    resumeEn: "Replaces a few bars of a MIDI piece with a new version written by midigenai.",
    notice: NOTICE_INSERER_MIDIGENAI,
    noticeEn: NOTICE_INSERER_MIDIGENAI_EN,
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Début", nomEn: "Start", type: "curseur", plage: [2, 512], pas: 1, defaut: 2,
        unite: "mesure", uniteEn: "bar",
        doc: "Le numéro de la première mesure réécrite, à partir de 1 ; la première et la dernière mesure du fichier restent intactes.",
        docEn: "The number of the first rewritten bar, counting from 1; the first and last bars of the file remain untouched." },
      { nom: "Mesures réécrites", nomEn: "Rewritten bars", type: "curseur", plage: [1, 4], pas: 1, defaut: 2,
        unite: "mesures", uniteEn: "bars",
        doc: "Le nombre de mesures remplacées, de 1 à 4.",
        docEn: "The number of replaced bars, from 1 to 4." },
      parametreTemperature(1.0),
      parametreTopK(),
      parametreGraine(),
    ],
    executer: (ctx) => {
      const debut = Math.round(Math.min(512, Math.max(2, ctx.paramNombre("Début", 2))));
      const bars = Math.round(Math.min(4, Math.max(1, ctx.paramNombre("Mesures réécrites", 2))));
      return ecrire(ctx, {
        nomDeFichier: "insertion-midigenai.mid", temperature: 1.0,
        annoncer: () => annoncerModele(ctx, "inserer-midi-midigenai",
          en() ? "Rewriting the bars with midigenai…" : "Réécriture des mesures par midigenai…"),
      }, ({ mesures }) => {
        if (mesures < bars + 2) {
          return en()
            ? `The piece has ${mesures} bar(s); rewriting ${bars} takes at least ${bars + 2}, since the first and last stay untouched.`
            : `Le morceau compte ${mesures} mesure(s) ; en réécrire ${bars} en demande au moins ${bars + 2}, la première et la dernière restant intactes.`;
        }
        if (debut > mesures - bars) {
          return en()
            ? `The piece has ${mesures} bars: « Start » goes from 2 to ${mesures - bars} to rewrite ${bars}.`
            : `Le morceau compte ${mesures} mesures : « Début » va de 2 à ${mesures - bars} pour en réécrire ${bars}.`;
        }
        return null;
      }, async (mg, octets, tirage) => {
        const refus = refusDeMesure(mg, planInfill(octets, debut - 1, bars).window());
        if (refus) return refus;
        const r = await ecrireLInsertion(mg, octets, { ...tirage, debut: debut - 1, mesures: bars });
        return {
          midi: r.midi,
          faits: [
            en() ? `bar ${debut}` : `mesure ${debut}`,
            en() ? `${bars} bars rewritten` : `${bars} mesures réécrites`,
            en() ? `${r.notes} notes written` : `${r.notes} notes écrites`,
          ],
        };
      });
    },
  }),
] as FicheAudio[]).map(avecDoc);
