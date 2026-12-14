// electron/politique-securite.test.ts — Une politique par destination, et `unsafe-eval` à un seul endroit.
//
// Relevé par une revue le 2026-10-26 : « la CSP garde `unsafe-eval` ». Il n'existait plus que pour
// le code des nœuds installés, qui s'évalue désormais dans un cadre isolé ; ces cas tiennent que le
// document ne le porte plus, et que le cadre, lui, le garde — sans quoi tout nœud installé lèverait.
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { CSP_DOCUMENT, CSP_DOCUMENT_DEVELOPPEMENT, CSP_CADRE, CSP_TRAVAILLEUR_VOSK, PAGE_CADRE, FICHIER_VOSK, politiquePour } = require("./politique-securite.cjs");

/** Les sources d'une directive, ou `null` si elle est absente. */
function directive(csp: string, nom: string): string[] | null {
  const d = csp.split(";").map((s) => s.trim()).find((s) => s.startsWith(`${nom} `));
  return d ? d.split(/\s+/).slice(1) : null;
}

describe("la politique de sécurité, par destination", () => {
  it("LE DOCUMENT N'A PLUS `unsafe-eval`, et garde le WebAssembly", () => {
    const script = directive(CSP_DOCUMENT, "script-src");
    expect(script).not.toBeNull();
    expect(script, "le document porte encore unsafe-eval").not.toContain("'unsafe-eval'");
    expect(script, "sans wasm-unsafe-eval, Csound, Verovio et onnxruntime ne compilent plus").toContain("'wasm-unsafe-eval'");
  });

  it("AUCUNE POLITIQUE N'ADMET DE SCRIPT VENU D'UN HÔTE DISTANT", () => {
    // Le moteur ONNX de Transformers.js et l'ouvrier de Tesseract venaient de jsdelivr jusqu'au
    // 2026-12-13 ; ils viennent du paquet. Un script d'un tiers s'exécuterait avec la page.
    for (const [nom, csp] of [["document", CSP_DOCUMENT], ["cadre", CSP_CADRE], ["travailleur Vosk", CSP_TRAVAILLEUR_VOSK]]) {
      const script = directive(csp, "script-src") ?? [];
      expect(script.filter((s) => /^(https?:|wss?:|\*)/.test(s) || /\.[a-z]{2,}(\/|$)/i.test(s)), `script distant admis par le ${nom}`).toEqual([]);
    }
  });

  it("LA PAGE DU CADRE GARDE `unsafe-eval`, et ne charge rien de l'application", () => {
    expect(directive(CSP_CADRE, "script-src"), "le code d'un nœud installé ne s'évaluerait plus").toContain("'unsafe-eval'");
    expect(directive(CSP_CADRE, "default-src")).toEqual(["'none'"]);
    expect(directive(CSP_CADRE, "script-src"), "le cadre ne doit pas charger de script de l'application").not.toContain("'self'");
  });

  it("LE CADRE NE JOINT QUE LES ADRESSES DU DOCUMENT", () => {
    expect(directive(CSP_CADRE, "connect-src")).toEqual(directive(CSP_DOCUMENT, "connect-src"));
  });

  it("L'ADRESSE DÉCIDE : la page du cadre a la sienne, toute autre réponse celle du document", () => {
    const livree = { dossierDist: "C:\\Program Files\\Attic\\resources\\app\\dist", plateforme: "win32" };
    const dev = { developpement: "http://localhost:5175" };
    expect(politiquePour(`file:///C:/Program%20Files/Attic/resources/app/dist/${PAGE_CADRE}`, livree)).toBe(CSP_CADRE);
    expect(politiquePour(`file:///c:/program%20files/attic/RESOURCES/app/dist/${PAGE_CADRE}`, livree), "sans casse sous Windows").toBe(CSP_CADRE);
    expect(politiquePour(`http://localhost:5175/${PAGE_CADRE}`, dev)).toBe(CSP_CADRE);
    expect(politiquePour(`http://localhost:5175/${PAGE_CADRE}?v=2`, dev)).toBe(CSP_CADRE);
    expect(politiquePour("file:///C:/Program%20Files/Attic/resources/app/dist/index.html", livree)).toBe(CSP_DOCUMENT);
    expect(politiquePour("http://localhost:5175/", livree)).toBe(CSP_DOCUMENT);
    // UN NOM QUI SE TERMINE COMME LA PAGE N'EST PAS LA PAGE : le contournement le plus simple. Servie
    // par le serveur de développement, une telle adresse reçoit la politique de son document.
    expect(politiquePour(`http://localhost:5175/x-${PAGE_CADRE}`, dev)).toBe(CSP_DOCUMENT_DEVELOPPEMENT);
    expect(politiquePour(`http://localhost:5175/?q=/${PAGE_CADRE}`, dev)).toBe(CSP_DOCUMENT_DEVELOPPEMENT);
    expect(politiquePour(`file:///C:/Program%20Files/Attic/resources/app/dist/x-${PAGE_CADRE}`, livree)).toBe(CSP_DOCUMENT);
  });

  it("LA PAGE DU CADRE N'A LA SIENNE QU'À SON ADRESSE EXACTE, et elle s'isole d'elle-même (décision D9-A)", () => {
    // MESURÉ le 2026-12-13 : un fichier nommé comme la page, pris hors de l'application et chargé
    // par une balise injectée, recevait `eval` et le script en ligne, sans isolement.
    const livree = { dossierDist: "C:\\Program Files\\Attic\\resources\\app\\dist", plateforme: "win32" };
    for (const ailleurs of [
      `file:///C:/Users/x/Downloads/${PAGE_CADRE}`,
      `file:///C:/Program%20Files/Attic/resources/app/${PAGE_CADRE}`,
      `file:///C:/Program%20Files/Attic/resources/app/dist/sous/${PAGE_CADRE}`,
      `file:///C:/Program%20Files/Attic/resources/app/dist-x/${PAGE_CADRE}`,
      `file://serveur/partage/${PAGE_CADRE}`,
      `https://exemple.net/${PAGE_CADRE}`,
      `http://localhost:5175/${PAGE_CADRE}`,
    ]) {
      expect(politiquePour(ailleurs, livree), ailleurs).toBe(CSP_DOCUMENT);
    }
    // Sans dossier ni serveur de développement, aucune adresse n'est la page du cadre.
    expect(politiquePour(`file:///C:/app/dist/${PAGE_CADRE}`)).toBe(CSP_DOCUMENT);
    // CHARGÉE SANS L'ATTRIBUT `sandbox`, la page reste isolée : origine opaque, aucun accès au parent.
    expect(directive(CSP_CADRE, "sandbox")).toEqual(["allow-scripts"]);
  });

  it("LE WORKER DE VOSK A LA SIENNE : eval permis, rien d'autre à charger", () => {
    // Son code Emscripten construit des fonctions (embind) ; sorti de son blob, il ne l'hérite plus
    // du document. Voir `src/audio/vosk-travailleur.ts`. À son adresse exacte seulement (D9-A).
    const livree = { dossierDist: "C:\\app\\dist", plateforme: "win32" };
    expect(politiquePour(`file:///C:/app/dist/${FICHIER_VOSK}`, livree)).toBe(CSP_TRAVAILLEUR_VOSK);
    expect(politiquePour(`http://localhost:5175/${FICHIER_VOSK}`, { developpement: "http://localhost:5175" })).toBe(CSP_TRAVAILLEUR_VOSK);
    expect(politiquePour(`file:///C:/Users/x/Downloads/${FICHIER_VOSK}`, livree)).toBe(CSP_DOCUMENT);
    expect(directive(CSP_TRAVAILLEUR_VOSK, "script-src")).toContain("'unsafe-eval'");
    expect(directive(CSP_TRAVAILLEUR_VOSK, "default-src")).toEqual(["'none'"]);
    expect(directive(CSP_TRAVAILLEUR_VOSK, "connect-src")).toEqual(directive(CSP_DOCUMENT, "connect-src"));
  });

  it("LE NOM DU FICHIER EST LE MÊME DES DEUX CÔTÉS", async () => {
    const { FICHIER_TRAVAILLEUR_VOSK } = await import("../src/audio/vosk-travailleur");
    expect(FICHIER_VOSK).toBe(FICHIER_TRAVAILLEUR_VOSK);
  });

  it("main.cjs APPLIQUE LA POLITIQUE PAR DESTINATION, et ne porte plus de constante à lui", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const main = require("fs").readFileSync(require("path").join(__dirname, "main.cjs"), "utf8") as string;
    // L'ADRESSE DU SERVEUR N'EST DONNÉE QU'EN DÉVELOPPEMENT : passée toujours, l'application construite
    // garderait le script en ligne pour toute page venue de cette origine.
    // LE DOSSIER DES PAGES EST DONNÉ : sans lui, aucune adresse n'est la page du cadre (D9-A).
    expect(main).toMatch(
      /headers\["Content-Security-Policy"\] = \[politiquePour\(details\.url, \{ developpement: DEV \? ADRESSE_DE_DEVELOPPEMENT : null, dossierDist: DOSSIER_DIST \}\)\]/,
    );
    expect(main, "une seconde écriture de la politique divergerait").not.toMatch(/script-src 'self'/);
  });
});

describe("ni `<base>`, ni objet, ni formulaire dans le document (décision D9-A, 2026-12-13)", () => {
  it("`base-uri`, `object-src` ET `form-action` SONT FERMÉS, en développement aussi", () => {
    // `base-uri` et `form-action` ne retombent pas sur `default-src` : absents, rien ne les bornait.
    // MESURÉ : un `<base>` injecté détournait l'ouvrier que l'application résout par `document.baseURI`.
    for (const csp of [CSP_DOCUMENT, CSP_DOCUMENT_DEVELOPPEMENT]) {
      expect(directive(csp, "base-uri")).toEqual(["'none'"]);
      expect(directive(csp, "object-src")).toEqual(["'none'"]);
      expect(directive(csp, "form-action")).toEqual(["'none'"]);
    }
  });
});

describe("aucun script en ligne dans le document (décision D8-A, 2026-12-13)", () => {
  it("LE DOCUMENT N'ADMET NI SCRIPT EN LIGNE, NI EMPREINTE, NI JETON", () => {
    // Le document porte le pont : un HTML entré par une vue, avec un gestionnaire `on…` ou une
    // balise `<script>`, n'y doit rien exécuter. Une empreinte ou un jeton rouvriraient la porte
    // à un script précis ; aucun n'est nécessaire, le seul script en ligne est sorti en fichier.
    const script = directive(CSP_DOCUMENT, "script-src") ?? [];
    expect(script, "le document admet de nouveau le script en ligne").not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-hashes'");
    expect(script.filter((s) => /^'(sha(256|384|512)|nonce)-/.test(s)), "une empreinte ou un jeton dans le script du document").toEqual([]);
  });

  it("SEUL LE DOCUMENT DU SERVEUR DE DÉVELOPPEMENT, EN DÉVELOPPEMENT, GARDE LE PRÉAMBULE DE VITE", () => {
    const dev = { developpement: "http://localhost:5175" };
    expect(directive(CSP_DOCUMENT_DEVELOPPEMENT, "script-src")).toContain("'unsafe-inline'");
    expect(politiquePour("http://localhost:5175/", dev)).toBe(CSP_DOCUMENT_DEVELOPPEMENT);
    expect(politiquePour("http://localhost:5175/src/main.tsx?t=1", dev)).toBe(CSP_DOCUMENT_DEVELOPPEMENT);
    // Hors du développement, la même adresse reçoit la politique du document.
    expect(politiquePour("http://localhost:5175/")).toBe(CSP_DOCUMENT);
    expect(politiquePour("http://localhost:5175/", { developpement: null })).toBe(CSP_DOCUMENT);
    // En développement, toute autre origine aussi : le fichier, un autre port, un autre hôte, https.
    for (const ailleurs of ["file:///C:/app/dist/index.html", "http://localhost:5176/", "http://127.0.0.1:5175/",
      "https://localhost:5175/", "http://localhost:5175.exemple.net/", "data:text/html,x", "about:blank", "pas une adresse"]) {
      expect(politiquePour(ailleurs, dev), ailleurs).toBe(CSP_DOCUMENT);
    }
    // Le cadre et le worker de Vosk gardent la leur, même servis par le serveur de développement.
    expect(politiquePour(`http://localhost:5175/${PAGE_CADRE}`, dev)).toBe(CSP_CADRE);
    expect(politiquePour(`http://localhost:5175/${FICHIER_VOSK}`, dev)).toBe(CSP_TRAVAILLEUR_VOSK);
  });

  it("LA POLITIQUE DE DÉVELOPPEMENT NE DIFFÈRE DU DOCUMENT QUE PAR LE SCRIPT EN LIGNE", () => {
    const scriptDev = directive(CSP_DOCUMENT_DEVELOPPEMENT, "script-src") ?? [];
    expect(scriptDev.filter((s) => s !== "'unsafe-inline'")).toEqual(directive(CSP_DOCUMENT, "script-src"));
    expect(CSP_DOCUMENT_DEVELOPPEMENT.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'")).toBe(CSP_DOCUMENT);
  });

  it("LES PAGES LIVRÉES QUI REÇOIVENT LA POLITIQUE DU DOCUMENT NE PORTENT AUCUN SCRIPT EN LIGNE", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require("fs") as typeof import("fs");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require("path") as typeof import("path");
    const racine = path.join(__dirname, "..");
    // LA PAGE DU CADRE A SA PROPRE POLITIQUE, et son script est en ligne par construction.
    const pages = ["index.html", ...fs.readdirSync(path.join(racine, "public"))
      .filter((f) => f.endsWith(".html") && f !== PAGE_CADRE).map((f) => `public/${f}`)];
    expect(pages.length, "aucune page lue : ce cas ne garderait rien").toBeGreaterThanOrEqual(2);
    for (const page of pages) {
      // LUE PAR UN ANALYSEUR HTML, comme le navigateur la lit, et non par des expressions : un
      // commentaire mal fermé, une balise en capitales ou un `</script >` ne trompent pas la garde.
      const document = new JSDOM(fs.readFileSync(path.join(racine, page), "utf8")).window.document;
      const scripts = [...document.querySelectorAll("script")];
      expect(scripts.length, `${page} : aucun script lu`).toBeGreaterThan(0);
      for (const script of scripts) {
        expect(script.hasAttribute("src"), `${page} : un script sans src`).toBe(true);
        expect(script.textContent?.trim(), `${page} : un script à src porte aussi du code`).toBe("");
      }
      const attributs = [...document.querySelectorAll("*")].flatMap((e) => [...e.attributes]);
      expect(attributs.filter((a) => /^on/i.test(a.name)).map((a) => a.name), `${page} : un gestionnaire en attribut`).toEqual([]);
      // Le navigateur ôte les blancs d'une adresse : `java\tscript:` est une adresse `javascript:`.
      expect(attributs.filter((a) => /javascript:/i.test(a.value.replace(/\s+/g, ""))).map((a) => a.name),
        `${page} : une adresse javascript:`).toEqual([]);
    }
  });

  it("LE POLYFILL `global` EST SERVI PAR SON FICHIER, AVANT LE MODULE DE L'APPLICATION", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require("fs") as typeof import("fs");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require("path") as typeof import("path");
    const document = new JSDOM(fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8")).window.document;
    const scripts = [...document.querySelectorAll("script")];
    // UN SCRIPT CLASSIQUE ET BLOQUANT : ni module, ni `async`, ni `defer`, sans quoi rien ne dit
    // qu'il tourne avant le module de l'application.
    const polyfill = scripts.findIndex((s) => s.getAttribute("src") === "./global-navigateur.js"
      && !s.hasAttribute("type") && !s.hasAttribute("async") && !s.hasAttribute("defer"));
    const module = scripts.findIndex((s) => s.getAttribute("type") === "module");
    expect(polyfill, "index.html ne charge plus le polyfill : Magenta perd `global`").toBeGreaterThan(-1);
    expect(module).toBeGreaterThan(polyfill);
    const code = fs.readFileSync(path.join(__dirname, "..", "public", "global-navigateur.js"), "utf8");
    expect(code).toMatch(/window\.global = globalThis/);
  });
});
