// audio/registre-du-domaine.test.ts — Un adaptateur chargé une seconde fois lit le registre rempli.
//
// LE DÉFAUT DU 2026-12-08, « SoundHelix variant ne fonctionne plus en dev » : la fenêtre de Fabien
// portait deux adaptateurs, l'un sous `adaptateur.ts`, rempli au démarrage, l'autre sous
// `adaptateur.ts?t=…`, chargé par l'`import()` du compositeur après une mise à jour à chaud de Vite.
// Le second avait son propre registre, vide, et le compositeur bâtissait ses graphes sans aucun
// réglage. Voir `registre-du-domaine.ts`.
//
// CE TEST REJOUE LE DOUBLON. Vitest, comme Vite, tient un module par adresse : charger l'adaptateur
// sous `?doublon` en évalue une seconde instance. Pas sous `?t=` : Vite retire cet horodatage de
// l'adresse du module, et l'on rechargerait le premier.

import { describe, expect, it } from "vitest";
import * as premier from "./adaptateur";
// LE REGISTRE DOIT ÊTRE REMPLI, ce que l'import de l'adaptateur ne fait pas : voir ce module.
import "../plugins/catalogue-pret";

describe("le registre du domaine audio", () => {
  it("un adaptateur chargé sous une seconde adresse lit le registre que le démarrage a rempli", async () => {
    // L'ADRESSE EST DANS UNE VARIABLE, pour que tsc ne cherche pas un fichier `adaptateur?doublon`.
    const adresse = "./adaptateur?doublon";
    const second = (await import(/* @vite-ignore */ adresse)) as typeof premier;

    // C'EST BIEN UN SECOND MODULE, évalué une seconde fois : sans cela, ce test passerait sans rien
    // prouver, comme il passerait si un outil fusionnait un jour les deux adresses.
    expect(second).not.toBe(premier);
    expect(second.chargerLeDomaine).not.toBe(premier.chargerLeDomaine);

    // ET IL LIT LE MÊME REGISTRE, celui que `chargerLeDomaine` a rempli : la fiche du compositeur y
    // est, avec ses réglages, que `batirGraphe` lit pour écrire chaque nœud qu'il pose.
    expect(second.registre).toBe(premier.registre);
    expect(second.registre.trouverDef("composer-soundhelix")?.parametres.length).toBeGreaterThan(0);
  });
});
