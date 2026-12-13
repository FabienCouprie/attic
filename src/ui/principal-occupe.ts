// ui/principal-occupe.ts — La page sait quand le processus principal ne lui répond plus (D31-A).
//
// MESURÉ LE 2026-12-13 DANS ELECTRON 43 : le principal tenu occupé, Windows dit la fenêtre « ne répond
// pas » au bout de 5 s, et elle ne traite plus ses clics ; mais la page continue de calculer ET DE
// PEINDRE — un compteur posé dans la page a avancé à l'écran de 48,7 s à 51,8 s pendant le blocage.
// Elle peut donc dire ce qui se passe, et c'est ce que Fabien a décidé le même jour : un bandeau
// « Attic est occupé », pour qu'on attende au lieu de laisser Windows fermer le programme. Le
// principal, lui, écrit le blocage à son journal (`electron/principal-occupe.cjs`).
//
// LE POULS. La page envoie au principal un appel qui ne fait rien (`api.pouls`), un seul à la fois ;
// tant qu'il reste sans réponse plus de `SEUIL_MS`, le principal est occupé. Un appel lent d'un autre
// canal ne compte pas : seul le principal tenu empêche ce canal-là de répondre.
//
// LA PAGE PEUT ÊTRE OCCUPÉE ELLE AUSSI, par un calcul, ou bridée quand la fenêtre est cachée. Ses
// minuteries reviennent alors en retard, et la réponse du principal, arrivée à temps, attend derrière :
// on croirait le principal tenu. Un tour revenu en retard de plus de `RETARD_DE_LA_PAGE_MS` remet
// donc la mesure à zéro, au lieu de conclure.

/** La période des tours de la page. */
export const PERIODE_MS = 500;

/** Un pouls sans réponse depuis ce délai : le principal est occupé. Décidé : « plus de 3 s ». */
export const SEUIL_MS = 3000;

/** Un tour revenu avec plus de retard que cela : la page était occupée, la mesure repart de zéro. */
export const RETARD_DE_LA_PAGE_MS = 1000;

export interface Surveillance {
  /** L'appel léger au principal. */
  pouls: () => Promise<unknown>;
  /** Reçoit la durée du blocage en millisecondes à chaque tour où il dure, puis `null` à sa fin. */
  surEtat: (occupeDepuisMs: number | null) => void;
  horloge?: () => number;
  repeter?: (f: () => void, ms: number) => unknown;
  arreter?: (minuteur: unknown) => void;
}

/** Pose la surveillance. Rend de quoi l'arrêter. */
export function surveillerLePrincipal({
  pouls, surEtat, horloge = () => performance.now(),
  repeter = (f, ms) => setInterval(f, ms), arreter = (m) => clearInterval(m as ReturnType<typeof setInterval>),
}: Surveillance): () => void {
  let enVol = false;
  // Depuis quand le pouls en vol attend, mesuré sur des tours tenus à l'heure.
  let depuis = 0;
  let dernierTour = horloge();
  let occupe = false;

  const repondu = () => {
    enVol = false;
    if (occupe) { occupe = false; surEtat(null); }
  };

  const tour = () => {
    const maintenant = horloge();
    const pageEnRetard = maintenant - dernierTour - PERIODE_MS > RETARD_DE_LA_PAGE_MS;
    dernierTour = maintenant;
    if (!enVol) {
      enVol = true;
      depuis = maintenant;
      let rendu: Promise<unknown>;
      try { rendu = Promise.resolve(pouls()); } catch { rendu = Promise.resolve(); }
      rendu.then(repondu, repondu);
      return;
    }
    if (pageEnRetard) { depuis = maintenant; return; }
    const attente = maintenant - depuis;
    if (attente >= SEUIL_MS) { occupe = true; surEtat(attente); }
  };

  const minuteur = repeter(tour, PERIODE_MS);
  return () => arreter(minuteur);
}
