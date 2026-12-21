// electron/reglages-surs.test.ts — Le processus principal ne rouvre aucune porte que la liste de
// sécurité d'Electron demande de garder fermée.
//
// ═══ CE QUE CE FICHIER GARDE ═══
//
// Décision D6-A de Fabien du 2026-12-13. Relevé ce jour-là, en lisant `electron/` : aucun de ces
// réglages n'est posé, et rien ne l'empêchait. `navigation-et-pont.test.ts` tient déjà
// `nodeIntegration`, `nodeIntegrationInSubFrames`, `webviewTag` et `navigateOnDragDrop` à `true`,
// `sandbox: false`, et `sandbox: true` pour une fenêtre préchargée. Ce fichier tient le reste :
//
//   · LES RÉGLAGES D'UNE FENÊTRE : `webSecurity: false`, `allowRunningInsecureContent`,
//     `experimentalFeatures`, `nodeIntegrationInWorker` à `true`, tout `enableBlinkFeatures`,
//     `contextIsolation: false` ; et `contextIsolation: true` écrit dans toute fenêtre préchargée ;
//   · LES COMMUTATEURS DE CHROMIUM qui affaiblissent la sécurité. Deux modules en posent, le choix de
//     l'affichage (`affichage-linux.cjs`), par une liste fermée qui ne rend que `ozone-platform`, et
//     celui de la carte graphique (`carte-graphique.cjs`), qui ne pose que `force_high_performance_gpu` ;
//   · LA CONFIANCE ACCORDÉE À UN CERTIFICAT refusé (`certificate-error`, `setCertificateVerifyProc`) ;
//   · UN SCHÉMA QUI PASSERAIT AU-DESSUS DE LA CSP (`bypassCSP: true`).
//
// LES SOURCES SONT LUES COMMENTAIRES ÔTÉS : un en-tête qui nomme un réglage pour l'interdire n'est
// pas le réglage. Le dernier cas éprouve cet effacement lui-même.
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";

const require_ = createRequire(import.meta.url);
const { optionsDAffichage } = require_("./affichage-linux.cjs");
const { demanderLaCarteRapide } = require_("./carte-graphique.cjs");

/** Le code seul : un nom cité en commentaire n'est pas un réglage. Même lecture que `navigation-et-pont.test.ts`. */
const codeSeul = (texte: string) => texte
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/(\s)\/\/.*$/, "$1")).join("\n");
const lire = (nom: string) => readFileSync(new URL(nom, import.meta.url), "utf8");
const MODULES = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".cjs"));
const CODES = MODULES.map((nom) => ({ nom, code: codeSeul(lire(`./${nom}`)) }));

/** Chaque occurrence d'un motif, nommée par son module, pour qu'un échec dise où. */
const trouver = (motif: RegExp) => CODES.flatMap(({ nom, code }) => [...code.matchAll(motif)].map((m) => `${nom} : ${m[0]}`));

/** Les commutateurs de Chromium qui affaiblissent la sécurité de l'application. */
const COMMUTATEURS_INTERDITS = [
  "disable-web-security", "no-sandbox", "ignore-certificate-errors", "ignore-certificate-errors-spki-list",
  "allow-file-access-from-files", "allow-running-insecure-content", "disable-site-isolation-trials",
  "remote-debugging-port", "remote-allow-origins",
];

describe("les réglages d'une fenêtre", () => {
  it("AUCUN NE ROUVRE UNE PORTE : webSecurity, contenu non sûr, fonctions expérimentales, Blink, Node dans un ouvrier, isolation", () => {
    expect(trouver(/\bwebSecurity\s*[:=]\s*false\b/g), "webSecurity: false").toEqual([]);
    expect(trouver(/\b(allowRunningInsecureContent|experimentalFeatures|nodeIntegrationInWorker)\s*[:=]\s*true\b/g)).toEqual([]);
    expect(trouver(/\benableBlinkFeatures\s*[:=]/g), "enableBlinkFeatures").toEqual([]);
    expect(trouver(/\bcontextIsolation\s*[:=]\s*false\b/g), "contextIsolation: false").toEqual([]);
  });

  it("TOUTE FENÊTRE PRÉCHARGÉE ÉCRIT contextIsolation: true", () => {
    let prechargees = 0;
    for (const { nom, code } of CODES) {
      for (const m of code.matchAll(/webPreferences:\s*\{[^}]*\}/g)) {
        if (!/preload:/.test(m[0])) continue;
        prechargees += 1;
        expect(m[0], nom).toMatch(/contextIsolation:\s*true/);
      }
    }
    expect(prechargees, "aucune fenêtre préchargée lue : ce cas ne garde plus rien").toBeGreaterThanOrEqual(2);
  });
});

describe("les commutateurs de Chromium", () => {
  it("AUCUN COMMUTATEUR QUI AFFAIBLIT LA SÉCURITÉ n'est nommé dans le code du processus principal", () => {
    const motif = new RegExp(`["'\`](--)?(${COMMUTATEURS_INTERDITS.join("|")})\\b`, "g");
    expect(trouver(motif)).toEqual([]);
  });

  it("DEUX MODULES EN POSENT : affichage-linux.cjs ne rend que ozone-platform, x11 ou wayland, et carte-graphique.cjs que la carte rapide", () => {
    const poses = trouver(/\.append(Switch|Argument)\(/g).map((l) => l.split(" : ")[0]);
    expect(poses, "un commutateur est posé ailleurs : le nommer ici après l'avoir relu").toEqual(["affichage-linux.cjs", "carte-graphique.cjs"]);
    const rendues = new Set<string>();
    for (const systeme of ["linux", "win32", "darwin"]) {
      for (const affichage of ["auto", "x11", "wayland", "no-sandbox", "", undefined, null, 42]) {
        for (const [nom, valeur] of optionsDAffichage(affichage, systeme)) rendues.add(`${nom}=${valeur}`);
      }
    }
    expect([...rendues].sort()).toEqual(["ozone-platform=wayland", "ozone-platform=x11"]);
    const cartes: unknown[] = [];
    demanderLaCarteRapide({ hasSwitch: () => false, appendSwitch: (...a: unknown[]) => { cartes.push(a); } });
    expect(cartes).toEqual([["force_high_performance_gpu"]]);
  });
});

describe("les certificats et les schémas", () => {
  it("PERSONNE NE FAIT CONFIANCE À UN CERTIFICAT REFUSÉ", () => {
    expect(trouver(/["']certificate-error["']/g), "un gestionnaire certificate-error").toEqual([]);
    expect(trouver(/\bsetCertificateVerifyProc\s*\(/g), "setCertificateVerifyProc").toEqual([]);
  });

  it("AUCUN SCHÉMA NE PASSE AU-DESSUS DE LA CSP", () => {
    expect(trouver(/\bbypassCSP\s*:\s*true\b/g)).toEqual([]);
    expect(trouver(/\bbypassCSP\s*:\s*false\b/g).length, "témoin : les schémas déclarés ne sont plus lus").toBeGreaterThanOrEqual(2);
  });
});

describe("la lecture elle-même", () => {
  it("LIT TOUS LES MODULES, ET ÔTE LES COMMENTAIRES SANS ÔTER LE CODE", () => {
    expect(MODULES.length, "electron/ n'est plus lu").toBeGreaterThanOrEqual(20);
    expect(MODULES).toContain("main.cjs");
    const lu = codeSeul([
      "// webSecurity: false",
      "/* enableBlinkFeatures: 'x' */",
      "const a = { webSecurity: false }; // commentaire",
    ].join("\n"));
    expect(lu).not.toMatch(/enableBlinkFeatures/);
    expect([...lu.matchAll(/webSecurity:\s*false/g)]).toHaveLength(1);
  });
});
