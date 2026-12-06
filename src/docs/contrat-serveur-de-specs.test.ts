// src/docs/contrat-serveur-de-specs.test.ts — Un spec allume son serveur par l'aide, sur un port à lui.
//
// POURQUOI CE TEST, ET CE QUE SON ABSENCE A COÛTÉ.
//
// Trente-trois specs recopiaient le même amorçage d'une trentaine de lignes, en SEPT FORMES. Rien ne
// tenait la règle, et le copier-coller a produit exactement ce qu'on attend de lui : une correction
// restée dans un seul fichier — `detacher-fichier.spec.ts` posait le délai du crochet pendant que
// les trente-deux autres gardaient le défaut — et DIX-NEUF SPECS QUI DEMANDAIENT 5175, le port du
// serveur de Fabien. Son serveur y répondant, le spec le trouvait « prêt » et mesurait sur le sien,
// en laissant un vite de plus derrière lui.
//
// CE QUE CE TEST TIENT, et chacune des trois règles répond à une faute mesurée :
//
// 1. AUCUN SPEC N'AMORCE VITE LUI-MÊME. L'aide est le seul endroit où le serveur se lance, donc le
//    seul endroit où `--strictPort`, le délai du crochet et l'extinction se corrigent.
// 2. DEUX SPECS NE PARTAGENT PAS UN PORT. Un orphelin ne peut alors heurter que son propre spec, et
//    l'échec le nomme.
// 3. AUCUN SPEC NE PREND UN PORT RÉSERVÉ — ni 5175, ni 5191.
//
// ET L'AIDE ELLE-MÊME PORTE `--strictPort`, parce que c'est le drapeau dont l'absence a fait dériver
// vite en silence. Un garde qui tiendrait les ports sans tenir le drapeau laisserait revenir la
// faute par où elle est venue.
//
// ET L'AIDE NE PREND PAS POUR LE SIEN UN SERVEUR QU'ELLE N'A PAS LANCÉ : voir le second bloc.
import { readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// L'AIDE POSE DES CROCHETS DE PLAYWRIGHT. On les recueille pour les jouer comme le ferait un spec.
const crochets = vi.hoisted(() => ({
  avant: [] as (() => Promise<void>)[],
  apres: [] as (() => Promise<void>)[],
}));
vi.mock("@playwright/test", () => ({
  test: {
    beforeAll: (f: () => Promise<void>) => { crochets.avant.push(f); },
    afterAll: (f: () => Promise<void>) => { crochets.apres.push(f); },
    setTimeout: () => {},
  },
}));

// ET CHAQUE LANCEMENT DE VITE PASSE PAR ICI : pour le compter, et pour poser un serveur sur le port
// APRÈS la sonde de l'aide et AVANT que vite ne le prenne, ce que la sonde ne peut pas voir.
const lancement = vi.hoisted(() => ({ appels: 0, justeAvant: null as null | (() => void) }));
vi.mock("node:child_process", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("node:child_process")>();
  const spawn = (...args: unknown[]) => {
    lancement.appels++;
    lancement.justeAvant?.();
    return Reflect.apply(vrai.spawn, vrai, args);
  };
  return { ...vrai, default: { ...vrai, spawn }, spawn };
});

const RACINE = resolve(__dirname, "../..");
const DOSSIER = resolve(RACINE, "tests-e2e");
const AIDE = resolve(DOSSIER, "serveur-de-developpement.ts");

/** Les ports qu'aucun spec ne prend : celui de Fabien, et celui du serveur de vérification. */
const RESERVES = [5175, 5191];

const specs = readdirSync(DOSSIER).filter((f) => f.endsWith(".spec.ts")).sort();

/** Le port que chaque spec demande à l'aide, quand il en demande un. */
function portsDemandes(): Map<string, number> {
  const ports = new Map<string, number>();
  for (const nom of specs) {
    const source = readFileSync(resolve(DOSSIER, nom), "utf8");
    const m = /serveurDeVerification\((\d+)\)/.exec(source);
    if (m) ports.set(nom, Number(m[1]));
  }
  return ports;
}

describe("le serveur des specs de bout en bout", () => {
  it("AUCUN SPEC N'AMORCE VITE LUI-MÊME : l'aide est le seul endroit où le serveur se lance", () => {
    const coupables = specs.filter((nom) => {
      const source = readFileSync(resolve(DOSSIER, nom), "utf8");
      return /spawn\s*\(/.test(source) || /npm["']?\s*,\s*["']run/.test(source);
    });
    expect(coupables, [
      "Ces specs lancent un serveur eux-mêmes au lieu de passer par `serveurDeVerification`.",
      "C'est le copier-coller qui a produit sept formes divergentes, dix-neuf specs sur le port de",
      "Fabien et un vite orphelin par passe. L'aide est `tests-e2e/serveur-de-developpement.ts`.",
    ].join("\n")).toEqual([]);
  });

  // ET AUCUN SPEC NE NOMME SON SERVEUR, ce qui est le second tour de cette règle.
  //
  // Quatre specs n'amorçaient rien du tout : `barre-stable`, `depot-palette`, `kokoro-provenance` et
  // `mesure-hors-fil` lisaient `process.env.DEV_URL || "http://localhost:5175"` et attendaient qu'un
  // serveur tourne déjà — celui de Fabien. Ils ne pouvaient donc pas entrer en intégration continue,
  // et sur son poste ils mesuraient sur SON serveur. La règle du dessus ne les voyait pas : ils
  // n'amorçaient pas vite, ils ne faisaient rien.
  //
  // MESURÉ AVANT DE LES TOUCHER, puis après : dix cas verts sur un serveur partagé, dix cas verts
  // chacun sur le sien, pour dix secondes de plus — le prix de quatre allumages à froid. Les
  // quarante-trois specs du dossier se répartissent maintenant en trente-sept qui passent par l'aide
  // et six qui lancent Electron, et aucun ne nomme une adresse.
  it("AUCUN SPEC NE NOMME SON SERVEUR : ni `DEV_URL`, ni une adresse en dur", () => {
    const coupables = specs.filter((nom) => {
      const source = readFileSync(resolve(DOSSIER, nom), "utf8");
      return /DEV_URL/.test(source) || /localhost:\d/.test(source);
    });
    expect(coupables, [
      "Ces specs nomment eux-mêmes leur serveur au lieu de le demander à l'aide.",
      "Un spec qui attend qu'un serveur tourne déjà ne peut pas entrer en intégration continue, et",
      "sur un poste de développement il mesure sur le serveur de quelqu'un d'autre.",
      "`serveurDeVerification` est le seul endroit où `DEV_URL` se lit.",
    ].join("\n")).toEqual([]);
  });

  it("DEUX SPECS NE PARTAGENT PAS UN PORT", () => {
    const ports = portsDemandes();
    const parPort = new Map<number, string[]>();
    for (const [nom, port] of ports) parPort.set(port, [...(parPort.get(port) ?? []), nom]);
    const partages = [...parPort.entries()]
      .filter(([, noms]) => noms.length > 1)
      .map(([port, noms]) => `${port} : ${noms.join(", ")}`);
    expect(partages, [
      "Ces specs demandent le même port. Un serveur orphelin laissé par l'un ferait alors échouer",
      "l'autre, et l'échec n'en nommerait pas la cause.",
    ].join("\n")).toEqual([]);
  });

  it("AUCUN SPEC NE PREND UN PORT RÉSERVÉ", () => {
    const fautifs = [...portsDemandes().entries()]
      .filter(([, port]) => RESERVES.includes(port))
      .map(([nom, port]) => `${nom} : ${port}`);
    expect(fautifs, [
      `Les ports ${RESERVES.join(" et ")} sont réservés : le serveur de Fabien et celui de vérification.`,
      "Un spec qui en demande un se mesure sur un serveur qui n'est pas le sien.",
    ].join("\n")).toEqual([]);
  });

  // ET CE CAS-CI A ÉTÉ ÉCRIT DEUX FOIS. La première version cherchait `--strictPort` dans le TEXTE
  // du fichier : les commentaires d'en-tête le contenaient, de sorte qu'elle restait verte après
  // qu'on eut retiré le drapeau de l'appel. Elle porte maintenant sur la LIGNE QUI PASSE LE PORT,
  // les deux arguments devant voyager ensemble. C'est un vert qui ne prouvait rien, trouvé en
  // plantant le défaut.
  it("ET L'AIDE PASSE `--strictPort` DANS LE MÊME APPEL QUE `--port`", () => {
    const source = readFileSync(AIDE, "utf8");
    const passentLePort = source.split("\n").filter((l) => l.includes('"--port"'));
    expect(passentLePort, "l'aide doit passer le port à vite en un seul endroit").toHaveLength(1);
    expect(passentLePort[0], [
      "Sans `--strictPort`, vite passe au port suivant quand le sien est pris, SANS RIEN DIRE.",
      "C'est la faute d'origine : quatre-vingts secondes d'attente, puis un échec muet, ou pire,",
      "une mesure faite sur le serveur de quelqu'un d'autre.",
    ].join("\n")).toContain('"--strictPort"');
  });
});

// UN PORT DÉJÀ TENU FAISAIT MESURER L'ARBRE D'UN AUTRE, SANS UNE ERREUR.
//
// Relevé le 2026-11-28 sur le 5240 de `empreintes-exemples.spec.ts` : la session d'une autre PR y
// servait son arbre, l'aide l'a trouvé « prêt » avant que son propre vite ne meure de `--strictPort`,
// et l'établissement de la valse a mesuré le code de l'autre PR. Le mécanisme et ses deux remèdes
// sont écrits au défaut 4, en tête de `tests-e2e/serveur-de-developpement.ts`.
//
// CHAQUE REMÈDE A SON CAS, ET CHAQUE CAS EST AVEUGLE À L'AUTRE REMÈDE. Le serveur déjà posé est
// arrêté par la sonde, sans que vite soit lancé ; celui qui se pose pendant le démarrage passe la
// sonde, et seule l'annonce de vite l'arrête. Un seul cas sur la paire ne mesurerait que le survivant.
// Et deux témoins disent que l'aide marche encore : un port libre est pris, servi, puis rendu, par un
// vrai vite, ce qui tient aussi la lecture de son annonce ; et `DEV_URL` est pris sans rien sonder.
//
// VU ROUGE LE 2026-12-06, quatre fois, chaque faute ne faisant tomber que les cas qui la visent :
// - sur l'aide d'avant, les trois cas de port pris tombent sur « accepté », les témoins passent ;
// - la sonde neutralisée, les deux cas de port déjà tenu tombent. Sur `127.0.0.1`, vite a pris `::1`
//   et s'est annoncé : l'annonce seule n'aurait pas arrêté ce spec ;
// - l'annonce retirée, seul le cas du serveur posé pendant le démarrage tombe ;
// - les couleurs du journal laissées, seul le témoin tombe : « vite n'a pas annoncé le port après 60 s ».
const devUrlAvant = process.env.DEV_URL;
// L'AIDE S'IMPORTE PAR UN CHEMIN CALCULÉ, que `tsc -b` ne suit pas. Importée en toutes lettres, ses
// types tiraient ceux de Playwright, qui tirent `typeof import('electron')` : les globales d'Electron
// retypaient alors `document.createElement` dans tout le programme de l'application, et deux cas de
// `src/ui/ecriture-projet.test.ts` cessaient de compiler.
let serveurDeVerification: (port: number) => string;
const aFermer: Server[] = [];
const aEteindre: (() => Promise<void>)[] = [];

/** Un serveur qui n'est pas vite, sur une adresse de bouclage : celui d'une autre session. */
function serveurFactice(port: number, hote: string): Promise<Server> {
  return new Promise((rendre, echouer) => {
    const s = createServer((_, res) => res.end("un autre arbre"));
    s.once("error", echouer);
    s.listen(port, hote, () => rendre(s));
  });
}

/** Un port que rien ne tient. */
async function portLibre(): Promise<number> {
  const s = await serveurFactice(0, "127.0.0.1");
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

/** Vrai si quelque chose répond au port, sur l'une ou l'autre adresse de bouclage. */
async function repond(port: number): Promise<boolean> {
  const sonder = (host: string) => new Promise<boolean>((rendre) => {
    const prise = connect({ host, port });
    prise.once("connect", () => { prise.destroy(); rendre(true); });
    prise.once("error", () => rendre(false));
  });
  return (await Promise.all([sonder("127.0.0.1"), sonder("::1")])).some(Boolean);
}

/** Pose le serveur comme le fait un spec, et rend l'adresse et les deux crochets posés. */
function monter(port: number) {
  crochets.avant.length = 0;
  crochets.apres.length = 0;
  const url = serveurDeVerification(port);
  const [avant] = crochets.avant;
  const [apres] = crochets.apres;
  aEteindre.push(apres);
  return { url, avant, apres };
}

describe("le serveur des specs ne mesure que le vite qu'il a lancé", () => {
  beforeAll(async () => {
    ({ serveurDeVerification } = await import(pathToFileURL(AIDE).href));
  });
  beforeEach(() => {
    delete process.env.DEV_URL;
    lancement.appels = 0;
    lancement.justeAvant = null;
  });
  afterEach(async () => {
    for (const eteindre of aEteindre.splice(0)) await eteindre();
    for (const s of aFermer.splice(0)) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
  });
  afterAll(() => {
    if (devUrlAvant === undefined) delete process.env.DEV_URL;
    else process.env.DEV_URL = devUrlAvant;
  });

  it.each(["127.0.0.1", "::1"])("UN PORT DÉJÀ TENU SUR %s ARRÊTE LE SPEC, SANS LANCER VITE", async (hote) => {
    const port = await portLibre();
    aFermer.push(await serveurFactice(port, hote));
    const { avant } = monter(port);
    const issue = await avant().then(() => "accepté", (e: Error) => e.message);
    expect(issue, "un serveur déjà posé sur le port a été pris pour celui du spec").toMatch(/le port \d+ est déjà pris/);
    expect(lancement.appels, "vite n'a rien à faire sur un port qui répond déjà").toBe(0);
  }, 180_000);

  it("UN SERVEUR POSÉ ENTRE LA SONDE ET VITE N'EST PAS PRIS POUR LUI", async () => {
    const port = await portLibre();
    // Posé à l'instant du lancement, sur les deux adresses : la sonde a trouvé le port muet, et vite
    // le trouvera pris. Ces écoutes se lient avant que le processus de vite n'ait seulement démarré.
    const poses: Promise<Server>[] = [];
    lancement.justeAvant = () => { poses.push(serveurFactice(port, "127.0.0.1"), serveurFactice(port, "::1")); };
    const { avant } = monter(port);
    const issue = await avant().then(() => "accepté", (e: Error) => e.message);
    // Un factice qui n'aurait pas pu se lier lève ici, au lieu de laisser le cas passer par chance.
    aFermer.push(...await Promise.all(poses));
    expect(lancement.appels).toBe(1);
    expect(issue, "le serveur posé pendant le démarrage de vite a été pris pour lui").toMatch(/vite s'est arrêté avant d'être prêt/);
    expect(issue, "vite doit être mort de trouver son port pris, et non d'autre chose").toMatch(/already in use/);
  }, 180_000);

  it("ET UN PORT LIBRE EST PRIS PAR VITE, QUI L'ANNONCE, LE SERT, PUIS LE REND", async () => {
    const port = await portLibre();
    const { url, avant } = monter(port);
    await avant();
    expect(lancement.appels).toBe(1);
    const page = await (await fetch(url)).text();
    expect(page, "la page doit venir de vite, qui y injecte son client").toContain("/@vite/client");
    expect(page, "et ce doit être celle de l'application").toContain("/src/main.tsx");
    for (const eteindre of aEteindre.splice(0)) await eteindre();
    expect(await repond(port), "l'extinction doit rendre le port").toBe(false);
  }, 180_000);

  it("ET `DEV_URL` RESTE LE MOYEN DE RÉUTILISER UN SERVEUR DÉJÀ LANCÉ, sans sonde ni lancement", async () => {
    const port = await portLibre();
    aFermer.push(await serveurFactice(port, "127.0.0.1"));
    process.env.DEV_URL = `http://127.0.0.1:${port}`;
    const { url, avant } = monter(port);
    expect(url).toBe(`http://127.0.0.1:${port}`);
    await avant();
    expect(lancement.appels).toBe(0);
  }, 180_000);
});
