// scripts/fusibles-electron.test.ts — Les trois fusibles que la publication coupe, et la copie sur
// laquelle `lancer-le-paquet.cjs` s'exerce. Voir l'en-tête de `scripts/fusibles-electron.cjs`.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const F = require("./fusibles-electron.cjs") as {
  FUSIBLES_COUPES: Record<string, number>;
  COUPE: number;
  OUVERT: number;
  SENTINELLE: Buffer;
  lireFusibles: (octets: Buffer) => number[];
  fusiblesNonCoupes: (octets: Buffer) => string[];
  cheminDeLaCopie: (executable: string) => string;
  copieAvecInspecteur: (executable: string, octets?: Buffer) => string;
};
const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Le dossier d'un paquet tel que `depuis` le résout. LA RÉFÉRENCE EST CE QU'ELECTRON-BUILDER CHARGE :
 * `app-builder-lib` et `@electron/fuses` sont résolus par sa chaîne, et non par le hissage de npm,
 * qui ne dit pas lequel il emploie (voir `imports-declares.test.ts`).
 */
const dossierDuPaquet = (nom: string, depuis: string) => dirname(require.resolve(`${nom}/package.json`, { paths: [depuis] }));
const APP_BUILDER_LIB = dossierDuPaquet("app-builder-lib", dossierDuPaquet("electron-builder", RACINE));
const FUSES = require(dossierDuPaquet("@electron/fuses", APP_BUILDER_LIB)) as {
  FuseV1Options: Record<string, number>;
  getCurrentFuseWire: (p: string) => Promise<Record<string, unknown>>;
};

/** Un binaire factice : du bruit, la sentinelle, le fil (version 1, neuf fusibles), du bruit. */
function binaire(etats: number[] = Array(9).fill(F.OUVERT), version = 1): Buffer {
  return Buffer.concat([Buffer.alloc(64, 0x41), F.SENTINELLE, Buffer.from([version, etats.length, ...etats]), Buffer.alloc(64, 0x42)]);
}
const coupes = (places: number[]) => Array.from({ length: 9 }, (_, i) => (places.includes(i) ? F.COUPE : F.OUVERT));

describe("les fusibles que la publication coupe", () => {
  it("SONT CEUX QUE package.json DEMANDE À ELECTRON-BUILDER, et rien d'autre", () => {
    const pkg = JSON.parse(readFileSync(join(RACINE, "package.json"), "utf8"));
    expect(pkg.build.electronFuses).toEqual(Object.fromEntries(Object.keys(F.FUSIBLES_COUPES).map((nom) => [nom, false])));
  });

  it("ELECTRON-BUILDER CONNAÎT CHACUN DE CES NOMS : une clé mal écrite serait ignorée sans un mot", () => {
    const source = readFileSync(join(APP_BUILDER_LIB, "out", "platformPackager.js"), "utf8");
    for (const nom of Object.keys(F.FUSIBLES_COUPES)) expect(source, nom).toContain(`fuses.${nom} != null`);
  });

  it("SE LISENT À LA PLACE QUE LEUR DONNE @electron/fuses, sur lequel electron-builder écrit", () => {
    const { FuseV1Options } = FUSES;
    const nomDuFusible = (nom: string) => nom.charAt(0).toUpperCase() + nom.slice(1);
    for (const [nom, place] of Object.entries(F.FUSIBLES_COUPES)) expect(FuseV1Options[nomDuFusible(nom)], nom).toBe(place);
  });

  it("LA LECTURE ÉGALE CELLE DE @electron/fuses sur le binaire d'Electron du dépôt", async () => {
    const binaireElectron = require("electron") as unknown as string;
    expect(existsSync(binaireElectron), `binaire d'Electron absent : ${binaireElectron}`).toBe(true);
    const reference = await FUSES.getCurrentFuseWire(binaireElectron);
    const lus = F.lireFusibles(readFileSync(binaireElectron));
    expect(lus.length).toBeGreaterThan(Math.max(...Object.values(F.FUSIBLES_COUPES)));
    expect(lus).toEqual(lus.map((_, i) => reference[i]));
    // Le binaire nu les garde ouverts : c'est pourquoi le lancement sur le dépôt s'en passe.
    expect(F.fusiblesNonCoupes(readFileSync(binaireElectron)).sort()).toEqual(Object.keys(F.FUSIBLES_COUPES).sort());
  });
});

describe("le jugement d'un binaire", () => {
  it("nomme chaque fusible resté ouvert, et rien quand les trois sont coupés", () => {
    expect(F.fusiblesNonCoupes(binaire()).sort()).toEqual(Object.keys(F.FUSIBLES_COUPES).sort());
    expect(F.fusiblesNonCoupes(binaire(coupes([0, 2, 3])))).toEqual([]);
    expect(F.fusiblesNonCoupes(binaire(coupes([0, 2])))).toEqual(["enableNodeCliInspectArguments"]);
    expect(F.fusiblesNonCoupes(binaire(coupes([0, 2, 3, 1, 7])))).toEqual([]);
  });

  it("TIENT POUR OUVERT UN FUSIBLE QUE LE FIL NE PORTE PAS, et refuse un fil inconnu", () => {
    expect(F.fusiblesNonCoupes(binaire([F.COUPE, F.COUPE, F.COUPE]))).toEqual(["enableNodeCliInspectArguments"]);
    expect(() => F.lireFusibles(binaire(coupes([]), 2))).toThrow(/version du fil/);
    expect(() => F.lireFusibles(Buffer.alloc(256, 0x41))).toThrow(/aucun fil/);
  });

  it("JUGE CHAQUE FIL d'un binaire qui en porte deux", () => {
    const deux = Buffer.concat([binaire(coupes([0, 2, 3])), binaire(coupes([0, 2]))]);
    expect(F.fusiblesNonCoupes(deux)).toEqual(["enableNodeCliInspectArguments"]);
  });
});

describe("la copie de contrôle", () => {
  it("SE POSE À CÔTÉ DE L'EXÉCUTABLE, pour trouver ses ressources", () => {
    expect(F.cheminDeLaCopie(join("C:", "Attic", "Attic.exe"))).toBe(join("C:", "Attic", "Attic-controle.exe"));
    expect(F.cheminDeLaCopie(join("opt", "attic", "attic"))).toBe(join("opt", "attic", "attic-controle"));
  });

  it("ROUVRE L'INSPECTEUR SUR LA COPIE SEULE : l'original et les autres fusibles ne changent pas", () => {
    const dossier = mkdtempSync(join(tmpdir(), "attic-fusibles-"));
    try {
      const exe = join(dossier, "Attic.exe");
      const original = binaire(coupes([0, 2, 3]));
      writeFileSync(exe, original);
      const copie = F.copieAvecInspecteur(exe);
      expect(copie).toBe(join(dossier, "Attic-controle.exe"));
      expect(readFileSync(exe).equals(original), "l'original a changé").toBe(true);
      const attendu = coupes([0, 2]);
      expect(F.lireFusibles(readFileSync(copie))).toEqual(attendu);
      expect(F.fusiblesNonCoupes(readFileSync(copie))).toEqual(["enableNodeCliInspectArguments"]);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});
