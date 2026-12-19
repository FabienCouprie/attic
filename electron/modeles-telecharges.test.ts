// electron/modeles-telecharges.test.ts — Le modèle que le panneau dit présent, son moteur le trouve.
//
// LE DÉFAUT (T10, mesuré le 2026-12-19) : `esthetique:noter-tranche` et `sdxs-image:generer` cherchaient
// leur modèle dans une liste de dossiers écrite sur place, où manquait celui de l'utilisateur. Le panneau
// des modèles y pose ce qu'il télécharge, et l'installeur ne porte plus aucun modèle : dans l'application
// installée, le panneau disait le modèle complet, et les nœuds le disaient absent en renvoyant au panneau.
//
// POURQUOI PERSONNE NE L'A VU : la liste nommait `public/oonx`, que le dépôt remplit en développement.
// Les racines de ces cas sont donc toutes des dossiers temporaires, jamais le dépôt.
//
// LES DEUX MOTEURS SONT REMPLACÉS, et leurs opérations faites sur place, sans processus de calcul : seul
// compte ici le chemin qu'ils reçoivent.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const requerir = createRequire(import.meta.url);

/** Ce que les deux moteurs ont reçu comme modèle, dans l'ordre. */
const recus: string[] = [];
requerir("./esthetique.cjs").noterTranche = async (modele: string) => { recus.push(modele); return [1, 2, 3, 4]; };
requerir("./sdxs-image.cjs").generate = async ({ modelDir }: { modelDir: string }) => {
  recus.push(modelDir);
  return { rgba: new Uint8Array(4), width: 1, height: 1, seed: 0 };
};

const { installerIpcMoteurs } = requerir("./ipc-moteurs.cjs");
const { demanderSurPlace } = requerir("./operations-des-moteurs.cjs");
const { sondesRessources } = requerir("./chemins-ressources.cjs");
const { inventaire } = requerir("./telechargement-modeles.cjs") as {
  inventaire: (manifeste: object, sondes: object) => { modeles: { complet: boolean }[] };
};

type Modele = { id: string; fichiers: { chemin: string; octets: number }[] };
type Reponse = { ok: boolean; erreur?: string; modeleAbsent?: boolean };
type Gestionnaire = (evenement: object, options: object) => Promise<Reponse>;

const MANIFESTE = requerir("../scripts/modeles-manifest.json") as { modeles: Modele[] };

/** Le modèle du manifeste, ses fichiers ramenés à un octet : `inventaire` compare les tailles. */
function modeleLeger(id: string): Modele {
  const entree = MANIFESTE.modeles.find((m) => m.id === id)!;
  return { ...entree, fichiers: entree.fichiers.map((f) => ({ ...f, octets: 1 })) };
}

let racine = "";
beforeEach(() => {
  racine = fs.mkdtempSync(path.join(os.tmpdir(), "attic-modeles-telecharges-"));
  recus.length = 0;
});
afterEach(() => { fs.rmSync(racine, { recursive: true, force: true }); });

/** Pose les fichiers du modèle sous `dossier`, comme le téléchargeur. */
function poser(modele: Modele, dossier: string) {
  for (const { chemin } of modele.fichiers) {
    const cible = path.join(dossier, chemin);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, "x");
  }
}

/** Le canal nommé, installé sur ce contexte de ressources. */
function canal(nom: string, contexte: object): (options: object) => Promise<Reponse> {
  const canaux = new Map<string, Gestionnaire>();
  installerIpcMoteurs({
    ipcMain: { handle: (n: string, f: Gestionnaire) => canaux.set(n, f) },
    contexteRessources: () => contexte,
    lireManifesteModeles: () => ({ modeles: [] }),
    sondesModeles: {},
    telechargerModeles: async () => ({ ok: false }),
    telechargementEnCours: () => false,
    calculs: { demander: demanderSurPlace },
  });
  return (options) => canaux.get(nom)!({}, options);
}

const CANAUX: [string, string, string, object][] = [
  ["esthetique:noter-tranche", "audiobox-aesthetics", "oonx/audiobox-aesthetics.onnx", { signal: new Float32Array(4), utiles: 4 }],
  ["sdxs-image:generer", "sdxs-512", "oonx/sdxs-512-texte-image", { prompt: "une pomme", seed: 0, modelPath: "" }],
];

describe.each(CANAUX)("%s", (nom, id, relatif, options) => {
  /** L'application installée : les ressources livrées d'un côté, le dossier de l'utilisateur de l'autre. */
  const installee = () => ({
    empaquete: true, racineRessources: path.join(racine, "resources"), dossierUtilisateur: path.join(racine, "utilisateur"),
  });
  const auPanneau = (contexte: object) =>
    inventaire({ modeles: [modeleLeger(id)] }, sondesRessources(contexte)).modeles[0].complet;

  it("prend le modèle téléchargé, que le panneau dit complet", async () => {
    const contexte = installee();
    poser(modeleLeger(id), contexte.dossierUtilisateur);
    expect(auPanneau(contexte)).toBe(true);
    expect(await canal(nom, contexte)(options)).toMatchObject({ ok: true });
    expect(recus).toEqual([path.join(contexte.dossierUtilisateur, relatif)]);
  });

  it("prend le modèle livré avec l'application, s'il y en a un", async () => {
    const contexte = installee();
    poser(modeleLeger(id), contexte.racineRessources);
    expect(await canal(nom, contexte)(options)).toMatchObject({ ok: true });
    expect(recus).toEqual([path.join(contexte.racineRessources, relatif)]);
  });

  it("prend celui de `public/` en développement", async () => {
    poser(modeleLeger(id), path.join(racine, "public"));
    expect(await canal(nom, { empaquete: false, racineProjet: racine })(options)).toMatchObject({ ok: true });
    expect(recus).toEqual([path.join(racine, "public", relatif)]);
  });

  it("dit le modèle absent quand le panneau le dit aussi, sans appeler le moteur", async () => {
    const contexte = installee();
    expect(auPanneau(contexte)).toBe(false);
    const { ok, erreur } = await canal(nom, contexte)(options);
    expect(ok).toBe(false);
    // Le nœud « Texte → image » reconnaît l'absence à ce mot, et renvoie alors au panneau.
    expect(erreur).toContain("introuvable");
    expect(erreur).toContain(path.basename(relatif));
    expect(recus).toEqual([]);
  });
});

describe("ce qui ne change pas", () => {
  it("l'esthétique dit l'absence par `modeleAbsent`, que le nœud lit", async () => {
    const r = await canal("esthetique:noter-tranche", { empaquete: true, racineRessources: racine })({ signal: new Float32Array(4), utiles: 4 });
    expect(r.modeleAbsent).toBe(true);
  });

  it("« Chemin modèle » l'emporte sur le modèle téléchargé", async () => {
    poser(modeleLeger("sdxs-512"), racine);
    // Sous `oonx/` : un modèle désigné ne se prend que dans les dossiers de modèles (D16-A).
    const choisi = path.join(racine, "oonx", "un-autre-paquet");
    fs.mkdirSync(choisi);
    await canal("sdxs-image:generer", { empaquete: true, racineRessources: racine })({ prompt: "x", seed: 0, modelPath: choisi });
    expect(recus).toEqual([choisi]);
  });
});
