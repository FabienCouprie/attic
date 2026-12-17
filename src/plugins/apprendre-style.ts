// plugins/apprendre-style.ts — Un style appris sur un corpus, que « Composer un MIDI » suit en composant.
//
// LA VOIE 1 DU CHANTIER text2midi, lancée par Fabien le 2026-12-05 (« oui lance lot 1 et la voie 1 »,
// puis « Lance le lot 2 ») : apprendre sur un corpus sans toucher au réseau. Le style est un modèle de
// suites (`audio/text2midi-style.ts`) compté sur les pièces écrites en jetons par l'encodeur de
// miditok refait (`audio/text2midi-encodage.ts`) ; « Composer un MIDI » l'ajoute aux logits à chaque
// pas. Mesuré sur les chorals de Bach, douze écartés de l'apprentissage : 1,276 bit par jeton pour le
// modèle seul, 1,103 avec un style d'ordre 8 et d'octave au poids 0,25.
//
// LE CALCUL TOURNE DANS LE FIL, pièce par pièce, et la page respire entre deux pièces (`Respiration`).
// Mesuré dans Electron le 2026-12-05, deux fois : 961 puis 989 ms pour les 360 chorals que « Lire un
// corpus » garde ; sur toute l'exécution du graphe (lecture, apprentissage, deux compositions), la plus
// longue image attendue 72 ms puis 100 ms, sur 5 879 et 6 612. Un worker n'apporterait que le transfert
// de cent mille contextes.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { estCorpus } from "../audio/corpus";
import { Respiration } from "../core/respirer";
import { ErreurAnnulation } from "../core/annulation";
import { ajouterAuStyle, jetonsDeSequence, mesureEcrite, nouveauStyle, ORDRE_DU_STYLE } from "../audio/text2midi-style";
import { NOTICE_APPRENDRE_STYLE, NOTICE_APPRENDRE_STYLE_EN } from "./apprendre-style-notice";

const en = () => langueCourante() === "en";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "apprendre-style", nom: "Apprendre un style", nomEn: "Learn a Style",
    univers: "Entrées", famille: "Gen AI midi (text2midi)",
    resume: "Apprend sur un corpus ce qui suit quoi dans l'écriture de ses morceaux, pour que « Composer un MIDI » compose dans ce style.",
    resumeEn: "Learns from a corpus what follows what in the writing of its pieces, so that « Compose a MIDI » composes in that style.",
    notice: NOTICE_APPRENDRE_STYLE,
    noticeEn: NOTICE_APPRENDRE_STYLE_EN,
    entrees: [{ nom: "Corpus", nomEn: "Corpus", type: "corpus", requis: true }],
    sorties: [
      { nom: "Style", nomEn: "Style", type: "style-appris" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
    ],
    parametres: [
      { nom: "Ordre", nomEn: "Order", type: "curseur", plage: [1, 12], pas: 1, defaut: ORDRE_DU_STYLE,
        doc: "La mémoire du style : à l'ordre n, il regarde les n − 1 symboles précédents pour dire lequel suit.",
        docEn: "The memory of the style: at order n, it looks at the n − 1 previous symbols to say which one follows." },
      { nom: "Octave", nomEn: "Octave", type: "case", plage: [0, 1], pas: 1, defaut: 1,
        doc: "Cochée, chaque note garde son octave, et le style tient le registre du corpus. Décochée, il n'apprend que les intervalles, qui valent dans tous les registres.",
        docEn: "Checked, every note keeps its octave, and the style holds the register of the corpus. Unchecked, it learns only the intervals, which hold in every register." },
    ],
    async executer(ctx) {
      const corpus = ctx.entree(0);
      if (!estCorpus(corpus) || corpus.pieces.length === 0) {
        return { valeurs: [null, null], erreur: true, message: en() ? "No corpus on the Corpus input." : "Aucun corpus sur l'entrée Corpus." };
      }
      // UN CORPUS EN COURS DE FABRICATION S'ATTEND, comme dans « Apprendre sur un corpus » : la boucle
      // qui le fabrique rejoue ce composant à chaque passe, et seule la dernière a toutes les pièces.
      if (corpus.enCours) {
        const k = `${corpus.enCours.piece}/${corpus.enCours.pieces}`;
        return { valeurs: [null, null], message: en() ? `corpus being made, piece ${k}: learning waits for the last one` : `corpus en fabrication, pièce ${k} : l'apprentissage attend la dernière` };
      }
      const ordre = Math.round(Math.min(12, Math.max(1, ctx.paramNombre("Ordre", ORDRE_DU_STYLE))));
      const octave = ctx.paramNombre("Octave", 1) !== 0;
      const style = nouveauStyle(ordre, octave);
      const mesures = new Map<string, number>();
      const ecartees: string[] = [];
      let sansMesure = 0;
      const souffle = new Respiration();
      for (const [i, p] of corpus.pieces.entries()) {
        if (ctx.signal?.aborted) throw new ErreurAnnulation();
        if (i % 20 === 0) ctx.onProgress?.(en() ? `Learning: piece ${i + 1} of ${corpus.pieces.length}` : `Apprentissage : pièce ${i + 1} sur ${corpus.pieces.length}`);
        if (!p.sequence.notes.some((n) => n.fin > n.debut)) { ecartees.push(`${p.source} · ${en() ? "no note" : "aucune note"}`); continue; }
        const mesure = mesureEcrite(p.metrique);
        try {
          ajouterAuStyle(style, jetonsDeSequence(p.sequence, { programme: 0, mesure: p.metrique }));
        } catch (e) {
          ecartees.push(`${p.source} · ${String((e as Error)?.message ?? e)}`);
          continue;
        }
        if (!p.metrique) sansMesure++;
        mesures.set(mesure, (mesures.get(mesure) ?? 0) + 1);
        await souffle.tour();
      }
      const contextes = style.tables.reduce((s, t) => s + t.size, 0);
      const rapport = [
        `${style.suites} ${en() ? "pieces learned" : "pièces apprises"} · ${ecartees.length} ${en() ? "left out" : "écartées"} · ${style.jetons} ${en() ? "tokens" : "jetons"}`,
        `${en() ? "order" : "ordre"} ${ordre} · ${octave ? (en() ? "with octave" : "avec l'octave") : (en() ? "intervals only" : "intervalles seuls")} · ${style.symboles.length} ${en() ? "symbols" : "symboles"} · ${contextes} ${en() ? "contexts" : "contextes"}`,
        `${en() ? "time signatures" : "mesures"} : ${[...mesures].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} × ${n}`).join(", ") || "—"}`,
        ...(sansMesure ? [`${sansMesure} ${en() ? "pieces without a time signature, read in 4/4" : "pièces sans mesure, lues en 4/4"}`] : []),
        ...(ecartees.length ? ["", ...ecartees.slice(0, 40).map((x) => `${en() ? "left out" : "écartée"} : ${x}`)] : []),
      ].join("\n");
      if (style.suites === 0) return { valeurs: [null, rapport], erreur: true, message: en() ? "No piece to learn." : "Aucune pièce à apprendre." };
      return {
        valeurs: [style, rapport],
        message: `${style.suites} ${en() ? "pieces" : "pièces"} · ${style.jetons} ${en() ? "tokens" : "jetons"} · ${contextes} ${en() ? "contexts" : "contextes"}`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
