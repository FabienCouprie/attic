// ui/ouverture-gardee.ts — Une séance qui tue la page en relisant ses fichiers se rouvre sans eux (D23-B).
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-13 DANS ELECTRON 43 ═══
//
// Une séance qui nommait un WAV de 2,07 Go faisait planter la page à sa reprise, 7 à 9 s après chaque
// chargement. « Recharger » la refaisait planter, cinq fois de suite, et relancer Attic aussi : la
// séance ne se rouvrait plus, et rien dans l'application ne permettait de la rouvrir autrement. La
// cause de ce cas-là est réparée dans le pont (D23-A′, `electron/preload.cjs`) ; une autre peut venir.
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU MÊME JOUR (D23-B) ═══
//
// Une marque est posée avant la relecture des fichiers de la séance, et ôtée après. La trouver au
// chargement suivant, c'est savoir que la page est morte pendant cette relecture : la marque compte
// ces morts. Après DEUX morts de suite, la séance se rouvre sans relire ses fichiers et dit lesquels
// elle a sautés. Ils restent nommés par leur chemin, et la prochaine ouverture les relira.
//
// - DANS `localStorage`, ET NON `sessionStorage` : une relance d'Attic doit retrouver la marque. Le
//   principal écrit le stockage sur le disque à la mort de la page (`ecrireStockage` de
//   `electron/plantages.cjs`) et toutes les deux secondes (D7-B).
// - UNE FERMETURE N'EST PAS UNE MORT : `pagehide` ôte la marque. Une page qui meurt n'émet rien.
// - UNE MARQUE PAR FENÊTRE DANS ELECTRON (D63-A, décision de Fabien du 2026-12-14), sous l'identifiant
//   qu'elle reprend (`ui/reprise-des-fenetres.ts`). MESURÉ AVANT, avec une seule marque pour toutes : la
//   relance rouvre chaque fenêtre (D60-A), et toutes relisaient sous la même marque. La mort de la
//   fenêtre rouverte était comptée par la première, qui l'ôtait en finissant ; la fautive repartait de
//   zéro à chaque relance, et la première, innocente, se rouvrait sans ses fichiers en nommant les
//   siens. La marque d'une fenêtre part avec sa reprise. Hors d'Electron, la marque unique d'avant.
import { metasEmployes, tousLesMetas } from "../core";
import { demarrage, stockage, type Stockage } from "./fenetre";
import { fichiersIntrouvables } from "./fichiers-relus";
import { MARQUE_DE_FENETRE, reprisesActives } from "./reprise-des-fenetres";
import { traduire } from "../i18n";

export const CLE_OUVERTURE = "attic-ouverture-en-cours";

/** D63-A : la marque de la fenêtre `id` dans Electron ; ailleurs, la marque unique. */
export function cleDeLaMarque(id: string): string {
  return reprisesActives() ? MARQUE_DE_FENETRE + id : CLE_OUVERTURE;
}

/** Les morts de suite pendant la relecture, après lesquelles la séance se rouvre sans ses fichiers. */
export const MORTS_AVANT_SECOURS = 2;

type Cible = Partial<Pick<EventTarget, "addEventListener" | "removeEventListener">>;

export interface Ouverture {
  /** Vrai quand la séance se rouvre sans relire ses fichiers. */
  secours: boolean;
  /** Les morts de suite trouvées en arrivant : 0 quand l'ouverture d'avant s'est finie. */
  morts: number;
  /** La relecture est finie, bien ou mal, sans que la page meure : la marque est ôtée. */
  finir(): void;
}

/** Les morts que la marque a comptées, ou `null` sans marque. Une marque illisible en compte zéro. */
function mortsNotees(s: Stockage | undefined, cle: string): number | null {
  let brut: string | null;
  try { brut = s?.getItem(cle) ?? null; } catch { return null; }
  if (brut === null) return null;
  try {
    const m = (JSON.parse(brut) as { morts?: unknown }).morts;
    return typeof m === "number" && Number.isInteger(m) && m >= 0 ? m : 0;
  } catch { return 0; }
}

/**
 * Commence la relecture des fichiers d'une séance reprise : dit s'il faut s'en passer, et pose la
 * marque sinon. `finir()` est à appeler quand la relecture est finie, dans un `finally`. `cle` : celle de
 * la fenêtre qui relit (D63-A).
 */
export function ouvrirSousGarde(
  s: Stockage | undefined = stockage("localStorage"), cible: Cible = globalThis as Cible, cle = cleDeLaMarque(demarrage().id),
): Ouverture {
  const avant = mortsNotees(s, cle);
  const morts = avant === null ? 0 : avant + 1;
  const oter = () => { try { s?.removeItem(cle); } catch { /* stockage refusé */ } };
  if (morts >= MORTS_AVANT_SECOURS) {
    oter();
    return { secours: true, morts, finir: () => {} };
  }
  try { s?.setItem(cle, JSON.stringify({ morts })); } catch { /* sans stockage, pas de garde */ }
  const surFermeture = () => oter();
  cible.addEventListener?.("pagehide", surFermeture);
  return {
    secours: false, morts,
    finir: () => { cible.removeEventListener?.("pagehide", surFermeture); oter(); },
  };
}

/**
 * Les sous-nœuds des outils que ces nœuds emploient, chacun nommé par son outil : leurs fichiers ne
 * sont pas relus non plus (`relireLesOutils` de `ui/outils-relus.ts`), et le rapport les dit aussi.
 */
export function sousNoeudsDesOutils(noeuds: readonly { data: { ficheId: string } }[]): { id: string; data?: Record<string, unknown> }[] {
  return metasEmployes(noeuds, tousLesMetas())
    .flatMap((m) => m.sousNoeuds.map((sn) => ({ id: `${m.nom} › ${sn.id}`, data: sn.data as Record<string, unknown> })));
}

/**
 * Ce que dit la séance rouverte sans ses fichiers : les morts, et chaque fichier sauté.
 *
 * LES DEUX SORTES DE `fichiersIntrouvables` (R2) se disent chacune sous son libellé. Ceux que le projet
 * garde par leur chemin, le secours les a sautés, et la prochaine ouverture les relira. Ceux qu'il ne
 * connaît que par leur nom, aucune ouverture ne les relit : ils se disent comme à l'ouverture ordinaire,
 * car ce rapport remplace celui de la séance (`rapportDeLaSeance`), et sans eux rien ne les dirait.
 *
 * LES SOUS-NŒUDS DES OUTILS ARRIVENT DANS `noeuds`, nommés par leur outil (`sousNoeudsDesOutils`) : la
 * liste ne redescend pas dans les outils. Elle le fait d'elle-même depuis le 2026-12-13 (H4), et chaque
 * fichier d'un outil se disait alors deux fois, mesuré : par son outil, puis par le nœud qui l'emploie.
 */
export function rapportDeSecours(noeuds: readonly { id: string; data?: Record<string, unknown> }[], morts: number): string {
  const { medias, nomsSeuls } = fichiersIntrouvables(noeuds, () => undefined);
  const puces = (titre: string, items: string[]) => [titre, ...items.map((f) => `  • ${f}`)].join("\n");
  const parties = [traduire("ouverture.secours").replace("{nb}", String(morts))];
  if (medias.length > 0) parties.push(puces(traduire("ouverture.secoursFichiers"), medias), traduire("ouverture.secoursSuite"));
  else parties.push(traduire(nomsSeuls.length > 0 ? "ouverture.secoursRienAuChemin" : "ouverture.secoursRien"));
  if (nomsSeuls.length > 0) parties.push(puces(traduire("chargement.fichiersNomSeul").replace("{nb}", String(nomsSeuls.length)), nomsSeuls));
  return parties.join("\n\n");
}
