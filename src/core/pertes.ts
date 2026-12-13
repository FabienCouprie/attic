// core/pertes.ts — Détection des données non-sérialisables (pertes JSON).
//
// Lors de l'export/import JSON d'un workflow, les champs non-JSON (File, Blob,
// AudioBuffer, ArrayBuffer, URL.createObjectURL, etc.) sont silencieusement
// détruits. Ce module rend cette perte BRUYANTE : il compare les champs
// présents dans `data` avec la liste blanche d'export et renvoie explicitement
// les champs purgés avec leur type, pour affichage à l'utilisateur.

import { CHAMPS_FICHIER } from "./saisies";
import { servicesDomaine } from "./services-domaine";

// Types de champs qui ne survivent pas à JSON.stringify / re-parse.
//
// CEUX-CI VIENNENT DU LANGAGE ET DES API DU NAVIGATEUR, et le cœur a de bonnes raisons de les
// connaître. Ceux du domaine s'y ajoutent à l'appel, par `servicesDomaine()` : `AudioBuffer`
// figurait ici en dur, et c'était le domaine audio nommé dans le cœur.
const TYPES_NON_SERIALIZABLE = ["File", "Blob", "ArrayBuffer", "Float32Array", "Float64Array", "Uint8Array", "Int16Array", "DataView"];

// LA LISTE BLANCHE EST CELLE DE L'ÉCRIVAIN, et elle arrive avec l'appel : `ui/projet-a-ecrire.ts`
// passe les champs qu'il écrit vraiment, lus sur ce qu'il vient de construire. Elle était la table
// des genres de saisie, `CHAMPS_ENREGISTRES` de `core/saisies.ts`, et la table ne nommait pas tout ce
// que le fichier garde : `bulle` et `bulleOuverte`, qu'elle écarte exprès, ni `audioChemin`,
// `portsVisibles` et `portsVisiblesSortie`. La console annonçait donc purgés, à chaque
// enregistrement, cinq champs que le fichier venait d'écrire. Relevé le 2026-11-08 par
// `tests-e2e/persistance-aller-retour.spec.ts`. Ce qui est perdu se mesure à ce qui est écrit.
// Depuis le 2026-11-11, l'écrivain tire sa liste de `CHAMPS_DU_PROJET`, qui les nomme tous.

// LES FICHIERS POSÉS SUR UN NŒUD NE SONT PAS DES PERTES À L'EXPORT : l'ouverture les relit de leur
// chemin, et c'est elle qui dit, nœud par nœud, ceux qu'elle ne retrouve pas. Voir `fichier` dans
// `core/saisies.ts`. Le PDF et le modèle étaient annoncés perdus à chaque enregistrement, l'IR, le
// patch et l'échantillon jamais : aucun des trois ne se relisait.
const CHAMPS_FICHIER_RELUS = CHAMPS_FICHIER;

function typeChamp(v: unknown): string {
  if (v === null) return "null";
  if (v === undefined) return "undefined";
  if (typeof File !== "undefined" && v instanceof File) return "File";
  if (typeof Blob !== "undefined" && v instanceof Blob) return "Blob";
  // LE DOMAINE NOMME SES PROPRES VALEURS, à la place qu'occupait `instanceof AudioBuffer` : après
  // `File` et `Blob`, avant `ArrayBuffer`. Le comportement d'avant est donc inchangé.
  const duDomaine = servicesDomaine().nomDeType(v);
  if (duDomaine !== null) return duDomaine;
  if (v instanceof ArrayBuffer) return "ArrayBuffer";
  if (ArrayBuffer.isView(v)) return (v.constructor?.name ?? "TypedArray");
  if (typeof v === "string") return "string";
  if (typeof v === "number") return "number";
  if (typeof v === "boolean") return "boolean";
  if (v instanceof Date) return "Date";
  if (Array.isArray(v)) return "array";
  if (typeof v === "object") return "object";
  return typeof v;
}

function estNonSerializable(v: unknown): boolean {
  const nom = typeChamp(v);
  return TYPES_NON_SERIALIZABLE.includes(nom)
    || servicesDomaine().typesNonSerialisables.includes(nom);
}

// Analyse un objet `data` de nœud et renvoie la liste des champs purgés : ceux que `conserves`, les
// champs que l'écrivain garde de ce nœud, ne nomme pas.
export interface ChampPurge { champ: string; type: string; nom?: string }
export function detecterPertes(data: Record<string, unknown>, conserves: ReadonlySet<string>): ChampPurge[] {
  const pertes: ChampPurge[] = [];
  for (const [cle, val] of Object.entries(data)) {
    if (val === undefined || val === null) continue;
    if (conserves.has(cle)) continue;
    // Champs commençant par _ (internes, temporaires) — non purgés, juste ignorés
    if (cle.startsWith("_") || cle.startsWith("on")) continue;
    // Champs de statut runtime (recréés à l'exécution)
    //
    // CINQ NOMS DE RÉSULTAT ONT QUITTÉ CETTE LISTE, parce qu'ils ne peuvent plus s'y présenter :
    // `audioResultatUrl`, `audioResultatNom`, `audioResultatMessage`, `scriptGenere` et
    // `midiFichierSortie` ne vivent plus dans `data` mais dans le magasin des résultats, hors du
    // tableau des nœuds. Les garder ici aurait entretenu l'idée qu'un résultat traverse encore la
    // sauvegarde. Voir `ui/resultats.ts`. `audioUrl`, `enregistrementUrl` et `mp3Url` restent :
    // ce sont des ENTRÉES posées sur le nœud, non des résultats.
    if (["statut", "progression", "progressionDuNoeud",
         "audioUrl", "enregistrementUrl", "mp3Url",
         "svgNom", ...CHAMPS_FICHIER_RELUS].includes(cle)) {
      if (estNonSerializable(val) && !CHAMPS_FICHIER_RELUS.has(cle)) {
        pertes.push({ champ: cle, type: typeChamp(val), nom: (val as any)?.name });
      }
      continue;
    }
    // Tout autre champ non whitelisté est potentiellement perdu
    if (!conserves.has(cle)) {
      pertes.push({ champ: cle, type: typeChamp(val), nom: (val as any)?.name });
    }
  }
  return pertes;
}

// Formate un rapport lisible des pertes pour l'utilisateur.
export function formaterRapportPertes(pertes: { noeud: string; champs: ChampPurge[] }[]): string {
  if (pertes.length === 0) return "";
  const lignes: string[] = [];
  for (const { noeud, champs } of pertes) {
    const details = champs.map((c) => `  • ${c.champ} (${c.type}${c.nom ? `: ${c.nom}` : ""})`).join("\n");
    lignes.push(`${noeud}:\n${details}`);
  }
  return lignes.join("\n");
}
