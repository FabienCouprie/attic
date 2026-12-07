// scripts/modules-du-paquet.test.ts — La liste réduite de la publication est ce que le processus principal requiert.
//
// CE QUE CE FICHIER GARDE. Avant de fabriquer l'installeur, la publication réduit `dependencies` à
// une liste écrite en dur et élague `node_modules`. La liste vit en trois exemplaires : les deux jobs
// de `.github/workflows/release.yml` et `scripts/build-electron.cjs`. Rien ne la reliait à ce que
// `electron/*.cjs` requiert : les deux concordaient, le 2026-12-06, parce que personne ne s'était
// trompé.
//
// LES DEUX SENS COMPTENT. Un paquet requis et absent de la liste donne une application publiée qui
// tombe chez la personne, parfois sans un mot : `main.cjs` requiert `electron-updater` dans un `try`
// dont le `catch` est vide. Un paquet listé que plus rien ne requiert part dans l'installeur pour
// rien, et `onnxruntime-node` pèse des centaines de mégaoctets.
//
// LA LISTE N'EST ÉCRITE NULLE PART ICI : elle se lit dans le code, des deux côtés.
import { afterEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const { requisPar, modulesRequis, listesReduites, verifierPaquet } = require("./modules-du-paquet.cjs") as {
  requisPar: (source: string) => { paquets: string[]; voisins: string[]; illisibles: string[] };
  modulesRequis: (dossier: string) => {
    fichiers: string[]; paquets: string[]; ou: Record<string, string[]>;
    voisins: { fichier: string; specifieur: string }[]; illisibles: { fichier: string; extrait: string }[];
  };
  listesReduites: (texte: string) => string[][];
  verifierPaquet: (dossierApp: string) => { problemes: string[]; requis: string[]; paquets: number };
};

const RACINE = join(__dirname, "..");
const lire = (chemin: string) => readFileSync(join(RACINE, chemin), "utf8");
const REQUIS = modulesRequis(join(RACINE, "electron"));

describe("la liste réduite de la publication", () => {
  it("EST CE QUE electron/*.cjs REQUIERT, NI PLUS NI MOINS, dans ses trois exemplaires", () => {
    const exemplaires = [
      ...listesReduites(lire(".github/workflows/release.yml")).map((liste, i) => ({ ou: `release.yml, bloc ${i + 1}`, liste })),
      ...listesReduites(lire("scripts/build-electron.cjs")).map((liste) => ({ ou: "scripts/build-electron.cjs", liste })),
    ];
    // Deux jobs et un script : un relevé qui n'en trouverait pas trois comparerait moins qu'il ne dit.
    const LIEUX = ["release.yml, bloc 1", "release.yml, bloc 2", "scripts/build-electron.cjs"];
    expect(exemplaires.map((e) => e.ou)).toEqual(LIEUX);
    // LES TROIS D'UN COUP, pour que l'écart dise lequel des exemplaires a bougé.
    expect(Object.fromEntries(exemplaires.map((e) => [e.ou, e.liste])), [
      "Une liste réduite n'est pas ce que le processus principal requiert.",
      `Requis par electron/*.cjs : ${REQUIS.paquets.join(", ")}.`,
      "Un paquet requis et absent de la liste manquera à l'application publiée ; un paquet listé que",
      "rien ne requiert part dans l'installeur pour rien. Accorder les trois exemplaires.",
    ].join("\n")).toEqual(Object.fromEntries(LIEUX.map((ou) => [ou, REQUIS.paquets])));
  });

  it("ne porte que des dépendances de production déclarées", () => {
    // La publication prend la version dans `dependencies` avant de réduire : un paquet requis qui
    // n'y serait pas partirait à la version qu'un hissage de npm a laissée là.
    const declarees = Object.keys((JSON.parse(lire("package.json")) as { dependencies: Record<string, string> }).dependencies);
    expect(REQUIS.paquets.filter((nom) => !declarees.includes(nom))).toEqual([]);
  });

  it("ne laisse dans electron/ aucun appel qu'elle ne sait pas lire", () => {
    // `require(nom)` désigne un module que le relevé ne peut pas connaître. Le garde le dit, plutôt
    // que de tenir pour complet un relevé qui ne l'est plus.
    expect(REQUIS.illisibles).toEqual([]);
  });

  it("lit vraiment le dossier, et y trouve ce qu'on sait y être", () => {
    // Sans ce cas, un relevé vide accorderait trois listes vides et passerait.
    // Des planchers, relevés à 50 fichiers et 94 fichiers voisins le 2026-12-06.
    expect(REQUIS.fichiers.length).toBeGreaterThan(40);
    expect(REQUIS.paquets.length).toBeGreaterThan(0);
    expect(REQUIS.ou["electron-updater"]).toEqual(["main.cjs"]);
    expect(REQUIS.voisins.length).toBeGreaterThan(60);
  });
});

describe("ce qu'une source requiert", () => {
  it("voit le require, le require.resolve et l'import dynamique, et ramène un sous-chemin à son paquet", () => {
    const source = [
      'const a = require("un");',
      'const b = require.resolve("@portee/deux/dist/x.js");',
      'const c = await import("trois/sous");',
      'const { d } = require("quatre", autre);',
    ].join("\n");
    expect(requisPar(source).paquets).toEqual(["@portee/deux", "quatre", "trois", "un"]);
  });

  it("écarte les modules de Node et ce que l'exécutable fournit", () => {
    const source = ['require("fs");', 'require("node:path");', 'require("fs/promises");', 'require("electron");'].join("\n");
    expect(requisPar(source)).toEqual({ paquets: [], voisins: [], illisibles: [] });
  });

  it("range à part les fichiers voisins", () => {
    expect(requisPar('require("./etat.cjs"); require("../scripts/x.json");').voisins).toEqual(["../scripts/x.json", "./etat.cjs"]);
  });

  it("ne prend pour un require ni un commentaire ni le contenu d'une chaîne", () => {
    const source = [
      '// const a = require("de-commentaire");',
      '/* require("de-bloc") */',
      'const texte = "require(\\"de-chaine\\")";',
      'const b = require("reel");',
    ].join("\n");
    expect(requisPar(source).paquets).toEqual(["reel"]);
  });

  it("REND CE QU'IL NE SAIT PAS LIRE, au lieu de le taire", () => {
    const r = requisPar(['require(nom);', "require(`./moteurs/${nom}.cjs`);", 'import(chemin + ".js");'].join("\n"));
    expect(r.paquets).toEqual([]);
    expect(r.illisibles).toHaveLength(3);
    expect(r.illisibles[0]).toContain("require(nom)");
  });
});

// ─── LE PAQUET CONSTRUIT, sur des arbres synthétiques ───

const temporaires: string[] = [];
afterEach(() => { for (const d of temporaires.splice(0)) rmSync(d, { recursive: true, force: true }); });

function poser(racine: string, chemin: string, contenu = "") {
  mkdirSync(dirname(join(racine, chemin)), { recursive: true });
  writeFileSync(join(racine, chemin), contenu);
}
const paquet = (dependances: Record<string, string> = {}, autres: Record<string, unknown> = {}) =>
  JSON.stringify({ name: "x", version: "1.0.0", dependencies: dependances, ...autres });

/**
 * Une application construite en miniature, sous un faux dépôt : `depot/release/deplie/resources/app`.
 * Son processus principal requiert `a`, qui dépend de `b` (posé sous `a`) et de `c` (hissé).
 */
function application(): { depot: string; app: string } {
  const depot = mkdtempSync(join(tmpdir(), "attic-modules-"));
  temporaires.push(depot);
  const app = join(depot, "release", "deplie", "resources", "app");
  poser(app, "package.json", JSON.stringify({ name: "attic", version: "9.9.9", main: "electron/main.cjs" }));
  poser(app, "electron/main.cjs", 'const a = require("a");\nconst voisin = require("./voisin.cjs");\n');
  poser(app, "electron/voisin.cjs", 'const fs = require("fs");\n');
  poser(app, "node_modules/a/package.json", paquet({ b: "*", c: "*" }));
  poser(app, "node_modules/a/node_modules/b/package.json", paquet());
  poser(app, "node_modules/c/package.json", paquet());
  return { depot, app };
}

describe("les modules d'une application construite", () => {
  it("ne signale rien quand tout y est, et compte la chaîne entière", () => {
    const { app } = application();
    expect(verifierPaquet(app)).toEqual({ problemes: [], requis: ["a"], paquets: 3 });
  });

  it("nomme le paquet requis qui manque", () => {
    const { app } = application();
    rmSync(join(app, "node_modules/a"), { recursive: true });
    expect(verifierPaquet(app).problemes).toEqual(["a, requis par le processus principal : absent du paquet"]);
  });

  it("nomme la dépendance d'une dépendance qui manque, et qui la demande", () => {
    const { app } = application();
    rmSync(join(app, "node_modules/c"), { recursive: true });
    expect(verifierPaquet(app).problemes).toEqual(["c, requis par a : absent du paquet"]);
  });

  it("NE PREND PAS POUR PRÉSENT CE QUI N'EST QUE DANS LE DÉPÔT, au-dessus du paquet", () => {
    // LE PIÈGE DE LA PUBLICATION : le paquet déplié vit sous `release/`, dans le dépôt, dont le
    // `node_modules` élagué porte justement les paquets requis. Node, en remontant, les y trouve.
    const { depot, app } = application();
    rmSync(join(app, "node_modules/c"), { recursive: true });
    poser(depot, "node_modules/c/package.json", paquet());
    expect(verifierPaquet(app).problemes).toEqual(["c, requis par a : absent du paquet"]);
  });

  it("ne prend pas un dossier sans package.json pour un paquet", () => {
    const { app } = application();
    rmSync(join(app, "node_modules/c/package.json"));
    expect(verifierPaquet(app).problemes).toEqual(["c, requis par a : absent du paquet"]);
  });

  it("n'exige pas une dépendance facultative", () => {
    const { app } = application();
    poser(app, "node_modules/c/package.json", paquet({ d: "*" }, { optionalDependencies: { d: "*" } }));
    expect(verifierPaquet(app).problemes).toEqual([]);
  });

  it("nomme le fichier voisin qui manque", () => {
    const { app } = application();
    rmSync(join(app, "electron/voisin.cjs"));
    expect(verifierPaquet(app).problemes).toEqual(["main.cjs requiert « ./voisin.cjs », absent du paquet"]);
  });

  it("refuse un appel qu'il ne sait pas lire", () => {
    const { app } = application();
    poser(app, "electron/voisin.cjs", "const m = require(process.env.MOTEUR);\n");
    expect(verifierPaquet(app).problemes).toEqual([
      "voisin.cjs : appel que ce contrôle ne sait pas lire, « require(process.env.MOTEUR); »",
    ]);
  });

  it("dit qu'il n'y a pas d'application là où il n'y en a pas", () => {
    const { app } = application();
    rmSync(join(app, "electron/main.cjs"));
    expect(verifierPaquet(app).problemes).toEqual(["le point d'entrée « electron/main.cjs » de package.json est absent du paquet"]);
    rmSync(join(app, "package.json"));
    expect(verifierPaquet(app).problemes).toEqual([`package.json absent de ${app}`]);
  });

  it("TROUVE DANS L'ARBRE INSTALLÉ LA CHAÎNE QUE LE VERROU DE NPM DÉCRIT", () => {
    // LE CONTRÔLE EST ÉPROUVÉ CONTRE UNE AUTRE SOURCE QUE LUI : le verrou dit où npm a posé chaque
    // paquet et de quoi il dépend. Les deux parcours doivent rendre le même nombre de paquets.
    const verrou = (JSON.parse(lire("package-lock.json")) as {
      packages: Record<string, { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }>;
    }).packages;
    const resoudre = (depuis: string, nom: string): string | null => {
      for (let base = depuis; ;) {
        const candidat = `${base ? `${base}/` : ""}node_modules/${nom}`;
        if (verrou[candidat]) return candidat;
        if (!base) return null;
        const coupe = base.lastIndexOf("/node_modules/");
        base = coupe < 0 ? "" : base.slice(0, coupe);
      }
    };
    const retenus = new Set<string>();
    const file = REQUIS.paquets.map((nom) => ({ nom, depuis: "" }));
    while (file.length) {
      const { nom, depuis } = file.shift() as { nom: string; depuis: string };
      const chemin = resoudre(depuis, nom);
      expect(chemin, `${nom} doit être au verrou`).not.toBeNull();
      if (!chemin || retenus.has(chemin)) continue;
      retenus.add(chemin);
      const facultatives = new Set(Object.keys(verrou[chemin].optionalDependencies ?? {}));
      for (const suivant of Object.keys(verrou[chemin].dependencies ?? {})) {
        if (!facultatives.has(suivant)) file.push({ nom: suivant, depuis: chemin });
      }
    }
    const installe = verifierPaquet(RACINE);
    expect(installe.problemes).toEqual([]);
    expect(installe.requis).toEqual(REQUIS.paquets);
    expect(installe.paquets).toBe(retenus.size);
    expect(retenus.size).toBeGreaterThan(REQUIS.paquets.length);
  });
});

describe("la publication éprouve l'application construite avant de la publier", () => {
  const wf = lire(".github/workflows/release.yml").replace(/\r\n/g, "\n");
  const DEPLIES = [
    { deplie: "release/win-unpacked", executable: "release/win-unpacked/Attic.exe", publication: "- name: Publish the installer to the GitHub release" },
    { deplie: "release/linux-unpacked", executable: "release/linux-unpacked/attic", publication: "- name: Publish the AppImage to the GitHub release" },
  ];

  it("contrôle ses modules puis la lance, sur les deux systèmes, AVANT le téléversement", () => {
    for (const { deplie, executable, publication } of DEPLIES) {
      const modules = wf.indexOf(`node scripts/modules-du-paquet.cjs --paquet ${deplie}/resources/app\n`);
      const lancement = wf.indexOf(`node scripts/lancer-le-paquet.cjs ${executable}`);
      const televersement = wf.indexOf(publication);
      expect(modules, `le contrôle des modules de ${deplie}`).toBeGreaterThan(0);
      expect(lancement, `le lancement de ${executable}`).toBeGreaterThan(modules);
      expect(televersement, `l'étape de publication qui suit ${deplie}`).toBeGreaterThan(lancement);
    }
  });

  it("sait se répéter sans rien publier : la case « essai » saute les deux téléversements", () => {
    expect(wf).toMatch(/\n {6}essai:\n(?: {8}.*\n)*? {8}type: boolean\n/);
    for (const { publication } of DEPLIES) {
      const debut = wf.indexOf(publication);
      const etape = wf.slice(debut, wf.indexOf("\n        run: |", debut));
      expect(etape, `${publication} doit être sautée par une répétition`)
        .toContain("if: ${{ github.event.inputs.essai != 'true' }}");
    }
    // Et rien d'autre ne téléverse : une répétition qui publierait par une troisième étape mentirait.
    expect(wf.match(/gh release upload/g)).toHaveLength(DEPLIES.length);
  });

  it("et l'intégration fait tourner le lancement sur le dépôt, pour qu'il ne serve pas qu'un jour par mois", () => {
    expect(lire(".github/workflows/ci.yml")).toContain("node scripts/lancer-le-paquet.cjs node_modules/electron/dist/electron.exe --app .");
  });
});
