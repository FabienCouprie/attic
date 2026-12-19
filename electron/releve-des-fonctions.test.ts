// electron/releve-des-fonctions.test.ts — Le journal nomme ce qui a bloqué Attic (D77-A).
//
// LES DEUX FORMES D'UN BLOCAGE, mesurées dans Electron le 2026-12-19 : un appel natif fait d'emblée, et le
// même après une attente. La première se mesure, et se dit « cause » ; la seconde se dit « en cours ».
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const requerir = createRequire(import.meta.url);
const { creerReleve, causeDuBlocage, causeVueDuFil } = requerir("./releve-des-fonctions.cjs");
const { surveillerLeRetard, installerPrincipalOccupe } = requerir("./principal-occupe.cjs");
const T = requerir("./plantages-textes.cjs");

/** Un relevé sur une horloge à la main. */
function montage() {
  let t = 10_000;
  const r = creerReleve({ horloge: () => t });
  return { ...r, avancer: (ms: number) => { t += ms; }, maintenant: () => t };
}
const promesse = () => {
  let finir!: (v?: unknown) => void, rater!: (e: unknown) => void;
  const p = new Promise((a, b) => { finir = a; rater = b; });
  return { p, finir, rater };
};

describe("suivre : la fonction n'en sait rien", () => {
  it("reçoit ses arguments, rend la même valeur et la même promesse, et lève la même erreur", async () => {
    const { suivre } = montage();
    const f = vi.fn((a: number, b: number) => a + b);
    expect(suivre("somme", f)(2, 3)).toBe(5);
    expect(f).toHaveBeenCalledWith(2, 3);
    const { p, finir } = promesse();
    expect(suivre("promesse", () => p)()).toBe(p);
    finir();
    const erreur = new Error("refusé");
    expect(() => suivre("levée", () => { throw erreur; })()).toThrow(erreur);
    await expect(suivre("rejet", async () => { throw erreur; })()).rejects.toBe(erreur);
  });

  it("rend la mémoire partagée à zéro après une valeur, une levée, une promesse tenue ou rejetée", async () => {
    const { suivre, vue } = montage();
    suivre("a", () => 1)();
    expect(() => suivre("b", () => { throw new Error("x"); })()).toThrow();
    const tenue = promesse(), rejetee = promesse();
    suivre("c", () => tenue.p)();
    const r = suivre("d", () => rejetee.p)();
    expect([...vue.slice(0, 5)], "les deux promesses sont en cours, plus rien ne s'exécute").toEqual([0, 0, 0, 1, 1]);
    tenue.finir(); rejetee.rater(new Error("y"));
    await expect(r).rejects.toThrow("y");
    await Promise.resolve();
    expect([...vue.slice(0, 5)]).toEqual([0, 0, 0, 0, 0]);
  });

  it("un même nom garde son rang, et au-delà de la capacité la fonction passe sans être suivie", () => {
    const r = creerReleve({ capacite: 2 });
    r.suivre("a", () => {}); r.suivre("a", () => {}); r.suivre("b", () => {});
    const f = () => 7;
    expect(r.suivre("c", f)).toBe(f);
    expect(r.noms).toEqual(["a", "b"]);
  });
});

describe("le bilan d'un blocage", () => {
  it("CE QUI TIENT D'UNE TRAITE EST LA CAUSE, avec sa durée, même à côté d'un long travail qui attend", () => {
    const m = montage();
    m.suivre("sdcpp:klein", () => new Promise(() => {}))();
    m.avancer(600_000);
    const depuis = m.maintenant();
    m.suivre("python:info", () => { m.avancer(5200); return new Promise(() => {}); })();
    const bilan = m.relever(depuis, m.maintenant());
    expect(bilan).toEqual({ tenus: [{ nom: "python:info", ms: 5200 }], enCours: ["python:info", "sdcpp:klein"] });
    expect(causeDuBlocage(bilan, 4700)).toEqual({ cle: "principal.cause", valeurs: { noms: "python:info (4 s)" } });
  });

  it("APRÈS UNE ATTENTE, la fonction est dite en cours, finie ou non, la plus récente d'abord", async () => {
    const m = montage();
    m.suivre("ancienne", () => new Promise(() => {}))();
    m.avancer(1000);
    const { p, finir } = promesse();
    m.suivre("finie", () => p)();
    m.avancer(1000);
    const depuis = m.maintenant();
    m.avancer(5000);
    finir(); await p; await Promise.resolve();
    const bilan = m.relever(depuis, m.maintenant());
    expect(bilan).toEqual({ tenus: [], enCours: ["finie", "ancienne"] });
    expect(causeDuBlocage(bilan, 4500)).toEqual({ cle: "principal.encours", valeurs: { noms: "finie, ancienne" } });
  });

  it("une fonction servie à la fin du blocage, comme le pouls de la page, n'est pas nommée ; rien de suivi se dit", () => {
    const m = montage();
    const depuis = m.maintenant();
    m.avancer(5000);
    m.suivre("principal:pouls", () => true)();
    m.suivre("doc:ouvrir", () => new Promise(() => {}))();
    const bilan = m.relever(depuis, m.maintenant());
    expect(bilan).toEqual({ tenus: [], enCours: [] });
    expect(causeDuBlocage(bilan, 4500)).toEqual({ cle: "principal.sanscause", valeurs: {} });
  });

  it("un long travail qui finit au tout début de l'intervalle n'est pas nommé", async () => {
    const m = montage();
    const { p, finir } = promesse();
    m.suivre("sdcpp:klein", () => p)();
    m.avancer(60_000);
    const depuis = m.maintenant();
    m.avancer(100);
    finir(); await p; await Promise.resolve();
    m.avancer(5000);
    expect(m.relever(depuis, m.maintenant())).toEqual({ tenus: [], enCours: [] });
  });

  it("des appels courts du même nom s'additionnent, et plusieurs causes se disent, la plus longue d'abord", () => {
    const m = montage();
    const depuis = m.maintenant();
    const lire = m.suivre("fichier:lire", () => m.avancer(100));
    for (let i = 0; i < 12; i++) lire();
    m.suivre("node:exporter", () => m.avancer(2000))();
    const bilan = m.relever(depuis, m.maintenant());
    expect(causeDuBlocage(bilan, 2700).valeurs.noms).toBe("node:exporter (2 s), fichier:lire (1 s)");
  });

  it("une traite qui couvre moins de la moitié du blocage n'en est pas la cause : tout ce qui était en cours se dit", () => {
    const m = montage();
    const depuis = m.maintenant();
    m.suivre("doc:ouvrir", () => new Promise(() => {}))();
    m.suivre("python:info", () => m.avancer(1000))();
    m.avancer(8000);
    expect(causeDuBlocage(m.relever(depuis, m.maintenant()), 8500)).toEqual({ cle: "principal.encours", valeurs: { noms: "doc:ouvrir, python:info" } });
  });

  it("chaque tour repart d'un relevé neuf : un blocage fini n'est pas reproché au suivant", () => {
    const m = montage();
    let depuis = m.maintenant();
    m.suivre("python:info", () => m.avancer(5000))();
    expect(m.relever(depuis, m.maintenant()).tenus).toHaveLength(1);
    depuis = m.maintenant();
    m.avancer(5000);
    expect(m.relever(depuis, m.maintenant())).toEqual({ tenus: [], enCours: [] });
  });
});

describe("la vue du fil veilleur, pendant que le blocage dure", () => {
  it("nomme la fonction qui tient, seule ; sinon celles en cours ; sinon rien de suivi", () => {
    const m = montage();
    expect(causeVueDuFil(m.vue, m.noms)).toEqual({ cle: "principal.sanscause", valeurs: {} });
    m.suivre("sdcpp:klein", () => new Promise(() => {}))();
    m.suivre("doc:ouvrir", () => new Promise(() => {}))();
    expect(causeVueDuFil(m.vue, m.noms)).toEqual({ cle: "principal.encours", valeurs: { noms: "sdcpp:klein, doc:ouvrir" } });
    m.suivre("python:info", () => {
      expect(causeVueDuFil(m.vue, m.noms)).toEqual({ cle: "principal.cause", valeurs: { noms: "python:info" } });
      m.suivre("dedans", () => {})();
      expect(causeVueDuFil(m.vue, m.noms).valeurs.noms, "un appel imbriqué rend la place à celui qui l'entoure").toBe("python:info");
    })();
    expect(causeVueDuFil(m.vue, m.noms).cle).toBe("principal.encours");
  });
});

describe("le branchement", () => {
  it("LE TÉMOIN LIT LE BILAN À CHAQUE TOUR, et l'écrit après la ligne du blocage", async () => {
    let t = 0;
    let rappel: () => void = () => {};
    const r = creerReleve({ horloge: () => t });
    const notes: [string, string, unknown][] = [];
    const app = { whenReady: () => Promise.resolve(), on: () => {} };
    r.suivre("au chargement", () => { t += 9000; })();
    installerPrincipalOccupe({ app, ipcMain: { handle: () => {} }, relever: r.relever,
      noter: (niveau: string, cle: string, v: unknown) => notes.push([niveau, cle, v]),
      surveiller: (o: object) => surveillerLeRetard({ ...o, horloge: () => t, repeter: (f: () => void) => { rappel = f; return {}; } }) });
    await Promise.resolve();
    t += 5000; rappel();
    expect(notes.splice(0), "ce qui a précédé le témoin n'est pas reproché au premier blocage").toEqual([
      ["avertissement", "principal.occupe", { duree: 4 }], ["avertissement", "principal.sanscause", {}],
    ]);
    r.suivre("python:info", () => { t += 1400; })();
    t += 500; rappel();
    expect(notes, "sous le seuil, rien").toEqual([]);
    t += 2700; rappel();
    expect(notes.splice(0), "ni au blocage suivant ce qu'un tour sans blocage a vu").toEqual([
      ["avertissement", "principal.occupe", { duree: 2 }], ["avertissement", "principal.sanscause", {}],
    ]);
    r.suivre("doc:ouvrir", () => { t += 6000; })();
    rappel();
    expect(notes).toEqual([
      ["avertissement", "principal.occupe", { duree: 5 }], ["avertissement", "principal.cause", { noms: "doc:ouvrir (5 s)" }],
    ]);
  });

  it("les trois phrases existent dans les deux langues, et portent les noms", () => {
    for (const langue of ["fr", "en"]) {
      for (const cle of ["principal.cause", "principal.encours"]) expect(T.formuler(langue, cle, { noms: "doc:ouvrir (5 s)" })).toContain("doc:ouvrir (5 s)");
      expect(T.formuler(langue, "principal.sanscause")).not.toBe("principal.sanscause");
    }
    expect(T.TEXTES.en["principal.cause"]).not.toBe(T.TEXTES.fr["principal.cause"]);
  });

  it("main.cjs suit CHAQUE canal sous son nom, avant le premier, et les deux protocoles", () => {
    const main = readFileSync(new URL("./main.cjs", import.meta.url), "utf8");
    const emballage = main.indexOf("handleSansProprietaire(canal, releve.suivre(canal, ");
    expect(emballage).toBeGreaterThan(-1);
    const premier = main.search(/^\s*(ipcMain\.handle\(|installer\w+\(\{|const plantages = )/m);
    expect(premier).toBeGreaterThan(emballage);
    for (const schema of ["SCHEMA_RESSOURCE", "SCHEMA_MEDIA"]) expect(main).toContain(`protocol.handle(${schema}, releve.suivre(${schema}, `);
    expect(main).toMatch(/installerPlantages\(\{[^}]*\breleve \}\)/);
    const plantages = readFileSync(new URL("./plantages.cjs", import.meta.url), "utf8");
    expect(plantages).toContain('setInterval(releve.suivre("flushStorageData", f), ms)');
  });
});
