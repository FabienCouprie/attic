// electron/calcul-automatique.test.ts — Ce que « Automatique » veut dire, selon `config.json`.
//
// Pièce C5 du plan du fichier de configuration (2026-11-19) : Fabien a choisi que la clé `calcul` règle
// le sens d'« Automatique », et non le défaut des nœuds posés. Ces cas tiennent la table des deux
// vocabulaires, la traduction de `dosEtCarte` qui sert neuf moteurs, et un garde : tout site du
// processus principal qui donne un périphérique à un moteur passe par la règle.
import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require_ = createRequire(import.meta.url);
const calcul = require_("./calcul-automatique.cjs");
const { dosEtCarte } = require_("./muscriptor.cjs");

afterEach(async () => {
  calcul.poserCalculAutomatique("auto", "windows");
  await calcul.armerCarteDirectML(() => ({ gpuDevice: [] }));
});

describe("le sens d'« Automatique »", () => {
  it("SANS CLÉ, RIEN NE CHANGE : le moteur choisit, et DirectML essaie la carte puis le processeur", () => {
    calcul.poserCalculAutomatique("auto", "windows");
    expect([calcul.calculDuPont(""), calcul.fournisseurDirectML("auto"), calcul.fournisseurDirectML(undefined)]).toEqual(["", "auto", "auto"]);
  });

  it("« PROCESSEUR » MET LE PROCESSEUR DANS LES DEUX VOCABULAIRES, sous Windows comme sous Linux", () => {
    for (const sys of ["windows", "linux"]) {
      calcul.poserCalculAutomatique("processeur", sys);
      expect([calcul.calculDuPont(""), calcul.fournisseurDirectML("auto")], sys).toEqual(["CPU", "processeur"]);
    }
  });

  it("« CARTE » IMPOSE LA CARTE À DIRECTML SOUS WINDOWS, ET LAISSE LE MOTEUR DU PONT CHOISIR SON NUMÉRO", () => {
    calcul.poserCalculAutomatique("carte", "windows");
    expect([calcul.calculDuPont(""), calcul.fournisseurDirectML("auto")]).toEqual(["", "carte"]);
    // SOUS LINUX, DirectML n'existe pas : « Automatique » y reste ce qu'il était.
    calcul.poserCalculAutomatique("carte", "linux");
    expect(calcul.fournisseurDirectML("auto")).toBe("auto");
  });

  it("UN CHOIX EXPLICITE DANS LE NŒUD L'EMPORTE TOUJOURS", () => {
    calcul.poserCalculAutomatique("processeur", "windows");
    expect([calcul.calculDuPont("Vulkan1"), calcul.fournisseurDirectML("carte")]).toEqual(["Vulkan1", "carte"]);
    calcul.poserCalculAutomatique("carte", "windows");
    expect([calcul.calculDuPont("CPU"), calcul.fournisseurDirectML("processeur")]).toEqual(["CPU", "processeur"]);
  });

  it("UNE VALEUR INCONNUE VAUT « AUTO »", () => {
    calcul.poserCalculAutomatique("gpu", "windows");
    expect(calcul.calculAutomatique()).toMatchObject({ preference: "auto", pont: "", directML: "auto" });
  });

  it("LES NEUF MOTEURS D'AUDIO.CPP, PAR `dosEtCarte` : « Automatique » devient le processeur, un numéro reste un numéro", () => {
    expect(dosEtCarte("")).toEqual({ backend: "best" });
    calcul.poserCalculAutomatique("processeur", "windows");
    expect(dosEtCarte("")).toEqual({ backend: "cpu", device: undefined });
    expect(dosEtCarte("Vulkan1")).toEqual({ backend: "vulkan", device: "1" });
  });
});

describe("tout site qui donne un périphérique à un moteur passe par la règle", () => {
  // UN SITE EST UN FICHIER DU PROCESSUS PRINCIPAL qui écrit `--device` ou `--backend` pour un binaire,
  // ou qui choisit dans une table `FOURNISSEURS`. Il doit traduire le réglage du nœud par
  // `calculDuPont`, `fournisseurDirectML`, ou `dosEtCarte`, qui appelle la première. Un moteur neuf
  // qui passerait le réglage tel quel laisserait « Automatique » sourd à `config.json`.
  const DOSSIER = __dirname;
  const sites = readdirSync(DOSSIER)
    .filter((f) => f.endsWith(".cjs") && f !== "calcul-automatique.cjs")
    .map((f) => ({ f, src: readFileSync(join(DOSSIER, f), "utf8") }))
    .filter(({ src }) => /["']--(?:device|backend)["']|FOURNISSEURS\[/.test(src));

  it("LES SITES SONT TROUVÉS : le garde ne passe pas sur un ensemble vide", () => {
    expect(sites.map((s) => s.f).sort()).toEqual(expect.arrayContaining(["acestep.cjs", "muscriptor.cjs", "sdcpp.cjs", "sdxs-image.cjs", "stable-audio-3.cjs"]));
    // DOUZE AU 2026-11-19 : neuf moteurs d'audio.cpp, acestep.cpp, stable-diffusion.cpp, et les deux DirectML.
    expect(sites.length).toBeGreaterThanOrEqual(12);
  });

  it("CHACUN TRADUIT LE RÉGLAGE DU NŒUD", () => {
    const sourds = sites.filter(({ src }) => !/\b(?:calculDuPont|fournisseurDirectML|dosEtCarte)\(/.test(src)).map((s) => s.f);
    expect(sourds, "ces moteurs passent le réglage du nœud sans traduire « Automatique »").toEqual([]);
  });

  it("CHAQUE SITE DIRECTML DONNE À ONNXRUNTIME LE NUMÉRO DE LA CARTE RETENUE", () => {
    // SANS NUMÉRO, `"dml"` PREND L'ADAPTATEUR 0 : l'Intel UHD sur la machine de développement.
    const dml = sites.filter(({ src }) => /FOURNISSEURS\s*=\s*\{[^}]*["']dml["']/.test(src));
    expect(dml.map((s) => s.f)).toEqual(expect.arrayContaining(["sdxs-image.cjs", "stable-audio-3.cjs"]));
    const sansNumero = dml.filter(({ src }) => !/\bfournisseurOnnx\(/.test(src)).map((s) => s.f);
    expect(sansNumero, "ces moteurs ouvrent DirectML sans le numéro de la carte").toEqual([]);
    // ET CHACUN LUI PASSE LE RÉGLAGE DU NŒUD : sans lui, une carte nommée prendrait la carte retenue
    // par défaut, en silence, au lieu d'être trouvée ou refusée.
    const sansReglage = dml.filter(({ src }) => !/\bfournisseurOnnx\(\s*\w+\s*,\s*\w+\s*\)/.test(src)).map((s) => s.f);
    expect(sansReglage, "ces moteurs ne passent pas le réglage du nœud à `fournisseurOnnx`").toEqual([]);
    // ET AUCUN FICHIER N'ÉCRIT `"dml"` EN DUR DANS SES FOURNISSEURS, table ou pas.
    const enDur = readdirSync(DOSSIER).filter((f) => f.endsWith(".cjs"))
      .filter((f) => /executionProviders\s*:\s*\[[^\]]*["']dml["']/.test(readFileSync(join(DOSSIER, f), "utf8")));
    expect(enDur).toEqual([]);
  });

  // DEMUCS ET L'ESTHÉTIQUE RESTENT AU PROCESSEUR, ET C'EST MESURÉ, PAS SUPPOSÉ. Remesurés le
  // 2026-12-05 sur la RTX 2060 (règle « haute performance »), et sur l'Intel UHD le 2026-10-26 :
  //   — Demucs n'y rend AUCUNE tranche. Six stems : `8007000E`, mémoire insuffisante, dans le nœud
  //     fusionné de DirectML. fp16 : aucune erreur, mais 4,6 Go dédiés et 29 Go de mémoire PARTAGÉE
  //     prise dans la RAM, plus de dix minutes sans rendre — un repli sur erreur ne le rattrape
  //     pas. Sur l'Intel, `887A0005`, le périphérique retiré.
  //   — L'esthétique tombe à `node_Reshape_2052` (`8007023E`) sur les deux cartes : les 160 `Reshape`
  //     du modèle livré portent `allowzero=1`, que DirectML refuse. Une copie à `allowzero=0` passe ;
  //     elle n'est pas livrée.
  // OFFRIR « CALCUL » À L'UN D'EUX DONNERAIT UNE OPTION QUI CASSE, ou qui prend la RAM du reste de la
  // machine. Rouvrir la carte suppose un autre modèle : ce cas tombe alors, et sa raison avec.
  it("DEMUCS ET L'ESTHÉTIQUE N'OUVRENT QUE LE PROCESSEUR, ET LEURS NŒUDS N'OFFRENT PAS DE « CALCUL »", () => {
    const moteurs = ["demucs.cjs", "esthetique.cjs"].map((f) => ({ f, src: readFileSync(join(DOSSIER, f), "utf8") }));
    const ouverts = moteurs
      .filter(({ src }) => !/executionProviders\s*:\s*\[\s*["']cpu["']\s*\]/.test(src) || /["']dml["']|\bfournisseurOnnx\(|FOURNISSEURS/.test(src))
      .map((m) => m.f);
    expect(ouverts, "ces moteurs peuvent ouvrir autre chose que le processeur").toEqual([]);
    const PLUGINS = join(DOSSIER, "..", "src", "plugins");
    const noeuds = readdirSync(PLUGINS).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => ({ f, src: readFileSync(join(PLUGINS, f), "utf8") }))
      .filter(({ src }) => /\b(?:separerDemucs|noterTrancheEsthetique)\(/.test(src));
    expect(noeuds.map((n) => n.f).sort(), "les nœuds de Demucs et de l'esthétique ne sont plus trouvés").toEqual(["esthetique.ts", "separation.ts"]);
    const offrent = noeuds.filter(({ src }) => /\bparametreCalcul(?:DirectML)?\b|nom:\s*"Calcul"/.test(src)).map((n) => n.f);
    expect(offrent, "ces nœuds offrent un réglage « Calcul » que leur moteur ne peut pas suivre").toEqual([]);
  });
});

describe("la carte de DirectML : celle que le système désigne comme la plus performante", () => {
  // LA LISTE RELEVÉE LE 2026-12-04 sur la machine de développement, par `app.getGPUInfo("basic")` dans
  // Electron 43.8.3 : l'ordre est celui d'`EnumAdapters1`, le `deviceId` de DirectML, et la RTX y
  // porte `gpuPreference: 3`. `"dml"` sans numéro prenait l'adaptateur 0, l'Intel.
  const MACHINE_DE_DEVELOPPEMENT = [
    { deviceString: "Intel(R) UHD Graphics", gpuPreference: 2, vendorId: 32902 },
    { deviceString: "NVIDIA GeForce RTX 2060", gpuPreference: 3, vendorId: 4318 },
    { deviceString: "Intel(R) UHD Graphics", gpuPreference: 0, vendorId: 32902 },
    { deviceString: "Microsoft Basic Render Driver", gpuPreference: 0, vendorId: 5140 },
  ];

  it("LA CARTE HAUTE PERFORMANCE EST RETENUE, ET NON L'ADAPTATEUR 0", () => {
    expect(calcul.choisirCarteDirectML(MACHINE_DE_DEVELOPPEMENT)).toEqual({ deviceId: 1, nom: "NVIDIA GeForce RTX 2060" });
  });

  it("SANS CARTE DÉSIGNÉE, OU SANS LISTE, L'ADAPTATEUR 0, celui d'avant", () => {
    const sansHautePerformance = MACHINE_DE_DEVELOPPEMENT.map((c) => ({ ...c, gpuPreference: c.gpuPreference === 3 ? 0 : c.gpuPreference }));
    for (const liste of [sansHautePerformance, [], undefined, null, "?"]) {
      expect(calcul.choisirCarteDirectML(liste), String(liste)).toEqual({ deviceId: 0, nom: null });
    }
  });

  it("« dml » PORTE LE NUMÉRO RETENU, et les autres fournisseurs passent tels quels", async () => {
    await calcul.armerCarteDirectML(() => Promise.resolve({ gpuDevice: MACHINE_DE_DEVELOPPEMENT }));
    expect(await calcul.fournisseurOnnx("dml")).toEqual({ name: "dml", deviceId: 1 });
    expect(await calcul.fournisseurOnnx("cpu")).toBe("cpu");
    expect(calcul.calculAutomatique().carteDirectML).toEqual({ deviceId: 1, nom: "NVIDIA GeForce RTX 2060" });
  });

  it("UNE SESSION DEMANDÉE AVANT LA RÉPONSE DE CHROMIUM ATTEND LE CHOIX, au lieu de partir sur l'adaptateur 0", async () => {
    let rendre: (v: unknown) => void = () => {};
    calcul.armerCarteDirectML(() => new Promise((r) => (rendre = r)));
    const demandee = calcul.fournisseurOnnx("dml");
    rendre({ gpuDevice: MACHINE_DE_DEVELOPPEMENT });
    expect(await demandee).toEqual({ name: "dml", deviceId: 1 });
  });

  it("UNE LISTE QUI ÉCHOUE OU NE RÉPOND PAS LAISSE L'ADAPTATEUR 0, et le dit", async () => {
    const echec = await calcul.armerCarteDirectML(() => {
      throw new Error("GPU process indisponible");
    });
    expect(echec).toMatchObject({ deviceId: 0, nom: null, erreur: "GPU process indisponible" });
    const muette = await calcul.armerCarteDirectML(() => new Promise(() => {}), 20);
    expect(muette).toMatchObject({ deviceId: 0, nom: null, erreur: "pas de réponse en 20 ms" });
    expect(await calcul.fournisseurOnnx("dml")).toEqual({ name: "dml", deviceId: 0 });
  });

  it("UN PROCESSUS DE CALCUL CHOISIT COMME LE PRINCIPAL, dont il reçoit la préférence et les cartes", async () => {
    calcul.poserCalculAutomatique("processeur", "windows");
    await calcul.armerCarteDirectML(() => ({ gpuDevice: MACHINE_DE_DEVELOPPEMENT }));
    // CE QUI VOYAGE SE RECOPIE : l'état passe par le même clonage que `postMessage`.
    const recu = structuredClone(await calcul.etatDuCalcul());
    calcul.poserCalculAutomatique("auto", "linux");
    await calcul.armerCarteDirectML(() => ({ gpuDevice: [] }));
    calcul.reprendreEtatDuCalcul(recu);
    expect(calcul.fournisseurDirectML("auto")).toBe("processeur");
    expect(await calcul.fournisseurOnnx("dml")).toEqual({ name: "dml", deviceId: 1 });
    expect(await calcul.fournisseurOnnx("dml", "carte:Intel(R) UHD Graphics")).toEqual({ name: "dml", deviceId: 0 });
  });

  describe("une carte nommée par le nœud, décision de Fabien du 2026-12-05", () => {
    const INTEL = "carte:Intel(R) UHD Graphics";
    const RTX = "carte:NVIDIA GeForce RTX 2060";

    it("LA LISTE OFFERTE ÉCARTE LE RENDU LOGICIEL ET LE CIRCUIT LISTÉ DEUX FOIS, chacun gardant son numéro DirectML", () => {
      expect(calcul.listerCartesDirectML(MACHINE_DE_DEVELOPPEMENT)).toEqual([
        { deviceId: 0, nom: "Intel(R) UHD Graphics" },
        { deviceId: 1, nom: "NVIDIA GeForce RTX 2060" },
      ]);
      for (const liste of [[], undefined, null, "?", [{}, { deviceString: "  " }]]) {
        expect(calcul.listerCartesDirectML(liste), JSON.stringify(liste)).toEqual([]);
      }
    });

    it("L'INSPECTEUR REÇOIT LA VALEUR À ENREGISTRER, LE NOM, ET LA CARTE RETENUE PAR DÉFAUT", async () => {
      await calcul.armerCarteDirectML(() => ({ gpuDevice: MACHINE_DE_DEVELOPPEMENT }));
      expect(await calcul.cartesDirectML()).toEqual([
        { valeur: INTEL, nom: "Intel(R) UHD Graphics", deviceId: 0, hautePerformance: false },
        { valeur: RTX, nom: "NVIDIA GeForce RTX 2060", deviceId: 1, hautePerformance: true },
      ]);
    });

    it("UNE CARTE NOMMÉE DONNE SON NUMÉRO, quelle que soit la carte retenue par défaut", async () => {
      await calcul.armerCarteDirectML(() => ({ gpuDevice: MACHINE_DE_DEVELOPPEMENT }));
      expect(await calcul.fournisseurOnnx("dml", INTEL)).toEqual({ name: "dml", deviceId: 0 });
      expect(await calcul.fournisseurOnnx("dml", RTX)).toEqual({ name: "dml", deviceId: 1 });
      // Le processeur reste le processeur, et un réglage ordinaire garde la carte retenue.
      expect(await calcul.fournisseurOnnx("cpu", INTEL)).toBe("cpu");
      expect(await calcul.fournisseurOnnx("dml", "carte")).toEqual({ name: "dml", deviceId: 1 });
    });

    it("ELLE PASSE PAR LA TABLE COMME « CARTE », SANS REPLI, et l'emporte sur `config.json`", () => {
      calcul.poserCalculAutomatique("processeur", "windows");
      expect(calcul.fournisseurDirectML(RTX)).toBe("carte");
    });

    it("UNE CARTE ABSENTE DE LA MACHINE EST REFUSÉE, et le refus nomme celles qui y sont", async () => {
      await calcul.armerCarteDirectML(() => ({ gpuDevice: MACHINE_DE_DEVELOPPEMENT }));
      await expect(calcul.fournisseurOnnx("dml", "carte:AMD Radeon RX 7900")).rejects.toThrow(
        "La carte « AMD Radeon RX 7900 » n'est pas sur cette machine, qui porte : Intel(R) UHD Graphics, NVIDIA GeForce RTX 2060.",
      );
    });

    it("SANS LISTE — SOUS LINUX, OU QUAND CHROMIUM N'A PAS RÉPONDU —, TOUTE CARTE NOMMÉE EST REFUSÉE", async () => {
      await calcul.armerCarteDirectML(() => {
        throw new Error("GPU process indisponible");
      });
      expect(await calcul.cartesDirectML()).toEqual([]);
      await expect(calcul.fournisseurOnnx("dml", RTX)).rejects.toThrow("où DirectML ne voit aucune carte");
    });
  });
});
