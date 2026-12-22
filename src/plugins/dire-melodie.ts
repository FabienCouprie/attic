// plugins/dire-melodie.ts — Dire une mélodie : un texte dit d'une voix parlée, sur le rythme et la
// hauteur d'une séquence.
//
// Demande de Fabien du 2026-12-21 : l'inverse de « Une voix devient de la musique ». La mélodie vient
// de la musique, les mots viennent d'ailleurs. Ici restent les entrées, les réglages et le message ;
// la règle qui pose un texte sur une mélodie est dans `audio/parole-melodie/`, le modèle dans
// `workers/dire-melodie-worker.ts`.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { estSequence } from "../audio/sequence";
import { auRegistreDeLaVoix, notesADire, type CodeDeMelodie } from "../audio/parole-melodie/phrases";
import type { DemandeDire, ResultatDeParole } from "../audio/parole-melodie/moteur";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { baseModeleLivre } from "./base-modeles";
import { installerGardeWorker, terminerSurArret } from "./garde-worker";
import { annoncerModele } from "./message-modele";
import { NOTICE_DIRE_MELODIE, NOTICE_DIRE_MELODIE_EN } from "./dire-melodie-notices";

const en = () => langueCourante() === "en";

let ouvrier: Worker | null = null;
let compteur = 0;

function ouvrierPret(): Worker {
  if (!ouvrier) {
    ouvrier = new Worker(new URL("../workers/dire-melodie-worker.ts", import.meta.url), { type: "module" });
    installerGardeWorker(ouvrier, () => { ouvrier = null; });
  }
  return ouvrier;
}

const echec = (message: string) => ({ valeurs: [null], erreur: true, message });

function messageDeMelodie(code: CodeDeMelodie): string {
  switch (code) {
    case "sequence-vide": return en() ? "No sequence received." : "Aucune séquence reçue.";
    case "plusieurs-voix": return en()
      ? "The sequence carries several voices: keep only one."
      : "La séquence porte plusieurs voix : n'en garder qu'une.";
    case "notes-chevauchantes": return en()
      ? "The sequence carries notes that overlap: keep only one voice."
      : "La séquence porte des notes qui se chevauchent : n'en garder qu'une voix.";
    case "note-invalide": return en()
      ? "The sequence carries a note without a pitch or of zero duration."
      : "La séquence porte une note sans hauteur ou de durée nulle.";
  }
}

function messageDeTexte(r: Extract<ResultatDeParole, { ok: false }>): string {
  if (r.code === "texte-muet") {
    return en() ? "The text holds nothing to say." : "Le texte ne contient rien à dire.";
  }
  const s = r.secondes.toFixed(1);
  return en()
    ? `${r.syllabes} syllables for ${s} s of melody: eight per second at most.`
    : `${r.syllabes} syllabes pour ${s} s de mélodie : huit par seconde au plus.`;
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function bilan(r: Extract<ResultatDeParole, { ok: true }>, notes: number, octaves: number, repliees: number): string {
  const details = [
    pluriel(r.syllabes, en() ? "syllable" : "syllabe"),
    pluriel(notes, "note"),
    r.dites < r.phrases
      ? (en() ? `${r.dites} of ${r.phrases} phrases spoken` : `${r.dites} phrase${r.dites > 1 ? "s" : ""} dite${r.dites > 1 ? "s" : ""} sur ${r.phrases}`)
      : pluriel(r.phrases, "phrase"),
  ];
  if (octaves !== 0) details.push(`${octaves > 0 ? "+" : "−"}${pluriel(Math.abs(octaves), "octave")}`);
  if (repliees > 0) details.push(`${pluriel(repliees, "note")} ${en() ? "moved to the range of the voice" : repliees > 1 ? "ramenées au registre de la voix" : "ramenée au registre de la voix"}`);
  if (r.retard > 0.15) details.push(en() ? `up to ${r.retard.toFixed(2)} s behind` : `jusqu'à ${r.retard.toFixed(2).replace(".", ",")} s de retard`);
  return details.join(" · ");
}

export const fiches = ([
  fiche({
    id: "dire-melodie", nom: "Dire une mélodie", nomEn: "Speak a Melody",
    univers: "Entrées", famille: "Text to Speech",
    resume: "Dit un texte français d'une voix parlée qui suit le rythme et la hauteur d'une mélodie.",
    resumeEn: "Says a French text in a spoken voice that follows the rhythm and pitch of a melody.",
    notice: NOTICE_DIRE_MELODIE,
    noticeEn: NOTICE_DIRE_MELODIE_EN,
    entrees: [
      { nom: "Séquence", nomEn: "Sequence", type: "sequence" },
      { nom: "Texte", nomEn: "Text", type: "texte" },
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "mono" }],
    parametres: [
      { nom: "Rythme de la musique", nomEn: "Rhythm of the music", type: "curseur",
        plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "L'instant des syllabes : sur les notes à 100 %, au débit de la voix à 0 %, intermédiaire entre les deux.",
        docEn: "When the syllables fall: on the notes at 100%, at the pace of the voice at 0%, intermediate in between." },
      { nom: "Intervalles", nomEn: "Intervals", type: "curseur",
        plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "L'étendue de l'intonation : les intervalles de la mélodie à 100 %, resserrés autour de sa hauteur médiane en dessous, une seule hauteur à 0 %.",
        docEn: "The extent of the intonation: the intervals of the melody at 100%, narrowed around its median pitch below that, a single pitch at 0%." },
    ],
    async executer(ctx) {
      const sequence = ctx.entree(0);
      const melodie = estSequence(sequence) ? notesADire(sequence.notes) : "sequence-vide";
      if (typeof melodie === "string") return echec(messageDeMelodie(melodie));
      const texte = ctx.entree(1);
      if (typeof texte !== "string" || !texte.trim()) return echec(en() ? "No text received." : "Aucun texte reçu.");
      const rythme = Math.min(1, Math.max(0, ctx.paramNombre("Rythme de la musique", 100) / 100));
      const intervalles = Math.min(1, Math.max(0, ctx.paramNombre("Intervalles", 100) / 100));
      const { notes, octaves, repliees } = auRegistreDeLaVoix(melodie, intervalles);
      const duree = Math.max(estSequence(sequence) ? sequence.duree ?? 0 : 0, notes[notes.length - 1].fin);
      const libelles = { charger: traduire("progress.kokoro.load_model"), dire: traduire("progress.kokoro.chunk") };

      await annoncerModele(ctx, "dire-melodie", "");
      // LE WORKER SE PREND APRÈS L'ATTENTE : mort pendant elle, il n'aurait pas eu de demande à fermer.
      const w = ouvrierPret();
      return terminerSurArret(w, ctx.signal, () => new Promise((resolve) => {
        const requestId = `dire-melodie-${++compteur}`;
        const ecoute = (e: MessageEvent) => {
          const m = e.data as { requestId?: string; type: string; msg: string; frequence: number; resultat: ResultatDeParole };
          if (m.requestId !== requestId) return;
          if (m.type === "progress") { ctx.onProgress?.(m.msg); return; }
          w.removeEventListener("message", ecoute);
          if (m.type !== "done") { resolve(echec(traduire("msg.erreur_kokoro_var_0", m.msg))); return; }
          if (!m.resultat.ok) { resolve(echec(messageDeTexte(m.resultat))); return; }
          const { son } = m.resultat;
          const audio = new AudioBuffer({ numberOfChannels: 1, length: son.length, sampleRate: m.frequence });
          audio.getChannelData(0).set(son);
          resolve({ valeurs: [audio], message: bilan(m.resultat, notes.length, octaves, repliees) });
        };
        w.addEventListener("message", ecoute);
        w.postMessage({ requestId, notes, duree, texte, rythme, libelles, baseMiroir: baseModeleLivre("oonx") } satisfies DemandeDire);
      }));
    },
  }),
] as FicheAudio[]).map(avecDoc);
