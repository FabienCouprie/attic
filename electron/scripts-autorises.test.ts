// electron/scripts-autorises.test.ts — Quel script Python ou Julia a le droit de s'executer.
//
// ═══ LE DEFAUT, RELEVE PAR UNE REVUE LE 2026-10-27 ═══
//
// « Un projet recu ne peut plus executer de code que par un script Python ou Julia. Ce script
// s'execute au premier Lancer, sans confirmation, avec tous les droits de l'utilisateur. »
//
// CES CAS TIENNENT LA LISTE ET LE BRANCHEMENT. La boite native elle-meme ne se clique pas sous Node ;
// ce qui peut se tromper ici est ce qu'elle laisse passer sans etre posee.
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { createHash } from "crypto";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const S = require("./scripts-autorises.cjs");

let dossier = "";
let fichier = "";
beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), "attic-scripts-"));
  fichier = join(dossier, "scripts-autorises.json");
  S.memoriserLesScripts(fichier);
});
// CHAQUE CAS EFFACE LE DOSSIER QU'IL A RECU, meme quand il tombe : `afterEach` court apres un echec.
// Releve le 2026-11-19 : sans lui, chaque passage laissait douze dossiers `attic-scripts-*` dans le
// dossier temporaire du systeme, 3 602 sur la machine de developpement depuis le 27 octobre.
// La liste est d'abord detachee du fichier, car `ecrire()` recree son dossier par `mkdirSync`. Et le
// chemin efface est celui que `mkdtempSync` a rendu, jamais un `dirname` de `fichier` : si la creation
// a leve au premier cas, `fichier` vaut "" et son dossier serait le dossier courant.
afterEach(() => {
  S.memoriserLesScripts(null);
  if (dossier) rmSync(dossier, { recursive: true, force: true });
  dossier = "";
});

describe("la liste des scripts autorises", () => {
  it("UN SCRIPT INCONNU N'EST PAS AUTORISE, et c'est ce qui fait poser la question", () => {
    expect(S.scriptAutorise("print('bonjour')")).toBe(false);
  });

  it("L'AUTORISATION PORTE SUR LE CONTENU : un caractere change la retire", () => {
    S.autoriserScript("print('bonjour')");
    expect(S.scriptAutorise("print('bonjour')")).toBe(true);
    expect(S.scriptAutorise("print('bonjour') ")).toBe(false);
  });

  it("L'EMPREINTE EST LE SHA-256 DU SCRIPT", () => {
    const h = createHash("sha256").update("x = 1", "utf8").digest("hex");
    expect(S.empreinteDuScript("x = 1")).toBe(h);
    expect(S.autoriserScript("x = 1")).toBe(h);
  });

  it("SURVIT A UN REDEMARRAGE : la liste se relit du fichier ecrit", () => {
    S.autoriserScript("import os");
    expect(existsSync(fichier)).toBe(true);
    S.memoriserLesScripts(null);
    expect(S.scriptAutorise("import os"), "la liste n'a pas ete videe : le cas ne prouverait rien").toBe(false);
    S.memoriserLesScripts(fichier);
    expect(S.scriptAutorise("import os")).toBe(true);
  });

  it("UN FICHIER EDITE A LA MAIN NE DECLARE QUE DES EMPREINTES : un texte quelconque est ignore", () => {
    writeFileSync(fichier, JSON.stringify(["print('pas une empreinte')", "a".repeat(64), "z".repeat(64)]));
    expect(S.memoriserLesScripts(fichier), "seule la forme hexadecimale de 64 caracteres passe").toBe(1);
  });

  it("EST BORNEE : au-dela du plafond, la plus ancienne tombe", () => {
    S.autoriserScript("le plus ancien");
    for (let i = 0; i < S.EMPREINTES_GARDEES; i++) S.autoriserScript(`script ${i}`);
    expect(S.scriptAutorise("le plus ancien")).toBe(false);
    expect(S.scriptAutorise(`script ${S.EMPREINTES_GARDEES - 1}`)).toBe(true);
    expect(JSON.parse(readFileSync(fichier, "utf8"))).toHaveLength(S.EMPREINTES_GARDEES);
  });
});

// ═══ RETOUCHER N'EST PAS ECRIRE, RELEVE PAR UNE REVUE LE 2026-12-22 ═══
//
// `scripts:ecrit-ici` inscrivait tout texte que l'editeur lui envoyait, et l'editeur envoyait tout
// texte qui differait du reglage en place : un script recu, retouche d'un caractere, s'autorisait en
// entier. La porte recoit donc aussi le texte REMPLACE, et c'est lui qui decide.
describe("ce qui s'inscrit comme ecrit ici", () => {
  const RECU = "import os\nos.remove('x')\nchemin = 'a'";
  const RETOUCHE = RECU.replace("'a'", "'b'");

  it("LA RETOUCHE D'UN SCRIPT RECU, JAMAIS MONTRE, N'INSCRIT RIEN : la boite se posera", () => {
    expect(S.inscrireEcritIci(RETOUCHE, RECU)).toBeNull();
    expect(S.scriptAutorise(RETOUCHE), "un script recu s'est autorise par une retouche").toBe(false);
    expect(existsSync(fichier), "le refus a ecrit la liste").toBe(false);
  });

  it("UNE FOIS LE SCRIPT RECU LU ET ACCEPTE, SA RETOUCHE S'INSCRIT, et la chaine tient", () => {
    S.autoriserScript(RECU);
    expect(S.inscrireEcritIci(RETOUCHE, RECU)).toBe(S.empreinteDuScript(RETOUCHE));
    expect(S.inscrireEcritIci(`${RETOUCHE}\nprint(1)`, RETOUCHE)).toBe(S.empreinteDuScript(`${RETOUCHE}\nprint(1)`));
    expect(S.scriptAutorise(`${RETOUCHE}\nprint(1)`)).toBe(true);
  });

  it("UN TEXTE TAPE SUR UN EDITEUR VIDE S'INSCRIT : il n'y avait rien a recevoir", () => {
    expect(S.inscrireEcritIci("x = 1", "")).toBe(S.empreinteDuScript("x = 1"));
    expect(S.inscrireEcritIci("y = 2", " \n\t")).toBe(S.empreinteDuScript("y = 2"));
  });

  it("UNE RETOUCHE REFUSEE NE FAIT PAS PASSER LA SUIVANTE : l'etat d'avant reste inconnu", () => {
    expect(S.inscrireEcritIci(RETOUCHE, RECU)).toBeNull();
    expect(S.inscrireEcritIci(`${RETOUCHE}\nprint(1)`, RETOUCHE)).toBeNull();
  });

  it.each([[undefined], [null], [0], [{}]])("UN AVANT QUI N'EST PAS UN TEXTE (%j) REFUSE, au lieu de valoir « vide »", (avant) => {
    expect(S.inscrireEcritIci("x = 1", avant)).toBeNull();
    expect(S.scriptAutorise("x = 1")).toBe(false);
  });

  it("UN SCRIPT QUI N'EST PAS UN TEXTE REFUSE", () => {
    expect(S.inscrireEcritIci({ code: "x" }, "")).toBeNull();
  });
});

describe("la question posee avant un script inconnu", () => {
  it("MONTRE LE SCRIPT, son nombre de lignes et son empreinte entiere", () => {
    const code = "import os\nos.remove('x')";
    const q = S.questionPourScript("python", code, false);
    expect(q.detail).toContain("os.remove('x')");
    expect(q.detail).toContain("2 ligne(s)");
    expect(q.detail).toContain(S.empreinteDuScript(code));
    expect(q.boutons, "Annuler doit etre le second bouton, celui par defaut").toEqual(["Exécuter", "Annuler"]);
  });

  it("DIT CE QU'UN SCRIPT PEUT FAIRE, sans l'adoucir", () => {
    expect(S.questionPourScript("julia", "x", false).detail).toContain("supprimer vos fichiers");
    expect(S.questionPourScript("julia", "x", true).detail).toContain("delete your files");
  });

  it("UN SCRIPT LONG EST TRONQUE, ET LE DIT", () => {
    const code = Array.from({ length: S.LIGNES_MONTREES + 5 }, (_, i) => `ligne_${i} = ${i}`).join("\n");
    const q = S.questionPourScript("python", code, false);
    expect(q.detail).toContain(`ligne_${S.LIGNES_MONTREES - 1}`);
    expect(q.detail).not.toContain(`ligne_${S.LIGNES_MONTREES} `);
    expect(q.detail).toContain("5 ligne(s) de plus");
  });
});

describe("le branchement dans le processus principal", () => {
  const main = readFileSync(new URL("main.cjs", import.meta.url), "utf8");
  // TOUS LES MODULES DU PRINCIPAL, ET NON `main.cjs` SEUL : les deux gestionnaires vivent dans
  // `ipc-scripts.cjs` depuis le 2026-11-08, et un garde qui ne lirait qu'un fichier les perdrait au
  // prochain déplacement en criant « introuvable », ou pire, en lisant une copie restée en arrière.
  const dossier = new URL(".", import.meta.url);
  const principal = readdirSync(dossier)
    .filter((f) => f.endsWith(".cjs") && f !== "preload.cjs")
    .map((f) => readFileSync(new URL(f, dossier), "utf8"))
    .join("\n");

  for (const langage of ["python", "julia"]) {
    it(`« ${langage}:executer » DEMANDE L'AUTORISATION AVANT D'ECRIRE LE SCRIPT`, () => {
      const debut = principal.indexOf(`ipcMain.handle("${langage}:executer"`);
      expect(debut, "gestionnaire introuvable").toBeGreaterThan(-1);
      expect(principal.indexOf(`ipcMain.handle("${langage}:executer"`, debut + 1), "deux gestionnaires du même canal")
        .toBe(-1);
      const corps = principal.slice(debut, debut + 2500);
      const autorisation = corps.indexOf(`autorisationDuScript(event, "${langage}"`);
      const ecriture = corps.indexOf("scriptPath = ecrireFichierTemporaire(");
      expect(autorisation, "le gestionnaire ne demande plus l'autorisation").toBeGreaterThan(-1);
      expect(ecriture, "le gestionnaire n'ecrit plus son script : le cas doit etre revu").toBeGreaterThan(-1);
      expect(autorisation, "le script est ecrit avant d'avoir ete autorise").toBeLessThan(ecriture);
    });
  }

  it("« scripts:ecrit-ici » PASSE PAR `inscrireEcritIci`, avec le texte d'avant, et n'inscrit rien d'autre", () => {
    const debut = principal.indexOf('ipcMain.handle("scripts:ecrit-ici"');
    expect(debut, "gestionnaire introuvable").toBeGreaterThan(-1);
    const corps = principal.slice(debut, principal.indexOf("});", debut));
    expect(corps).toMatch(/\(_event, code, avant\)/);
    expect(corps).toMatch(/inscrireEcritIci\(code, avant\)/);
    expect(corps, "le gestionnaire inscrit sans regarder le texte d'avant").not.toMatch(/autoriserScript\(/);
  });

  it("LE PONT TRANSMET LE TEXTE D'AVANT : sans lui, toute declaration serait refusee", () => {
    const pont = readFileSync(new URL("preload.cjs", import.meta.url), "utf8");
    expect(pont).toMatch(/scriptsEcritIci: \(code, avant\) => ipcRenderer\.invoke\("scripts:ecrit-ici", code, avant\)/);
  });

  it("LA LISTE SE RELIT AU DEMARRAGE, sous userData", () => {
    expect(main).toMatch(/memoriserLesScripts\(path\.join\(app\.getPath\("userData"\), "scripts-autorises\.json"\)\)/);
  });
});
