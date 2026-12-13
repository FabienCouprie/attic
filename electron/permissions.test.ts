// electron/permissions.test.ts — Une permission ne s'accorde qu'au cadre principal d'une page de
// l'application, et la vérification dit la même chose que la demande.
//
// La décision de `permissions.cjs` sur des demandeurs simulés, puis sa pose : les deux gestionnaires
// d'une session, et l'appel de `main.cjs`. Ce que ces cas ne disent pas, ce qu'Electron transmet
// vraiment (le nom `midiSysex`, l'adresse et le cadre du demandeur), l'épreuve
// `tests-e2e/permissions-dans-application.spec.ts` le mesure dans l'application construite.
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const require_ = createRequire(import.meta.url);
const { PERMISSIONS_ACCORDEES, demandeur, permissionAccordee, installerPermissions } = require_("./permissions.cjs");
const { estPageDeLApplication } = require_("./navigation-et-pont.cjs");
const { ADRESSE_DE_DEVELOPPEMENT } = require_("./fenetres.cjs");

const DIST = join(tmpdir(), "attic epreuve", "dist");
const CONSTRUIT = { dev: false, dossierDist: DIST, adresseDev: ADRESSE_DE_DEVELOPPEMENT };
const regleConstruite = (url: string) => estPageDeLApplication(url, CONSTRUIT);
const regleDev = (url: string) => estPageDeLApplication(url, { ...CONSTRUIT, dev: true });
const page = (nom: string) => pathToFileURL(join(DIST, nom)).href;
const principal = (url: string) => ({ url, cadrePrincipal: true });
const sousCadre = (url: string) => ({ url, cadrePrincipal: false });
const HORS_LISTE = ["notifications", "geolocation", "fullscreen", "hid", "serial", "usb", "openExternal", "pointerLock"];

describe("ce qui s'accorde, et à qui", () => {
  it("LE CADRE PRINCIPAL D'UNE PAGE DE L'APPLICATION obtient chaque type de la liste, midiSysex compris", () => {
    expect(PERMISSIONS_ACCORDEES).toContain("midiSysex");
    for (const url of [page("index.html"), `${page("index.html")}?fenetre=nouvelle`, page("journal.html")]) {
      for (const permission of PERMISSIONS_ACCORDEES) expect(permissionAccordee(permission, principal(url), regleConstruite), `${permission} ${url}`).toBe(true);
    }
  });

  it("ET RIEN HORS DE LA LISTE, même pour elle", () => {
    for (const permission of HORS_LISTE) expect(permissionAccordee(permission, principal(page("index.html")), regleConstruite), permission).toBe(false);
  });

  it("UN SOUS-CADRE N'OBTIENT RIEN, ni le cadre des nœuds installés, ni une page de l'application posée en cadre", () => {
    for (const url of [page("cadre-noeud.html"), page("index.html"), "about:srcdoc", ""]) {
      for (const permission of PERMISSIONS_ACCORDEES) expect(permissionAccordee(permission, sousCadre(url), regleConstruite), `${permission} ${url}`).toBe(false);
    }
  });

  it("UNE AUTRE PAGE EN CADRE PRINCIPAL N'OBTIENT RIEN : un fichier du disque, le web, data:, une page vide", () => {
    const ailleurs = [
      pathToFileURL(join(tmpdir(), "piege.html")).href, page("cadre-noeud.html"), "https://exemple.invalid/",
      "data:text/html,x", "about:blank", ADRESSE_DE_DEVELOPPEMENT, "",
    ];
    for (const url of ailleurs) {
      for (const permission of PERMISSIONS_ACCORDEES) expect(permissionAccordee(permission, principal(url), regleConstruite), `${permission} ${url}`).toBe(false);
    }
  });

  it("EN DÉVELOPPEMENT, la page du serveur de développement, et elle seule", () => {
    const dev = new URL(ADRESSE_DE_DEVELOPPEMENT);
    expect(permissionAccordee("midiSysex", principal(`${dev.origin}/`), regleDev)).toBe(true);
    expect(permissionAccordee("media", principal(`${dev.origin}/?fenetre=nouvelle`), regleDev)).toBe(true);
    expect(permissionAccordee("media", sousCadre(`${dev.origin}/cadre-noeud.html`), regleDev)).toBe(false);
    const autrePort = `${dev.protocol}//${dev.hostname}:${Number(dev.port || 80) + 1}/`;
    expect(permissionAccordee("media", principal(autrePort), regleDev)).toBe(false);
  });

  it("UNE RÈGLE QUI LÈVE, ou qui rend autre chose que true, refuse", () => {
    expect(permissionAccordee("media", principal(page("index.html")), () => { throw new Error("x"); })).toBe(false);
    expect(permissionAccordee("media", principal(page("index.html")), () => "oui")).toBe(false);
  });
});

describe("le demandeur, tel qu'Electron le donne", () => {
  const contenu = (url: string) => ({ getURL: () => url });

  it("prend l'adresse du demandeur et son cadre", () => {
    expect(demandeur(contenu("ignoree"), { requestingUrl: page("index.html"), isMainFrame: true })).toEqual(principal(page("index.html")));
    expect(demandeur(contenu(page("index.html")), { requestingUrl: page("cadre-noeud.html"), isMainFrame: false })).toEqual(sousCadre(page("cadre-noeud.html")));
  });

  it("SANS ADRESSE, LE CADRE PRINCIPAL SE RABAT SUR SON CONTENU ; un sous-cadre, jamais", () => {
    expect(demandeur(contenu(page("index.html")), { isMainFrame: true })).toEqual(principal(page("index.html")));
    expect(demandeur(contenu(page("index.html")), { isMainFrame: false })).toEqual(sousCadre(""));
    expect(demandeur(null, { isMainFrame: true })).toEqual(principal(""));
    expect(demandeur({ getURL: () => { throw new Error("détruit"); } }, { isMainFrame: true })).toEqual(principal(""));
  });

  it("UN CADRE DONT ON NE SAIT RIEN N'EST PAS LE CADRE PRINCIPAL", () => {
    expect(demandeur(contenu(page("index.html")), undefined).cadrePrincipal).toBe(false);
    expect(demandeur(contenu(page("index.html")), { requestingUrl: page("index.html") }).cadrePrincipal).toBe(false);
  });
});

describe("la pose", () => {
  type Demande = (c: unknown, p: string, rappel: (ok: boolean) => void, d: unknown) => void;
  type Verification = (c: unknown, p: string, origine: string, d: unknown) => boolean;

  it("LA DEMANDE ET LA VÉRIFICATION RENDENT LA MÊME RÉPONSE, pour chaque demandeur et chaque type", () => {
    let demande: Demande | null = null;
    let verification: Verification | null = null;
    installerPermissions({
      setPermissionRequestHandler: (f: Demande) => { demande = f; },
      setPermissionCheckHandler: (f: Verification) => { verification = f; },
    }, regleConstruite);
    expect(demande).not.toBeNull();
    expect(verification).not.toBeNull();
    const cas = [
      { requestingUrl: page("index.html"), isMainFrame: true },
      { requestingUrl: page("cadre-noeud.html"), isMainFrame: false },
      { requestingUrl: "https://exemple.invalid/", isMainFrame: true },
      { isMainFrame: true },
    ];
    for (const details of cas) {
      for (const permission of [...PERMISSIONS_ACCORDEES, ...HORS_LISTE]) {
        let rendu: boolean | null = null;
        demande!({ getURL: () => page("index.html") }, permission, (ok) => { rendu = ok; }, details);
        const attendu = permissionAccordee(permission, demandeur({ getURL: () => page("index.html") }, details), regleConstruite);
        expect(rendu, `demande ${permission} ${JSON.stringify(details)}`).toBe(attendu);
        expect(verification!({ getURL: () => page("index.html") }, permission, "file://", details), `vérification ${permission} ${JSON.stringify(details)}`).toBe(attendu);
      }
    }
  });

  const lire = (nom: string) => readFileSync(new URL(nom, import.meta.url), "utf8");

  it("MAIN.CJS POSE CETTE RÈGLE sur la session par défaut, avec la règle des pages que rend la garde du pont", () => {
    const principal_ = lire("./main.cjs");
    expect(principal_).toMatch(/const \{ regle: estPageDeLApplication \} = require\("\.\/navigation-et-pont\.cjs"\)\.installerNavigationEtPont\(/);
    expect(principal_).toMatch(/installerPermissions\(session\.defaultSession, estPageDeLApplication\);/);
  });

  it("NUL AUTRE GESTIONNAIRE DE PERMISSIONS dans electron/, hors de la session de l'impression, qui refuse tout", () => {
    const poses = readdirSync(new URL(".", import.meta.url))
      .filter((f) => f.endsWith(".cjs"))
      .flatMap((f) => [...lire(`./${f}`).matchAll(/\.setPermission(Request|Check)Handler\(/g)].map((m) => `${f} ${m[1]}`));
    expect(poses.sort()).toEqual(["ipc-pdf.cjs Request", "permissions.cjs Check", "permissions.cjs Request"]);
    expect(lire("./ipc-pdf.cjs")).toMatch(/setPermissionRequestHandler\(\(_contenu, _permission, rappel\) => rappel\(false\)\)/);
  });
});
