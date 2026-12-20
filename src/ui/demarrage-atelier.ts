// ui/demarrage-atelier.ts — Ce que l'atelier fait une fois, avant sa première image.
//
// IL VIVAIT AU CHARGEMENT DU MODULE `App.tsx`, et il en est sorti le 2026-11-13 : le catalogue se
// charge désormais par catégories (voir `plugins/index.ts`), si bien qu'à l'évaluation d'`App.tsx`
// le registre est encore vide. Relire les méta-composants sur un registre vide les aurait tous
// déclarés « non restaurés ». `main.tsx` appelle donc `demarrerAtelier()` une fois `domainePret`
// tenue, puis peint ; l'atelier lit ce que le démarrage a relevé par `demarrageAtelier()`.
import { chargerNodesInstalles } from "../core";
import { installerMetasExemples } from "../plugins/meta-exemples";
import { chargerMetasLocaux } from "./metasLocaux";
import { registreUI } from "./registre-actif";
import { rendreLaSauvegarde } from "./sauvegarde-avant-maj";

export interface Demarrage {
  /**
   * Métas dont un sous-nœud référence un plugin introuvable (renommé/supprimé) : non réinjectés
   * dans le catalogue par chargerMetasLocaux (qui les garde en stockage), mais signalés après le
   * premier rendu (cf. le useEffect d'`App.tsx`) — sinon ils disparaissent de la palette sans
   * qu'aucune trace n'explique pourquoi.
   */
  metasNonRestaures: ReturnType<typeof chargerMetasLocaux>;
  /** La date de la copie remise dans un stockage revenu vide, ou `null` (D79-A) : voir `copie-du-stockage.ts`. */
  copieDu: string | null;
  /** Diagnostic : le nombre de plugins au registre une fois le démarrage fait. */
  nbPlugins: number;
}

// EN DÉVELOPPEMENT SEULEMENT, UN REMPLACEMENT À CHAUD RECRÉE CE MODULE. Quand plusieurs fichiers changent
// d'un coup, comme un `git pull`, Vite remplace `App.tsx` avant de recharger la page ; l'atelier se
// repeignait alors sur une copie neuve d'ici, sans démarrage, et tombait jusqu'au rechargement. Onze
// chutes de cette sorte au journal de Fabien du 13 au 16 décembre 2026. MESURÉ le 2026-12-19, la mise à
// jour du 13 rejouée : cinq essais sur six tombaient, aucun depuis. `hot.data` survit au remplacement ;
// `import.meta.hot` n'existe pas dans l'application construite.
let demarrage: Demarrage | null = import.meta.hot?.data.demarrage ?? null;

/** Restaure, relit et installe, une seule fois. Le registre doit être rempli : voir `main.tsx`. */
export function demarrerAtelier(copieDu: string | null = null): void {
  if (demarrage) return;
  const tousLesPlugins = () => registreUI().tousLesPlugins();
  // La sauvegarde prise avant une mise à jour (synchrone), pour un stockage qui a tout perdu : voir
  // `ui/sauvegarde-avant-maj.ts`.
  const sauvegarde = window.api?.majRestaurerBackupSync?.();
  if (sauvegarde) {
    console.log(rendreLaSauvegarde(sauvegarde) ? "[attic] Restauration backup post-mise-à-jour"
      : "[attic] Backup de mise à jour laissé : le stockage est là, et plus récent");
  }
  console.log(`[attic] Plugins avant chargerMetasLocaux: ${tousLesPlugins().length}`);
  const metasNonRestaures = chargerMetasLocaux();
  installerMetasExemples();
  // Restaure les nodes installés dynamiquement (.zip) avant le premier rendu. Leur CODE, lui, ne
  // s'évalue qu'au premier run, dans le cadre isolé que pose `./bac-a-sable-noeud`, importé par
  // `App.tsx`.
  chargerNodesInstalles();

  // Diagnostic : vérifier que les plugins sont bien chargés
  const nbPlugins = tousLesPlugins().length; console.log("[attic] Plugins charg�s:", nbPlugins);
  demarrage = { metasNonRestaures, nbPlugins, copieDu };
  if (import.meta.hot) import.meta.hot.data.demarrage = demarrage;
}

/** Ce que le démarrage a relevé. LÈVE s'il n'a pas eu lieu : peindre avant serait peindre à vide. */
export function demarrageAtelier(): Demarrage {
  if (!demarrage) throw new Error("L'atelier est peint avant son démarrage : voir main.tsx.");
  return demarrage;
}
