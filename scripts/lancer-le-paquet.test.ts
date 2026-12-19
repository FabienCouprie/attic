// scripts/lancer-le-paquet.test.ts — Ce que le lancement du paquet construit tient pour une faute.
//
// LE LANCEMENT LUI-MÊME NE SE REJOUE PAS ICI : il demande le binaire d'Electron et une fenêtre. Il
// tourne dans l'intégration, sur le dépôt, et dans la publication, sur l'application construite. Ce
// fichier tient ce qui se juge sans lancer : la lecture du relevé, et la forme du lancement.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { juger, jugerFusibles, adresseInspecteur, argumentsDeLancement, MINIMUM_FONCTIONS } = require("./lancer-le-paquet.cjs") as {
  juger: (releve: unknown, attendu: { noms: string[]; version: string; empaquete: boolean }) => string[];
  jugerFusibles: (nonCoupes: string[]) => string[];
  adresseInspecteur: (texte: string) => string | null;
  argumentsDeLancement: (o: { app: string | null; profil: string; sansBacASable: boolean }) => string[];
  MINIMUM_FONCTIONS: number;
};

const ATTENDU = { noms: ["a", "b"], version: "5.1.3", empaquete: true };
const APP = "C:\\Attic\\resources\\app";

/** Le relevé d'un paquet sain, que chaque cas abîme en un point. */
function sain() {
  return {
    modules: {
      a: { resolu: `${APP}\\node_modules\\a\\index.js`, dansLePaquet: true },
      b: { resolu: `${APP}\\node_modules\\b\\index.js`, dansLePaquet: true },
    },
    fenetre: true, adresse: `file:///${APP}/dist/index.html`, empaquete: true, version: "5.1.3",
    ressources: "C:\\Attic\\resources", exemples: 34,
    page: { montee: true, protocole: "file:", fonctions: 100, travail: "C:\\Users\\x\\Attic", exemples: "C:\\Attic\\resources\\exemples",
      calcul: "Paquet midi-model introuvable : C:\\Attic" },
  };
}
type Releve = ReturnType<typeof sain>;
const abime = (retouche: (r: Releve) => void) => { const r = sain(); retouche(r); return juger(r, ATTENDU); };

describe("le jugement d'un lancement", () => {
  it("ne trouve rien à redire à un paquet sain", () => {
    expect(juger(sain(), ATTENDU)).toEqual([]);
  });

  it("nomme le module qui ne se charge pas, avec ce que Node en a dit", () => {
    expect(abime((r) => { (r.modules as Record<string, unknown>).b = { erreur: "Cannot find module 'b'" }; }))
      .toEqual(["b ne se charge pas dans le paquet : Cannot find module 'b'"]);
  });

  it("REFUSE UN MODULE CHARGÉ D'AILLEURS QUE DE L'APPLICATION", () => {
    // Un Electron empaqueté ne cherche pas au-dessus de `resources/` : mesuré, il rend « Cannot find
    // module ». Lancé nu sur un dossier, il remonte comme Node, et un module trouvé plus haut SE
    // CHARGE. Le jugement ne dépend pas de la forme lancée : hors de l'application, c'est une faute.
    expect(abime((r) => { r.modules.a = { resolu: "D:\\a\\attic\\node_modules\\a\\index.js", dansLePaquet: false }; }))
      .toEqual(["a se charge hors du paquet, depuis D:\\a\\attic\\node_modules\\a\\index.js"]);
  });

  it("dit qu'un module attendu n'a pas été éprouvé, plutôt que de le tenir pour chargé", () => {
    expect(abime((r) => { delete (r.modules as Record<string, unknown>).a; })).toEqual(["a : non éprouvé"]);
  });

  it("exige l'exécutable construit quand c'est lui qu'on lance, et pas autrement", () => {
    expect(abime((r) => { r.empaquete = false; })).toEqual(["l'exécutable lancé ne se tient pas pour empaqueté"]);
    const surLeDepot = sain();
    surLeDepot.empaquete = false;
    expect(juger(surLeDepot, { ...ATTENDU, empaquete: false })).toEqual([]);
  });

  it("refuse une autre version que celle du paquet", () => {
    expect(abime((r) => { r.version = "5.1.2"; })).toEqual(["la version lancée est 5.1.2, celle du paquet est 5.1.3"]);
  });

  it("dit qu'aucune fenêtre ne s'est ouverte", () => {
    expect(abime((r) => { r.fenetre = false; })).toEqual(["aucune fenêtre ne s'est ouverte"]);
  });

  it("dit que la page ne s'est pas montée, et d'où elle venait", () => {
    expect(abime((r) => { r.page.montee = false; r.adresse = "data:text/html,Build introuvable"; }))
      .toEqual(["la page ne s'est pas montée (data:text/html,Build introuvable)"]);
  });

  it("refuse une page qui ne vient pas du disque", () => {
    expect(abime((r) => { r.page.protocole = "http:"; })).toEqual(["la page vient de « http: » et non de « file: »"]);
  });

  it("lit un pont vide comme un préchargement qui a échoué", () => {
    expect(abime((r) => { r.page.fonctions = 0; }))
      .toEqual([`window.api porte 0 fonction(s), il en faut plus de ${MINIMUM_FONCTIONS} : le préchargement a échoué`]);
  });

  it("exige que l'aller-retour par le pont rende un dossier", () => {
    expect(abime((r) => { (r.page as { travail: unknown }).travail = null; }))
      .toEqual(["l'aller-retour par le pont n'a pas rendu de dossier de travail : null"]);
    expect(abime((r) => { r.page.travail = "erreur : No handler registered"; })).toHaveLength(1);
  });

  it("exige les exemples livrés, présents et non vides", () => {
    expect(abime((r) => { (r.page as { exemples: unknown }).exemples = null; }))
      .toEqual(["le dossier des exemples livrés est introuvable : null"]);
    expect(abime((r) => { r.exemples = 0; }))
      .toEqual(["le dossier des exemples livrés est vide : C:\\Attic\\resources\\exemples"]);
  });

  it("exige qu'un processus de calcul réponde par la voix de son moteur, modèle présent ou non", () => {
    expect(abime((r) => { r.page.calcul = "ouvert"; })).toEqual([]);
    expect(abime((r) => { r.page.calcul = "Le moteur midi-model (SkyTNT) s'est arrêté pendant son calcul (code 1)."; }))
      .toEqual(["le processus de calcul de midi-model n'a pas répondu : \"Le moteur midi-model (SkyTNT) s'est arrêté pendant son calcul (code 1).\""]);
    expect(abime((r) => { (r.page as { calcul: unknown }).calcul = null; })).toHaveLength(1);
  });

  it("tient un relevé qui n'a pas abouti pour une faute, et non pour un paquet sain", () => {
    expect(juger(null, ATTENDU)).toEqual(["le relevé n'a pas abouti : rien n'est revenu"]);
    expect(juger({ erreur: "l'inspecteur ne s'est pas ouvert" }, ATTENDU))
      .toEqual(["le relevé n'a pas abouti : l'inspecteur ne s'est pas ouvert"]);
  });

  it("rend toutes les fautes d'un coup", () => {
    const fautes = abime((r) => {
      (r.modules as Record<string, unknown>).a = { erreur: "x" };
      r.page.fonctions = 3;
      r.exemples = 0;
    });
    expect(fautes).toHaveLength(3);
  });
});

describe("les fusibles de l'exécutable construit", () => {
  it("NOMME CHAQUE FUSIBLE RESTÉ OUVERT, et rien quand les trois sont coupés", () => {
    expect(jugerFusibles([])).toEqual([]);
    const fautes = jugerFusibles(["runAsNode", "enableNodeCliInspectArguments"]);
    expect(fautes).toHaveLength(2);
    expect(fautes[0]).toContain("« runAsNode »");
    expect(fautes[1]).toContain("« enableNodeCliInspectArguments »");
  });
});

describe("la forme du lancement", () => {
  it("lit l'adresse de l'inspecteur dans ce que l'exécutable écrit", () => {
    const journal = "\nDebugger listening on ws://127.0.0.1:58302/123ad28c-3b83\nFor help, see: https://nodejs.org/learn\n";
    expect(adresseInspecteur(journal)).toBe("ws://127.0.0.1:58302/123ad28c-3b83");
    expect(adresseInspecteur("[attic] main.cjs loaded")).toBeNull();
  });

  it("LANCE TOUJOURS SUR UN PROFIL DONNÉ, jamais sur celui de l'application installée", () => {
    for (const app of [null, "E:\\depot"]) {
      const args = argumentsDeLancement({ app, profil: "C:\\tmp\\profil", sansBacASable: false });
      expect(args).toContain("--user-data-dir=C:\\tmp\\profil");
      expect(args[0], "l'inspecteur se demande avant le chemin de l'application").toBe("--inspect-brk=0");
      expect(args).not.toContain("--no-sandbox");
    }
    expect(argumentsDeLancement({ app: "E:\\depot", profil: "p", sansBacASable: false })[1]).toBe("E:\\depot");
    expect(argumentsDeLancement({ app: null, profil: "p", sansBacASable: true })).toContain("--no-sandbox");
  });
});
