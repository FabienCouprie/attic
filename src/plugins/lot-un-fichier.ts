// plugins/lot-un-fichier.ts — Rassembler les sons d'un lot dans un seul fichier WAV.
//
// LE FICHIER S'ÉCRIT AU FIL DES PASSES, et rien de lui ne reste en mémoire d'une passe à l'autre que
// la fin déjà écrite qu'un raccord peut relire (quelques secondes). Chaque passe convertit son
// résultat en octets, l'ajoute au bout du fichier par le pont, réécrit l'en-tête, et lâche tout. Le
// module d'écriture est `audio/wav-au-fil.ts` ; les deux canaux du pont, `electron/ipc-ecriture-au-fil.cjs`.
//
// LA CONDUITE DU LOT EST DANS `lot-rassemblement.ts`, commune aux trois types : le nom de travail, le
// journal, les passes manquées, l'arrêt. Ici, seulement ce qui tient au son : le format fixé par le
// premier résultat joint, et l'écriture.
//
// L'EXÉCUTEUR DE LA FICHE NE FAIT QUE LIRE SES RÉGLAGES ET APPELER ICI. Ce module ne lit rien de
// l'interface : la profondeur d'écriture lui est donnée, et il s'éprouve sans écran.

import { convertirVersFrequence } from "../audio/convertir-frequence";
import type { ProfondeurExport } from "../audio/io";
import { dispositionDe } from "../audio/multicanal";
import { creerCompilationWav } from "../audio/wav-au-fil";
import { traduire } from "../i18n";
import { dureeLisible, pontDuRassemblement, rassemblerEnUnFichier, type PontDuRassemblement, type Rassembleur } from "./lot-rassemblement";
import type { LotCourant } from "./lotGlobal";

export { dureeLisible };

/** Les appels du pont dont la fin a besoin. Chacun rend une valeur fausse sur un refus. */
export interface PontAuFil extends PontDuRassemblement {
  ajouterAuFichier: (chemin: string, donnees: Uint8Array) => Promise<unknown>;
  reecrireDansFichier: (chemin: string, position: number, donnees: Uint8Array) => Promise<unknown>;
}

/** Ce que l'exécuteur a lu, et ce qu'il fournit. */
export interface DemandeUnFichier {
  lot: LotCourant | null;
  noeudId: string;
  signal?: AbortSignal;
  audio: unknown;
  /** L'entrée vient d'un nœud en erreur : la fiche porte `recoitLesEchecs`, et la passe a échoué en amont. */
  echecEnAmont: boolean;
  dossier: string;
  nom: string;
  ecraser: boolean;
  /** En secondes. */
  chevauchement: number;
  bits: ProfondeurExport;
  en: boolean;
  api: Partial<PontAuFil> | undefined;
}

/**
 * LE PREMIER SON JOINT FIXE LE FORMAT : sa fréquence, son nombre de canaux, et la profondeur de la
 * barre d'outils à ce moment.
 */
function rassembleurWav(premier: AudioBuffer, chemin: string, api: PontAuFil, d: DemandeUnFichier): Rassembleur<AudioBuffer> {
  const { en } = d;
  const compilation = creerCompilationWav({
    canaux: premier.numberOfChannels, frequence: premier.sampleRate, bits: d.bits, masque: dispositionDe(premier)?.masque ?? 0,
  });
  const f = compilation.format;
  return {
    async joindre(audio) {
      // LES AUTRES Y SONT AMENÉS, et le journal le dit : le nombre de canaux par les règles de mélange de
      // Web Audio (un mono est copié sur chaque canal, une stéréo repliée en mono en est la moyenne).
      // LA FRÉQUENCE, ELLE, NE DIFFÈRE PAS DANS UN GRAPHE : le moteur porte la sortie de chaque nœud à la
      // fréquence de travail du projet (`porterALaFrequenceDeTravail`), et un fichier à 48 kHz arrive ici
      // à 44,1 kHz. Relevé le 2026-12-12 en écrivant la spec. La conversion reste pour le cas où la
      // fréquence de travail changerait en cours de lot, par le filtre du projet.
      let porte: AudioBuffer;
      const conversions: string[] = [];
      try {
        porte = await convertirVersFrequence(audio, f.frequence, f.canaux);
      } catch (err: unknown) {
        return { refus: err instanceof Error ? err.message : String(err) };
      }
      if (audio.sampleRate !== f.frequence) conversions.push(`${audio.sampleRate} Hz`);
      if (audio.numberOfChannels !== f.canaux) {
        const n = audio.numberOfChannels;
        conversions.push(en ? `${n} channel${n > 1 ? "s" : ""}` : `${n} ${n > 1 ? "canaux" : "canal"}`);
      }

      const voies = Array.from({ length: f.canaux }, (_, c) => porte.getChannelData(c));
      const ops = compilation.joindre(voies, Math.max(0, d.chevauchement) * f.frequence);
      if (!Array.isArray(ops)) {
        // L'ORDRE PRIME : sauter ce fichier et joindre un suivant plus court rendrait un résultat dont il
        // manque un morceau au milieu. Plus rien ne se joint.
        return { refus: en ? "the file would exceed 4 GiB, the size limit of a WAV" : "le fichier dépasserait 4 Gio, la taille limite d'un WAV", arret: true };
      }
      try {
        for (const op of ops) {
          const ecrit = op.genre === "creer" ? await api.ecrireFichier(chemin, op.octets)
            : op.genre === "ajouter" ? await api.ajouterAuFichier(chemin, op.octets)
              : await api.reecrireDansFichier(chemin, op.position, op.octets);
          if (!ecrit) throw new Error(traduire("msg.ecriture_refusee", chemin));
        }
      } catch (err: unknown) {
        // UNE ÉCRITURE REFUSÉE OU INTERROMPUE ARRÊTE LE FICHIER : on ne sait plus ce qu'il contient au-delà
        // du dernier en-tête écrit, qui reste valide et dit ce qui a été joint jusque-là.
        return { refus: err instanceof Error ? err.message : String(err), arret: true };
      }
      const de = conversions.length ? `  ${en ? "converted from" : "converti depuis"} ${conversions.join(", ")}` : "";
      return { detail: `${dureeLisible(audio.duration).padStart(10)}${de}`, resume: dureeLisible(compilation.trames / f.frequence) };
    },
  };
}

/** Une passe du lot : joindre le son au fichier, ou dire pourquoi il ne l'est pas. */
export function joindreAuFichierUnique(d: DemandeUnFichier): Promise<{ valeurs: [string | null]; message: string }> {
  return rassemblerEnUnFichier<AudioBuffer, PontAuFil>({
    ...d, valeur: d.audio instanceof AudioBuffer ? d.audio : null, extension: "wav",
    pontComplet: (api): api is PontAuFil => pontDuRassemblement(api) && !!(api as Partial<PontAuFil>).ajouterAuFichier && !!(api as Partial<PontAuFil>).reecrireDansFichier,
    commencer: (premier, chemin, api) => rassembleurWav(premier, chemin, api, d),
  });
}
