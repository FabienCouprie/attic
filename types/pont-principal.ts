// types/pont-principal.ts — `window.api`, tel que `electron/preload.cjs` l'expose à l'interface.
//
// POURQUOI. L'interface atteignait ce pont par `(window as any).api`, en cent dix-sept endroits : ni le nom
// d'une fonction, ni ce qu'elle prend, ni ce qu'elle rend n'y étaient vérifiés. Le préchargement et
// l'interface lisent maintenant la même déclaration, et `tsc -b` voit un nom qui manque d'un côté.
//
// `api` EST FACULTATIVE : hors d'Electron, dans un navigateur ou un cas de test, il n'y a pas de pont.
//
// CHAQUE FONCTION A SA FORME, que le principal respecte aussi : une part par famille de canaux, déclarée à
// côté d'eux. Une fonction neuve se déclare dans la sienne, et aucune n'a plus que son nom (T12-A).
import type { PontDeLApplication } from "./canaux-de-l-application";
import type { PontDesFichiers } from "./canaux-des-fichiers";
import type { PontDesModeles } from "./canaux-des-modeles";
import type { PontDesMoteurs } from "./canaux-des-moteurs";
import type { PontDesScripts } from "./canaux-des-scripts";

export type PontDuPrincipal =
  PontDesFichiers & PontDesMoteurs & PontDesModeles & PontDesScripts & PontDeLApplication & { platform: string };

declare global {
  interface Window {
    api?: PontDuPrincipal;
  }
}
