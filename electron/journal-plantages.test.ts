// electron/journal-plantages.test.ts — Le journal garde ce qui arrive, et ne fait jamais tomber ce qu'il observe.
//
// Ce que ces cas protègent : une ligne JSON par événement sur le disque, le fichier borné avec une
// génération gardée (décision D6-A du 2026-12-12), la séance précédente relue au démarrage pour
// qu'une mort brutale se lise après coup, la console de la page laissée hors du fichier, le détail
// qui ne chasse jamais une erreur de la mémoire, et la séance précédente reconnue finie ou arrêtée
// d'un coup (demande de Fabien du 2026-12-12).
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const { creerJournal, capturerConsole, FICHIER, dernieresLignes, seancePrecedente } = require_("./journal-plantages.cjs");

/** Les chemins de la doublure, en barres obliques : `path.join` écrit des barres inverses sous Windows. */
const norme = (c: string) => c.replace(/\\/g, "/");

/** Un système de fichiers en mémoire, avec les cinq appels que le journal emploie. */
function disque() {
  const fichiers = new Map<string, string>();
  const dossiers = new Set<string>(["/profil"]);
  const parent = (c: string) => c.replace(/\/[^/]*$/, "");
  const absent = (c: string) => Object.assign(new Error(`ENOENT ${c}`), { code: "ENOENT" });
  const lire = (c: string) => { const n = norme(c); if (!fichiers.has(n)) throw absent(n); return fichiers.get(n)!; };
  return {
    fichiers, dossiers,
    readFileSync: (c: string) => lire(c),
    statSync: (c: string) => ({ size: Buffer.byteLength(lire(c)) }),
    renameSync: (a: string, b: string) => { fichiers.set(norme(b), lire(a)); fichiers.delete(norme(a)); },
    appendFileSync: (c: string, s: string) => {
      const n = norme(c);
      if (!dossiers.has(parent(n))) throw absent(n);
      fichiers.set(n, (fichiers.get(n) ?? "") + s);
    },
    mkdirSync: (d: string) => { dossiers.add(norme(d)); },
  };
}

const CHEMIN = `/profil/${FICHIER}`;
const lignesDe = (fs: ReturnType<typeof disque>, c = CHEMIN) => (fs.fichiers.get(c) ?? "").split("\n").filter(Boolean).map((l) => JSON.parse(l));

describe("le journal sur le disque", () => {
  it("écrit une ligne JSON par événement, et pas l'éphémère", () => {
    const fs = disque();
    const j = creerJournal({ dossier: "/profil", fs, maintenant: () => new Date("2026-12-12T12:00:00Z") });
    j.noter({ niveau: "erreur", source: "page", message: "Page arrêtée", cle: "rendu.arrete", valeurs: { raison: "crashed" } });
    j.noter({ niveau: "detail", source: "console-page", message: "bavard", ephemere: true });
    const lignes = lignesDe(fs);
    expect(lignes).toEqual([{ t: "2026-12-12T12:00:00.000Z", niveau: "erreur", source: "page", message: "Page arrêtée", cle: "rendu.arrete", valeurs: { raison: "crashed" } }]);
    expect(j.entrees()).toHaveLength(2);
  });

  it("borne le fichier et garde une génération", () => {
    const fs = disque();
    const j = creerJournal({ dossier: "/profil", fs, limiteOctets: 300 });
    for (let i = 0; i < 20; i++) j.noter({ niveau: "info", source: "console", message: `ligne ${i} ${"x".repeat(40)}` });
    expect(Buffer.byteLength(fs.fichiers.get(CHEMIN)!)).toBeLessThanOrEqual(300);
    expect(fs.fichiers.has(`${CHEMIN}.1`)).toBe(true);
    expect(fs.fichiers.size).toBe(2);
    // LA DERNIÈRE LIGNE EST DANS LE FICHIER COURANT : c'est elle qu'on lit après une mort.
    expect(lignesDe(fs).at(-1).message).toMatch(/^ligne 19 /);
  });

  it("crée le dossier quand il manque, au premier lancement", () => {
    const fs = disque();
    fs.dossiers.clear();
    const j = creerJournal({ dossier: "/profil", fs });
    j.noter({ niveau: "info", source: "principal", message: "démarre" });
    expect(lignesDe(fs)).toHaveLength(1);
    expect(j.etat().echecsEcriture).toBe(0);
  });

  it("ne lève jamais quand le disque refuse : il compte l'échec", () => {
    const fs = disque();
    fs.appendFileSync = () => { throw Object.assign(new Error("EACCES"), { code: "EACCES" }); };
    const j = creerJournal({ dossier: "/profil", fs });
    expect(() => j.noter({ niveau: "erreur", source: "principal", message: "x" })).not.toThrow();
    expect(j.etat().echecsEcriture).toBe(1);
    expect(j.entrees()).toHaveLength(1);
  });
});

describe("la séance précédente", () => {
  it("est relue au démarrage, marquée antérieure, et ne compte pas comme non vue", () => {
    const fs = disque();
    const avant = creerJournal({ dossier: "/profil", fs });
    avant.noter({ niveau: "info", source: "principal", message: "démarre" });
    avant.noter({ niveau: "avertissement", source: "processus", message: "GPU mort 5 fois" });
    const apres = creerJournal({ dossier: "/profil", fs });
    apres.noter({ niveau: "info", source: "principal", message: "démarre encore" });
    const e = apres.entrees();
    expect(e.map((x: any) => [x.message, Boolean(x.anterieure)])).toEqual([
      ["démarre", true], ["GPU mort 5 fois", true], ["démarre encore", false],
    ]);
    expect(e.map((x: any) => x.n)).toEqual([1, 2, 3]);
    expect(apres.nonVues()).toBe(0);
  });

  it("saute une ligne coupée par une mort brutale", () => {
    const fs = disque();
    fs.fichiers.set(CHEMIN, `${JSON.stringify({ t: "x", niveau: "info", source: "s", message: "entière" })}\n{"t":"x","niveau":"err`);
    const j = creerJournal({ dossier: "/profil", fs });
    expect(j.entrees().map((x: any) => x.message)).toEqual(["entière"]);
  });

  it("ne reprend que les dernières lignes", () => {
    expect(dernieresLignes("a\nb\n\nc\nd\n", 2)).toEqual(["c", "d"]);
  });
});

describe("la mémoire", () => {
  it("garde le détail à part : mille lignes de console ne chassent pas l'erreur", () => {
    const j = creerJournal({ dossier: "/profil", fs: disque(), capacite: 5, capaciteDetail: 3 });
    j.noter({ niveau: "erreur", source: "page", message: "la panne" });
    for (let i = 0; i < 1000; i++) j.noter({ niveau: "detail", source: "console-page", message: `b${i}`, ephemere: true });
    const e = j.entrees();
    expect(e.map((x: any) => x.message)).toEqual(["la panne", "b997", "b998", "b999"]);
  });

  it("compte les erreurs non vues, et seulement les erreurs", () => {
    const j = creerJournal({ dossier: "/profil", fs: disque() });
    j.noter({ niveau: "erreur", source: "page", message: "a" });
    j.noter({ niveau: "avertissement", source: "processus", message: "b" });
    j.noter({ niveau: "erreur", source: "principal", message: "c" });
    expect(j.nonVues()).toBe(2);
    j.marquerVues();
    expect(j.nonVues()).toBe(0);
  });

  it("prévient ses abonnés, et un abonné défaillant ne fait pas taire les autres", () => {
    const j = creerJournal({ dossier: "/profil", fs: disque() });
    const bon = vi.fn();
    j.abonner(() => { throw new Error("abonné cassé"); });
    const desabonner = j.abonner(bon);
    j.noter({ niveau: "info", source: "console", message: "un" });
    desabonner();
    j.noter({ niveau: "info", source: "console", message: "deux" });
    expect(bon).toHaveBeenCalledTimes(1);
    expect(bon.mock.calls[0][0].message).toBe("un");
  });

  it("ramène un niveau inconnu à l'info", () => {
    const j = creerJournal({ dossier: "/profil", fs: disque() });
    expect(j.noter({ niveau: "fatal", source: "x", message: "y" }).niveau).toBe("info");
  });
});

describe("la console du principal", () => {
  it("sort encore sur la console, et entre au journal à son niveau", () => {
    const j = creerJournal({ dossier: "/profil", fs: disque() });
    const sorties: string[] = [];
    const cons: any = {
      log: (...a: unknown[]) => sorties.push(`log ${a.join(" ")}`),
      warn: (...a: unknown[]) => sorties.push(`warn ${a.join(" ")}`),
      error: (...a: unknown[]) => sorties.push(`error ${a.join(" ")}`),
      debug: (...a: unknown[]) => sorties.push(`debug ${a.join(" ")}`),
    };
    capturerConsole(cons, j, (...a: unknown[]) => a.join(" "));
    cons.log("[attic]", "démarre");
    cons.warn("prudence");
    cons.error("raté");
    cons.debug("menu");
    expect(sorties).toEqual(["log [attic] démarre", "warn prudence", "error raté", "debug menu"]);
    expect(j.entrees().map((e: any) => [e.niveau, e.source, e.message])).toEqual([
      ["info", "console", "[attic] démarre"],
      ["avertissement", "console", "prudence"],
      // UNE ERREUR ATTRAPÉE ET DITE N'EST PAS UN PLANTAGE : elle ne fait pas monter la pastille.
      ["avertissement", "console", "raté"],
      ["detail", "console", "menu"],
    ]);
    expect(j.nonVues()).toBe(0);
  });
});

describe("la séance précédente", () => {
  /** Une ligne du fichier, telle que `noter` l'écrit ; sans clé, c'est une ligne de console. */
  const ligne = (t: string, cle?: string) => `${JSON.stringify({ t, niveau: "info", source: "principal", message: cle ?? "[attic] …", ...(cle ? { cle } : {}) })}\n`;
  const relire = (texte: string) => {
    const fs = disque();
    fs.fichiers.set(CHEMIN, texte);
    return seancePrecedente(creerJournal({ dossier: "/profil", fs }).entrees());
  };

  it("est finie quand une fin suit son dernier démarrage, même si la console écrit encore après", () => {
    expect(relire(ligne("t1", "demarrage") + ligne("t2") + ligne("t3", "seance.fin") + ligne("t4")))
      .toEqual({ finie: true, derniere: "t4" });
    expect(relire(ligne("t1", "demarrage") + ligne("t2", "seance.fin.systeme"))).toEqual({ finie: true, derniere: "t2" });
  });

  it("s'est arrêtée d'un coup quand son dernier démarrage n'a pas de fin, celle d'une séance plus ancienne ne comptant pas", () => {
    expect(relire(ligne("t1", "demarrage") + ligne("t2", "seance.fin") + ligne("t3", "demarrage") + ligne("t4")))
      .toEqual({ finie: false, derniere: "t4" });
  });

  it("se lit encore quand son démarrage n'est plus dans le fichier, qui a tourné pendant elle", () => {
    expect(relire(ligne("t1") + ligne("t2", "seance.fin"))).toEqual({ finie: true, derniere: "t2" });
    expect(relire(ligne("t1") + ligne("t2"))).toEqual({ finie: false, derniere: "t2" });
  });

  it("date sa dernière ligne entière, quand la mort a coupé la suivante", () => {
    expect(relire(`${ligne("t1", "demarrage")}${ligne("t2")}{"t":"t3","niv`)).toEqual({ finie: false, derniere: "t2" });
  });

  it("n'existe pas au premier lancement, et la séance qui commence n'en est pas une", () => {
    const j = creerJournal({ dossier: "/profil", fs: disque() });
    j.noter({ niveau: "info", source: "principal", message: "démarre", cle: "demarrage" });
    expect(seancePrecedente(j.entrees())).toBeNull();
  });
});
