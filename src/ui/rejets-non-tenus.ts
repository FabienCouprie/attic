// ui/rejets-non-tenus.ts — Le filet des promesses rejetées que personne n'attend (D29-C).
//
// LE DÉFAUT, mesuré le 2026-12-13. Une erreur levée après le premier `await` d'un gestionnaire ne
// passe par aucune frontière de React, ni par `tenirGeste` (`ui/gestes-tenus.ts`), qui ne tient que
// ce qui lève avant de rendre la main. Elle devenait un rejet que personne n'écoutait : rien à
// l'écran, et dans Electron une ligne d'AVERTISSEMENT au journal, que la pastille rouge ne compte
// pas. Un enregistrement de projet sur un fichier en lecture seule finissait ainsi, mesuré dans
// l'application : le dialogue confirmé, rien d'écrit, rien de dit. L'inventaire du même jour
// comptait 39 gestes asynchrones dans 19 composants.
//
// CE QUE FAIT LE FILET, décidé par Fabien le 2026-12-13 (D29-C) :
// - un rejet que personne n'attend s'affiche dans un avis qui ne bloque rien (`AvisDesRejets.tsx`),
//   pendant cinq secondes (il restait jusqu'à sa croix ; demande de Fabien du 2026-12-19) ;
// - il s'écrit dans la console sous la marque du journal d'Attic (`ui/marque-frontiere.ts`) : le
//   journal le compte alors en ERREUR, et la pastille monte. Le rejet est retenu (`preventDefault`)
//   pour que Chromium n'en écrive pas en plus la ligne « Uncaught (in promise) » d'avertissement ;
// - un `AbortError` n'est pas une faute : c'est un `play()` qu'une pause a interrompu, une lecture
//   qu'on a remplacée. Il passe comme avant, sans avis.
//
// IL TIENT AUSSI LES ERREURS SYNCHRONES QUE RIEN N'ATTRAPE (D51-A, décision de Fabien du 2026-12-13).
// React 19 rend l'erreur d'un gestionnaire d'événement par `reportError` : elle va, comme celle d'un
// minuteur ou d'une écoute posée sur la fenêtre, à l'événement `error` de la fenêtre, et aucune
// frontière ne la voit. MESURÉ dans Electron avant : une faute dans le clic du bouton du thème, dans
// l'écoute de Ctrl+A ou dans un minuteur ne laissait aucun avis ; le clic ne faisait rien, sans un mot,
// et seule la pastille du journal montait. Ces chemins sont nombreux : 232 `onClick`, dont 7 tenus par
// `tenirGeste`, 27 écoutes de la fenêtre ou du document, 48 minuteurs. L'erreur devient le même avis
// qu'un rejet, mais elle n'est NI RETENUE NI RÉÉCRITE : Chromium écrit sa ligne « Uncaught », que le
// journal d'Electron compte déjà en erreur avec le fichier et la ligne (`electron/plantages.cjs`) ; une
// ligne marquée en plus la compterait deux fois. Un événement sans objet d'erreur n'est pas une faute
// du code : la boucle de ResizeObserver, ou « Script error. » d'une autre origine. Il passe sans avis.
//
// CE QUE L'UTILISATEUR A ARRÊTÉ NE SE DIT PAS (demande de Fabien du 2026-12-19). Son avis montrait
// « Une action n'a pas abouti. ×46 — exécution annulée ». Après « Arrêter », `onProgress` lève une
// annulation (`core/annulation.ts`) ; une douzaine de nœuds à modèle l'appellent dans l'écouteur de leur
// worker, hors de la promesse que le moteur attend, et ce worker continue : une levée par ligne
// d'avancement. REPRODUIT dans Electron sur « DistilGPT-2 », son worker remplacé par un faux qui avance
// toutes les 100 ms : « ×85 » en huit secondes, et autant d'erreurs au journal. Une annulation est ici
// retenue, rejet ou erreur synchrone : ni avis, ni ligne de Chromium, ni pastille.
//
// CE QUE LE FILET NE FAIT PAS : dire OÙ. Il ne sait que le message. Les chemins graves disent donc
// leur échec à leur place, en plus : l'enregistrement du projet, les 💾, le micro, les modèles.
// `messageDuRejet` sert aux deux, pour qu'un refus du pont se lise de la même façon partout.
import { estAnnulation } from "../core/annulation";
import { traduire } from "../i18n";
import { MARQUE_FRONTIERE } from "./marque-frontiere";

/** Un avis montré : son message, et combien de fois il est revenu depuis qu'il est affiché. */
export interface AvisDeRejet { id: number; message: string; fois: number }

/** Un avis s'efface de lui-même après ce délai à l'écran. Le journal garde l'erreur. */
export const DUREE_AVIS_MS = 5000;

/** Au-delà, l'avis le plus ancien s'efface : une avalanche ne couvre pas l'écran. */
export const AVIS_MAX = 3;

/** Ce qu'Electron met devant l'erreur d'un gestionnaire du processus principal. */
const PREFIXE_DU_PONT = /^Error invoking remote method '[^']*': (?:[A-Za-z]*Error: )?/;

/**
 * Le message d'une erreur, lisible par qui l'a provoquée. Le préfixe qu'ajoute le pont est retiré :
 * « EPERM: operation not permitted, open '…\projet.json' » plutôt que « Error invoking remote method
 * 'fichier:sauvegarder': Error: EPERM… ». Une erreur sans message dit son nom, et sa contrainte
 * quand elle en a une (`OverconstrainedError` d'un micro introuvable).
 */
export function messageDuRejet(raison: unknown): string {
  if (typeof raison === "object" && raison !== null) {
    const r = raison as { name?: unknown; message?: unknown; constraint?: unknown };
    const message = typeof r.message === "string" ? r.message.replace(PREFIXE_DU_PONT, "").trim() : "";
    if (message) return message;
    if (typeof r.name === "string" && r.name) return r.constraint ? `${r.name} (${String(r.constraint)})` : r.name;
  }
  return String(raison);
}

/** Un rejet qui n'est pas une faute : une lecture interrompue, une demande abandonnée exprès. */
export function rejetSansConsequence(raison: unknown): boolean {
  return typeof raison === "object" && raison !== null && (raison as { name?: unknown }).name === "AbortError";
}

// ─── Les avis montrés ───
let avis: readonly AvisDeRejet[] = [];
let suivant = 1;
const abonnes = new Set<() => void>();
const changer = (neufs: readonly AvisDeRejet[]) => { avis = neufs; abonnes.forEach((f) => f()); };

export const lireLesAvis = (): readonly AvisDeRejet[] => avis;
export function abonnerAuxAvis(f: () => void): () => void {
  abonnes.add(f);
  return () => { abonnes.delete(f); };
}

/** Montre `message` ; le même message déjà montré compte une fois de plus au lieu de se doubler. */
export function poserUnAvis(message: string): void {
  const deja = avis.find((a) => a.message === message);
  if (deja) changer(avis.map((a) => (a === deja ? { ...a, fois: a.fois + 1 } : a)));
  else changer([...avis, { id: suivant++, message, fois: 1 }].slice(-AVIS_MAX));
}

export const fermerUnAvis = (id: number): void => changer(avis.filter((a) => a.id !== id));

/** Pour les cas : aucun avis montré. */
export const oublierLesAvis = (): void => changer([]);

/**
 * Pose le filet sur `cible` (la fenêtre de la page) et rend ce qui le retire. `main.tsx` le pose
 * avant tout le reste, pour tenir aussi ce qui rejette pendant le chargement.
 */
export function poserLeFilet(cible: Pick<Window, "addEventListener" | "removeEventListener"> = window): () => void {
  const surRejet = (e: PromiseRejectionEvent) => {
    if (estAnnulation(e.reason)) { e.preventDefault(); return; }
    if (rejetSansConsequence(e.reason)) return;
    e.preventDefault();
    console.error(`${MARQUE_FRONTIERE} ${traduire("rejet.titre")}`, e.reason);
    poserUnAvis(messageDuRejet(e.reason));
  };
  // L'ERREUR SYNCHRONE QUE RIEN N'ATTRAPE (D51-A) : un avis, sans retenue ni ligne de plus.
  const surErreur = (e: ErrorEvent) => {
    if (estAnnulation(e.error)) { e.preventDefault(); return; }
    if (erreurSansObjet(e)) return;
    poserUnAvis(messageDuRejet(e.error));
  };
  cible.addEventListener("unhandledrejection", surRejet);
  cible.addEventListener("error", surErreur);
  return () => {
    cible.removeEventListener("unhandledrejection", surRejet);
    cible.removeEventListener("error", surErreur);
  };
}

/** Un événement `error` sans objet d'erreur : la boucle de ResizeObserver, « Script error. ». Pas une faute. */
export function erreurSansObjet(e: Pick<ErrorEvent, "error">): boolean {
  return e.error === null || e.error === undefined;
}
