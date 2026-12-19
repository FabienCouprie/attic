// electron/demucs-introuvable.test.ts — Sans poids de Demucs, la réponse dit le fichier cherché.
//
// LE DÉFAUT : les deux noms de fichier étaient déclarés dans le bloc qui cherche le modèle, et lus
// hors de lui pour composer le message. Sans aucune racine de ressources, `resoudreRessource` rend
// `null`, la lecture levait, et la réponse devenait « fichier4s is not defined », ou
// « fichier6s is not defined » en six stems. `main.cjs` donne toujours une racine : le cas ne se
// produisait pas dans l'application. Il a été trouvé par `tsc`, quand `ipc-moteurs.cjs` est entré
// sous `checkJs`.
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { installerIpcMoteurs } = createRequire(import.meta.url)("./ipc-moteurs.cjs");

type Reponse = { ok: boolean; erreur?: string };

/** Le canal de séparation, installé sur ce contexte de ressources. */
function separer(contexte: object): (options: object) => Promise<Reponse> {
  const canaux = new Map<string, (evenement: object, options: object) => Promise<Reponse>>();
  installerIpcMoteurs({
    ipcMain: { handle: (nom: string, f: (evenement: object, options: object) => Promise<Reponse>) => canaux.set(nom, f) },
    contexteRessources: () => contexte,
    lireManifesteModeles: () => ({ modeles: [] }),
    sondesModeles: {},
    telechargerModeles: async () => ({ ok: false }),
    telechargementEnCours: () => false,
    calculs: { demander: async (canal: string) => { throw new Error(`${canal} demandé sans modèle`); } },
  });
  return (options) => canaux.get("demucs:separer")!({}, { utiliserModeleEmbarque: true, canaux: [], ...options });
}

const MODELES: [string, object, string][] = [
  ["quatre stems", {}, "htdemucs_fp16weights.onnx"],
  ["six stems", { modele6s: true }, "htdemucs_6s.onnx"],
];

describe.each(MODELES)("Demucs introuvable, %s", (_nom, options, fichier) => {
  it("dit le fichier cherché quand aucune racine de ressources n'est donnée", async () => {
    expect(await separer({ empaquete: false })(options))
      .toEqual({ ok: false, erreur: `Modèle de séparation introuvable : oonx/${fichier}` });
  });

  it("dit le chemin complet quand une racine est donnée, sans les poids", async () => {
    const racineProjet = join(tmpdir(), "attic-demucs-absent");
    const { ok, erreur } = await separer({ empaquete: false, racineProjet })(options);
    expect(ok).toBe(false);
    expect(erreur).toContain(racineProjet);
    expect(erreur).toContain(fichier);
  });
});
