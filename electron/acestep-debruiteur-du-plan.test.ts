// electron/acestep-debruiteur-du-plan.test.ts — Un plan d'ACE-Step ne nomme son débruiteur que par un nom de fichier seul (D19-A).
//
// LE DÉFAUT, MESURÉ LE 2026-12-21 : le plan arrive sur une entrée du nœud, donc d'un graphe reçu aussi
// bien que du planificateur. Son `synth_model` se joignait sous `acestep/` sans refuser `..`, et le
// dossier où il arrivait partait dans `ace-synth --models`, qui y ouvre et analyse chaque GGUF. Un nom
// à cinq remontées menait du dossier des ressources à un paquet déplié dans Téléchargements.
//
// CES CAS TIENNENT LA RÈGLE À DEUX ENDROITS : la fonction qui juge le nom, puis LE CANAL LUI-MÊME,
// installé sur un faux `ipcMain` et appelé comme la page le ferait, sur un terrain qui imite
// l'installé. Le témoin montre que ce terrain reproduit la mesure : sans le refus, le paquet serait le
// dossier du moteur. L'exécutable du terrain est un fichier vide : si le refus manquait, le lancement
// échouerait sans rien exécuter, et le cas tomberait. La spec
// `tests-e2e/modeles-dans-leurs-dossiers.spec.ts` rejoue la chaîne dans l'application.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { MODELES, MODELE_RAPIDE, REFUS_DU_DEBRUITEUR, refusDuDebruiteur } = require("./acestep-plan.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { dossierDuDebruiteur } = require("./acestep.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { installerIpcMoteurs } = require("./ipc-moteurs.cjs");

/** Cinq remontées mènent de `ressources\acestep` au profil ; le paquet est à cinq dossiers sous lui. */
const VENU_DU_PLAN = "../../../../../Downloads/paquet/a/b/c/poids.gguf";

describe("le nom du débruiteur que porte un plan", () => {
  it("UN NOM DE FICHIER SEUL EST ADMIS, celui d'un débruiteur connu comme un autre", () => {
    for (const nom of [...Object.values(MODELES), "un-autre-debruiteur.gguf", "Mon Modele.GGUF"]) {
      expect(refusDuDebruiteur(nom), String(nom)).toBeNull();
    }
  });

  it("TOUT DOSSIER EST REFUSÉ : une remontée, un sous-dossier, un chemin absolu, un partage réseau", () => {
    const noms = [VENU_DU_PLAN, "../x.gguf", "..\\x.gguf", "./x.gguf", "sous/x.gguf", "sous\\x.gguf",
      "C:\\x.gguf", "/x.gguf", "\\\\serveur\\partage\\x.gguf"];
    for (const nom of noms) expect(refusDuDebruiteur(nom), nom).toBe(REFUS_DU_DEBRUITEUR.dossier);
  });

  it("« : » ET LE CARACTÈRE NUL SONT REFUSÉS : un chemin relatif à un lecteur, un flux NTFS", () => {
    for (const nom of ["C:x.gguf", "x.gguf:flux", "x\u0000.gguf"]) {
      expect(refusDuDebruiteur(nom), JSON.stringify(nom)).toBe(REFUS_DU_DEBRUITEUR.lecteur);
    }
  });

  it("CE QUI N'EST PAS UN TEXTE NON VIDE, OU PAS UN .gguf, EST REFUSÉ", () => {
    for (const nom of ["", 5, null, {}, ["x.gguf"]]) {
      expect(refusDuDebruiteur(nom), JSON.stringify(nom)).toBe(REFUS_DU_DEBRUITEUR.vide);
    }
    for (const nom of ["x.bin", "x.gguf.txt", ".."]) expect(refusDuDebruiteur(nom), nom).toBe(REFUS_DU_DEBRUITEUR.extension);
  });
});

describe("le rendu d'ACE-Step, appelé comme la page le ferait", () => {
  let dossier = "";
  let ressources = "";
  let paquet = "";
  let anglais = false;
  const canaux = new Map<string, (evenement: unknown, options: unknown) => Promise<{ ok: boolean; journal?: string }>>();
  const contexte = () => ({ empaquete: true, racineRessources: join(dossier, "livre"), dossierUtilisateur: ressources });

  beforeAll(() => {
    dossier = mkdtempSync(join(tmpdir(), "attic-debruiteur-du-plan-"));
    ressources = join(dossier, "u", "AppData", "Roaming", "Attic", "ressources");
    paquet = join(dossier, "u", "Downloads", "paquet", "a", "b", "c");
    for (const d of [join(ressources, "acestep"), join(ressources, "bin", "acestep"), paquet]) mkdirSync(d, { recursive: true });
    for (const f of ["ace-synth", "ace-synth.exe"]) writeFileSync(join(ressources, "bin", "acestep", f), "");
    writeFileSync(join(paquet, "poids.gguf"), "GGUF, pas un modèle");
    installerIpcMoteurs({
      ipcMain: { handle: (nom: string, f: never) => canaux.set(nom, f), on: () => {} },
      contexteRessources: contexte,
      lireManifesteModeles: () => ({ modeles: [] }),
      sondesModeles: () => ({}),
      telechargerModeles: async () => ({ ok: false, erreur: "pas de téléchargement dans un cas" }),
      telechargementEnCours: () => false,
      calculs: { demander: require("./operations-des-moteurs.cjs").demanderSurPlace },
      enAnglais: () => anglais,
    });
  });

  afterAll(() => { if (dossier) rmSync(dossier, { recursive: true, force: true }); });

  const rendre = (plan: Record<string, unknown>, options: Record<string, unknown> = {}) =>
    canaux.get("acestep:rendre")!({ sender: { send: () => {} } }, { plan: JSON.stringify({ caption: "x", duration: 5, ...plan }), ...options });

  it("TÉMOIN : LE TERRAIN REPRODUIT LA MESURE, et sans le refus le paquet serait le dossier du moteur", () => {
    const dossierDuMoteur = dossierDuDebruiteur(VENU_DU_PLAN, contexte());
    expect(dossierDuMoteur).toBe(paquet);
    expect(existsSync(join(dossierDuMoteur, VENU_DU_PLAN)), "le contrôle d'existence serait franchi").toBe(true);
  });

  it("UN PLAN QUI NOMME UN DOSSIER EST REFUSÉ AVANT TOUT ACCÈS AU DISQUE, dans la langue de l'interface", async () => {
    anglais = false;
    const fr = await rendre({ synth_model: VENU_DU_PLAN });
    expect(fr.ok).toBe(false);
    expect(fr.journal).toBe(`Le plan nomme le débruiteur « ${VENU_DU_PLAN} », refusé : ${REFUS_DU_DEBRUITEUR.dossier.fr}.`);
    anglais = true;
    const en = await rendre({ synth_model: VENU_DU_PLAN });
    expect(en.journal).toBe(`The plan names the denoiser « ${VENU_DU_PLAN} », refused: ${REFUS_DU_DEBRUITEUR.dossier.en}.`);
    anglais = false;
  });

  it("MÊME QUAND LE NŒUD CHOISIT SON MODÈLE, qui l'aurait remplacé", async () => {
    const r = await rendre({ synth_model: VENU_DU_PLAN }, { modele: "base" });
    expect(r.journal).toContain(REFUS_DU_DEBRUITEUR.dossier.fr);
  });

  it("UN NOM TRÈS LONG EST COUPÉ, et la raison reste dans ce que le nœud montre", async () => {
    const r = await rendre({ synth_model: `${"../".repeat(150)}x.gguf` });
    expect(r.journal!.length).toBeLessThanOrEqual(240);
    expect(r.journal).toMatch(/^Le plan nomme le débruiteur « (\.\.\/){20}…/);
    expect(r.journal).toContain(REFUS_DU_DEBRUITEUR.dossier.fr);
  });

  it("UN NOM SEUL PASSE COMME AVANT, jusqu'au contrôle du disque", async () => {
    const r = await rendre({ synth_model: "absent.gguf" });
    expect(r.journal).toBe("Le débruiteur « absent.gguf » n'est pas sur le disque : le prendre depuis le panneau des modèles.");
  });

  it("UN PLAN SANS DÉBRUITEUR PREND CELUI DE LA TÂCHE, jusqu'au contrôle du disque", async () => {
    const r = await rendre({});
    expect(r.journal).toContain(`Le débruiteur « ${MODELE_RAPIDE} » n'est pas sur le disque`);
  });
});
