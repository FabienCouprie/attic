// audio/croisement-compositeur.ts — Les inerties et les coïncidences de « Composer à la SoundHelix ».
//
// RELEVÉES AU LOT L2 DU CHANTIER DES STYLES (2026-11-29), par la passe de croisement bornée au nœud :
// 6 687 inerties et 38 coïncidences, de trois natures, que les décisions de Fabien du 2026-11-29
// veulent toutes. Une quatrième était un défaut, réparé : la nappe de la techno écrivait son rythme
// « sobre » comme son « régulier », et choisir « Sobre » n'y changeait rien.
//
//  1. UNE VOIX ABSENTE N'A RIEN À JOUER. Son instrument, son rythme et son octave sont sans effet,
//     qu'elle soit « Absente » ou que le style la taise sous « Du style ». L'inspecteur les grise.
//  2. L'OCTAVE DE LA BATTERIE ET DES PERCUSSIONS est toujours sans effet, chaque hauteur y nommant une
//     frappe. L'inspecteur la grise elle aussi (décision 3).
//  3. « DU STYLE » REND CE QUE LE STYLE ÉCRIT. Le banc compose sous le style par défaut, le tango :
//     « Du style » y coïncide avec la valeur que le tango écrit, et, sous une voix que le tango tait,
//     chaque valeur coïncide avec chaque autre.
//
// CE QUE CHAQUE STYLE ÉCRIT EST RECOPIÉ ICI À LA MAIN, et non lu dans ses fichiers : une déclaration
// tirée des données qu'elle juge passerait d'elle-même. Un style neuf qui tait une voix la fait relever
// par la passe, et s'ajoute à `TAISENT`.
//
// REMISES À JOUR LE 2026-12-02, sur le relevé borné au nœud de ce jour (64 779 lancers), qui tombait sur
// 7 coïncidences non inscrites et 6 166 inscriptions périmées. La décision F3 (PR #531) a fait passer
// l'arpège et la nappe d'« absente » à « discrete » dans quatorze styles, tango compris : plus aucun style
// ne les tait, et le tango les pose. Les décisions F4 (PR #532) et F5 (PR #535) font tirer à la mélodie
// et à l'arpège leur rythme mesure par mesure sous « Du style » : il ne coïncide plus avec « Régulier ».

import type { CoincidenceInscrite, InertieConditionnee } from "./croisement-registre";
import { ROLES, type Role } from "./compositeur-styles";
import { nomsDeVoix, parametresDuCompositeur } from "../plugins/compositeur-reglages";

const ID = "composer-soundhelix";

/** Les styles qui taisent chaque voix sous « Du style ». L'arpège et la nappe n'y sont plus : chaque style les pose. */
const TAISENT: Readonly<Partial<Record<Role, readonly string[]>>> = {
  contre: ["bossa", "techno", "ballade", "rock", "reggae", "blues", "funk", "samba", "musette", "rumba", "electropop", "house", "trance", "ambient"],
  accomp: ["ballade", "ambient"],
  batterie: ["tango", "ambient"],
  percussions: ["tango", "valse", "marche", "ballade", "rock", "reggae", "jazz", "blues", "country", "musette", "trance", "ambient"],
};

/** Les styles dont la batterie, au rythme régulier, n'a pas de charley fermé : « Charleston » n'y rejoue rien. */
const SANS_CHARLEY: readonly string[] = ["tango", "bossa", "marche", "salsa", "rumba"];

/** Les trois pièces de la batterie, réglées comme sa voix (demande de Fabien du 2026-11-29). */
const PIECES = ["Grosse caisse", "Caisse claire", "Charleston"] as const;

/** La gamme de la mélodie, qui ne règle que la mélodie (lot 2 du chantier de la gamme de la mélodie). */
const GAMME_MELODIE = "Gamme de la mélodie";


/** Ce que le tango, style par défaut du banc, écrit pour les voix qu'il pose : présence, instrument, octave. */
const VOIX_DU_TANGO: Readonly<Partial<Record<Role, readonly [string, string, string]>>> = {
  melodie: ["presente", "23", "0"], contre: ["presente", "40", "1"], accomp: ["presente", "0", "0"],
  arpege: ["discrete", "0", "1"], nappe: ["discrete", "48", "0"], basse: ["presente", "43", "0"],
};

/** Les voix qui, sous « Du style », tirent leur rythme mesure par mesure (`tirages` de `communs.json`) au lieu de jouer le régulier. */
const TIRENT: readonly Role[] = ["melodie", "arpege"];

/** Ce que le tango écrit pour les réglages globaux que « Du style » lui laisse, et dont le banc offre la valeur. */
const GLOBAUX_DU_TANGO: Readonly<Record<string, string>> = { Mesure: "4/4", Mode: "mineur", Harmonie: "riche", Groove: "droit" };

const ABSENTE = "une voix absente n'est pas posée, et ce qui la règle n'a rien à régler ; grisé dans l'inspecteur, dit dans sa documentation";
const TUE = "sous « Du style », la voix a la présence que son style écrit, et ce style la tait ; grisé dans l'inspecteur, dit dans sa documentation";
const PERCUSSIVE = "chaque note de la batterie et des percussions nomme une frappe General MIDI : une octave changerait de frappe, et n'est pas appliquée ; grisé dans l'inspecteur, dit dans sa documentation";
const COMME_LE_TANGO = "« Du style » prend la valeur que le style écrit, et le banc compose sous le style par défaut, le tango, qui écrit celle-ci : les deux rendent la même composition";
const REGULIER = "« Du style » joue le rythme régulier que le style écrit pour la voix : sous le tango, style par défaut du banc, les deux rendent la même composition";
const SANS_CHARLEY_RAISON = "la batterie régulière de ce style n'a pas de charley fermé, les notes 42 et 44 que « Charleston » rejoue ; dit dans sa documentation";
const TAIT = "le tango, style par défaut du banc, tait cette voix : sous « Du style » elle n'est pas posée, et chaque valeur de ce réglage rend la même composition";

const percussive = (r: Role) => r === "batterie" || r === "percussions";
const ou = (nom: string) => `${ID}·${nom}`;

/** Les inerties du nœud, chacune sous sa vraie condition. */
export const INERTIES_DU_COMPOSITEUR: InertieConditionnee[] = ROLES.flatMap((r) => {
  const n = nomsDeVoix(r);
  const reglees = r === "batterie" ? [n.instrument, n.rythme, ...PIECES] : percussive(r) ? [n.instrument, n.rythme]
    : [n.instrument, n.rythme, n.octave, ...(r === "melodie" ? [GAMME_MELODIE] : [])];
  const styles = TAISENT[r] ?? [];
  return [
    ...reglees.flatMap((nom): InertieConditionnee[] => [
      { ou: ou(nom), quand: { reglage: n.presence, valeurs: ["absente"] }, raison: ABSENTE },
      ...(styles.length === 0 ? [] : [{ ou: ou(nom), quand: { tous: [{ reglage: n.presence, valeurs: ["style"] }, { reglage: "Style", valeurs: styles }] }, raison: TUE }]),
    ]),
    // TOUJOURS VRAIE : aucun style n'est exclu, quel que soit le « Style » choisi.
    ...(percussive(r) ? [{ ou: ou(n.octave), quand: { reglage: "Style", sauf: [] }, raison: PERCUSSIVE }] : []),
    ...(r === "batterie" ? [{ ou: ou("Charleston"), quand: { reglage: "Style", valeurs: SANS_CHARLEY }, raison: SANS_CHARLEY_RAISON }] : []),
  ];
});

/** Les valeurs qu'un réglage du nœud offre, « Du style » compris. */
const offertes = (nom: string) => (parametresDuCompositeur().find((p) => p.nom === nom)?.optionIds ?? []).map(String);

/** Les coïncidences du nœud sous le tango, style par défaut du banc. */
export const COINCIDENCES_DU_COMPOSITEUR: CoincidenceInscrite[] = [
  ...Object.entries(GLOBAUX_DU_TANGO).map(([nom, v]) => ({ ou: ou(nom), valeurs: ["style", v], raison: COMME_LE_TANGO })),
  ...ROLES.flatMap((r): CoincidenceInscrite[] => {
    const n = nomsDeVoix(r);
    const ecrit = VOIX_DU_TANGO[r];
    if (!ecrit) {
      return [{ ou: ou(n.presence), valeurs: ["style", "absente"], raison: COMME_LE_TANGO },
        ...[n.instrument, n.rythme, n.octave, ...(r === "batterie" ? PIECES : [])].map((nom) => ({ ou: ou(nom), valeurs: offertes(nom), raison: TAIT }))];
    }
    const [presence, instrument, octave] = ecrit;
    return [
      { ou: ou(n.presence), valeurs: ["style", presence], raison: COMME_LE_TANGO },
      { ou: ou(n.instrument), valeurs: ["style", instrument], raison: COMME_LE_TANGO },
      ...(TIRENT.includes(r) ? [] : [{ ou: ou(n.rythme), valeurs: ["style", "regulier"], raison: REGULIER }]),
      { ou: ou(n.octave), valeurs: ["style", octave], raison: COMME_LE_TANGO },
    ];
  }),
];
