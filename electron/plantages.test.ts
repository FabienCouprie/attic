// electron/plantages.test.ts — Ce que fait l'application quand une de ses parties meurt ou se fige.
//
// Chaque cas porte une décision de Fabien du 2026-12-12 (D1 à D9), prise sur des pannes reproduites
// le même jour dans une instance jetable, ou la fin de séance qu'il a demandée ensuite. Les doublures remplacent Electron ; l'épreuve dans
// l'application, elle, a été faite à la main et sa méthode est dans le CHANGELOG.
import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const { installerEcouteurs, constaterInterruption, lireConsole, texteDe, MORT_GPU_FATALE, ECRITURE_PERIODIQUE_MS } = require_("./plantages.cjs");
const { creerJournal } = require_("./journal-plantages.cjs");
const T = require_("./plantages-textes.cjs");

/** Un disque qui accepte tout et ne garde rien : ces cas lisent la mémoire du journal. */
const disqueMuet = {
  readFileSync: () => { throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); },
  statSync: () => ({ size: 0 }), renameSync: () => {}, appendFileSync: () => {}, mkdirSync: () => {},
};

function contenu(type = "window") {
  const wc: any = new EventEmitter();
  wc.getType = () => type;
  wc.reload = vi.fn();
  return wc;
}

function montage({ reponse = 0, langue = "fr" } = {}) {
  const app: any = new EventEmitter();
  app.isReady = () => true;
  app.whenReady = () => Promise.resolve();
  const proc = new EventEmitter();
  const wc = contenu();
  const fenetre: any = { webContents: wc, isDestroyed: () => false, isVisible: () => true, close: vi.fn() };
  const BrowserWindow = { fromWebContents: (c: unknown) => (c === wc ? fenetre : null) };
  const dialogues: any[] = [];
  const dialog = {
    showMessageBox: vi.fn((...args: any[]) => {
      const options = args.length === 2 ? args[1] : args[0];
      dialogues.push({ parent: args.length === 2 ? args[0] : null, options });
      return Promise.resolve({ response: reponse });
    }),
  };
  const flushStorageData = vi.fn();
  const session = { defaultSession: { flushStorageData } };
  const journal = creerJournal({ dossier: "/profil", fs: disqueMuet });
  const etat = { langue };
  const ouvrirJournal = vi.fn();
  let leJournal: unknown = null;
  let maintenant = 1_000_000;
  const horloge = () => maintenant;
  // Un minuteur à la main : chaque `tic()` joue une période de D7-B.
  const minuteurs: { f: () => void; ms: number }[] = [];
  const arretes: unknown[] = [];
  installerEcouteurs({
    app, BrowserWindow, dialog, session, journal, etat, proc, ouvrirJournal,
    estLeJournal: (c: unknown) => c === leJournal, horloge,
    repeter: (f: () => void, ms: number) => { const j = { f, ms }; minuteurs.push(j); return j; },
    arreter: (j: unknown) => { arretes.push(j); },
  });
  return {
    minuteurs, arretes, tic: () => { for (const j of minuteurs) j.f(); },
    app, proc, wc, fenetre, dialog, dialogues, flushStorageData, journal, etat, ouvrirJournal,
    poserJournal: (c: unknown) => { leJournal = c; },
    avancer: (ms: number) => { maintenant += ms; },
    entrees: () => journal.entrees().filter((e: any) => e.cle !== "stockage.ecrit"),
  };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));

describe("D1 — le rendu mort", () => {
  it("journalise, écrit le stockage, et propose de recharger dans la langue de l'interface", async () => {
    const m = montage();
    m.app.emit("render-process-gone", {}, m.wc, { reason: "crashed", exitCode: 2 });
    const [e] = m.entrees();
    expect([e.niveau, e.source, e.cle, e.valeurs]).toEqual(["erreur", "page", "rendu.arrete", { raison: "crashed", code: 2 }]);
    expect(e.message).toBe("Page arrêtée : plantage (code 2).");
    expect(m.flushStorageData).toHaveBeenCalledTimes(1);
    expect(m.dialogues).toHaveLength(1);
    expect(m.dialogues[0].parent).toBe(m.fenetre);
    expect(m.dialogues[0].options.buttons).toEqual(["Recharger", "Fermer la fenêtre"]);
    await attendre();
    expect(m.wc.reload).toHaveBeenCalledTimes(1);
    expect(m.entrees().at(-1).cle).toBe("rendu.recharge");
  });

  it("ferme la fenêtre quand on le choisit", async () => {
    const m = montage({ reponse: 1 });
    m.app.emit("render-process-gone", {}, m.wc, { reason: "oom", exitCode: -1 });
    await attendre();
    expect(m.fenetre.close).toHaveBeenCalledTimes(1);
    expect(m.wc.reload).not.toHaveBeenCalled();
  });

  it("parle anglais quand l'interface est en anglais", () => {
    const m = montage({ langue: "en" });
    m.app.emit("render-process-gone", {}, m.wc, { reason: "oom", exitCode: -1 });
    expect(m.dialogues[0].options.message).toBe("Attic's page stopped (out of memory).");
    expect(m.dialogues[0].options.buttons).toEqual(["Reload", "Close the window"]);
  });

  it("ignore une sortie propre, et n'empile pas deux dialogues sur la même fenêtre", () => {
    const m = montage();
    m.app.emit("render-process-gone", {}, m.wc, { reason: "clean-exit", exitCode: 0 });
    expect(m.entrees()).toHaveLength(0);
    m.app.emit("render-process-gone", {}, m.wc, { reason: "crashed", exitCode: 2 });
    m.app.emit("render-process-gone", {}, m.wc, { reason: "crashed", exitCode: 2 });
    expect(m.dialogues).toHaveLength(1);
    expect(m.entrees()).toHaveLength(2);
  });

  it("ne dérange pas pour une fenêtre cachée : le journal suffit", () => {
    const m = montage();
    m.fenetre.isVisible = () => false;
    m.app.emit("render-process-gone", {}, m.wc, { reason: "crashed", exitCode: 2 });
    expect(m.dialogues).toHaveLength(0);
    expect(m.entrees()).toHaveLength(1);
  });

  it("recharge la fenêtre du journal sans rien demander, une fois par minute au plus", () => {
    const m = montage();
    const duJournal = contenu();
    m.poserJournal(duJournal);
    m.app.emit("render-process-gone", {}, duJournal, { reason: "crashed", exitCode: 2 });
    m.app.emit("render-process-gone", {}, duJournal, { reason: "crashed", exitCode: 2 });
    expect(duJournal.reload).toHaveBeenCalledTimes(1);
    m.avancer(60_000);
    m.app.emit("render-process-gone", {}, duJournal, { reason: "crashed", exitCode: 2 });
    expect(duJournal.reload).toHaveBeenCalledTimes(2);
    expect(m.dialogues).toHaveLength(0);
  });
});

describe("D3 et D4 — le principal", () => {
  it("D3 : journalise l'exception avec sa pile, écrit le stockage, et la dit une fois par séance", async () => {
    const m = montage({ reponse: 0 });
    const erreur = new Error("boum");
    m.proc.emit("uncaughtException", erreur);
    m.proc.emit("uncaughtException", new Error("encore"));
    const [a, b] = m.entrees();
    expect([a.niveau, a.source, a.cle, a.valeurs]).toEqual(["erreur", "principal", "principal.exception", { message: "boum" }]);
    expect(a.pile).toBe(erreur.stack);
    expect(b.valeurs.message).toBe("encore");
    expect(m.flushStorageData).toHaveBeenCalledTimes(2);
    expect(m.dialogues).toHaveLength(1);
    expect(m.dialogues[0].parent).toBeNull();
    await attendre();
    expect(m.ouvrirJournal).toHaveBeenCalledTimes(1);
  });

  it("D3 : ne lève jamais depuis l'écouteur, même quand le journal le fait", () => {
    const m = montage();
    m.journal.noter = () => { throw new Error("journal cassé"); };
    expect(() => m.proc.emit("uncaughtException", new Error("boum"))).not.toThrow();
  });

  it("D4 : journalise le rejet, sans dialogue", () => {
    const m = montage();
    m.proc.emit("unhandledRejection", "raison en chaîne");
    m.proc.emit("unhandledRejection", { code: 7 });
    expect(m.entrees().map((e: any) => [e.niveau, e.cle, e.valeurs.message])).toEqual([
      ["avertissement", "principal.rejet", "raison en chaîne"],
      ["avertissement", "principal.rejet", "{ code: 7 }"],
    ]);
    expect(m.dialogues).toHaveLength(0);
  });
});

describe("D5 — les processus enfants", () => {
  it("compte les morts du GPU, écrit le stockage, et dit combien il en reste avant la fermeture", () => {
    const m = montage();
    m.app.emit("child-process-gone", {}, { type: "GPU", reason: "crashed", exitCode: -1073741819 });
    m.app.emit("child-process-gone", {}, { type: "GPU", reason: "crashed", exitCode: -1073741819 });
    expect(m.entrees().map((e: any) => e.valeurs.n)).toEqual([1, 2]);
    expect(m.entrees()[1].message).toBe("Processus graphique arrêté : plantage (code -1073741819), 2 fois depuis le lancement.");
    expect(m.flushStorageData).toHaveBeenCalledTimes(2);
    expect(m.dialogues.map((d) => d.options.detail)).toEqual([
      expect.stringContaining(`Il en reste ${MORT_GPU_FATALE - 1} avant`),
      expect.stringContaining(`Il en reste ${MORT_GPU_FATALE - 2} avant`),
    ]);
    // LE DIALOGUE DE LA MORT PRÉCÉDENTE EST FERMÉ : seul le dernier compte est à l'écran.
    expect(m.dialogues[0].options.signal.aborted).toBe(true);
    expect(m.dialogues[1].options.signal.aborted).toBe(false);
  });

  it("journalise les autres processus sans dialogue, et ignore leur sortie propre", () => {
    const m = montage();
    m.app.emit("child-process-gone", {}, { type: "Utility", reason: "killed", exitCode: 1, serviceName: "audio.mojom.AudioService", name: "Audio Service" });
    m.app.emit("child-process-gone", {}, { type: "Utility", reason: "clean-exit", exitCode: 0 });
    expect(m.entrees().map((e: any) => [e.niveau, e.message])).toEqual([
      ["avertissement", "Processus Utility (Audio Service) arrêté : processus tué (code 1)."],
    ]);
    expect(m.dialogues).toHaveLength(0);
    expect(m.flushStorageData).not.toHaveBeenCalled();
  });
});

describe("D2 — la fenêtre figée", () => {
  it("journalise le début une fois, et la fin avec sa durée", () => {
    const m = montage();
    const wc = contenu();
    m.app.emit("web-contents-created", {}, wc);
    wc.emit("unresponsive");
    m.avancer(16_000);
    wc.emit("unresponsive");
    m.avancer(4_400);
    wc.emit("responsive");
    expect(m.entrees().map((e: any) => [e.niveau, e.cle, e.valeurs])).toEqual([
      ["avertissement", "gel.debut", {}],
      ["detail", "gel.fin", { duree: 20 }],
    ]);
  });

  it("ne suit que les fenêtres, pas les outils de développement", () => {
    const m = montage();
    const outils = contenu("remote");
    m.app.emit("web-contents-created", {}, outils);
    outils.emit("unresponsive");
    expect(m.entrees()).toHaveLength(0);
  });
});

describe("D9 — les erreurs de la page, par sa console", () => {
  const ecrire = (wc: EventEmitter, level: string, message: string) => wc.emit("console-message", { level, message, lineNumber: 12, sourceId: "http://localhost:5175/src/ui/App.tsx" });

  it("une erreur non attrapée est une erreur, un rejet un avertissement, le reste du détail éphémère", () => {
    const m = montage();
    const wc = contenu();
    m.app.emit("web-contents-created", {}, wc);
    ecrire(wc, "error", "Uncaught Error: boum");
    ecrire(wc, "error", "Uncaught (in promise) TypeError: x is undefined");
    ecrire(wc, "error", "une erreur attrapée et dite");
    ecrire(wc, "info", "bavard");
    expect(m.entrees().map((e: any) => [e.niveau, e.source, e.cle ?? null, e.cle ? e.valeurs.message : e.message])).toEqual([
      ["erreur", "page", "page.exception", "Error: boum (App.tsx:12)"],
      ["avertissement", "page", "page.rejet", "TypeError: x is undefined (App.tsx:12)"],
      ["detail", "console-page", null, "une erreur attrapée et dite (App.tsx:12)"],
      ["detail", "console-page", null, "bavard (App.tsx:12)"],
    ]);
    expect(m.journal.nonVues()).toBe(1);
  });

  it("D11-B : une erreur attrapée par une frontière, sous la marque, est une erreur avec sa pile ; la ligne de React reste un détail", () => {
    // La marque de la page, relue dans son fichier : si la copie du principal diverge, ce cas tombe.
    const page = readFileSync(new URL("../src/ui/marque-frontiere.ts", import.meta.url), "utf8");
    const marque = /export const MARQUE_FRONTIERE = "([^"]+)";/.exec(page)?.[1];
    expect(marque, "la marque n'est plus déclarée dans src/ui/marque-frontiere.ts").toBeTruthy();
    const m = montage();
    const wc = contenu();
    m.app.emit("web-contents-created", {}, wc);
    ecrire(wc, "error", "Error: la palette a levé");
    ecrire(wc, "error", `${marque} La palette a levé une erreur. Error: la palette a levé\n    at Palette (palette.js:3)\n\n    at FrontiereLocale`);
    ecrire(wc, "warning", `${marque} une marque sur un autre niveau`);
    expect(m.entrees().map((e: any) => [e.niveau, e.source, e.cle ?? null, e.cle ? e.valeurs.message : e.message])).toEqual([
      ["detail", "console-page", null, "Error: la palette a levé (App.tsx:12)"],
      ["erreur", "page", "page.frontiere", "La palette a levé une erreur. Error: la palette a levé (App.tsx:12)"],
      ["detail", "console-page", null, `${marque} une marque sur un autre niveau (App.tsx:12)`],
    ]);
    const attrapee = m.entrees()[1];
    expect(attrapee.message).toBe("Erreur attrapée dans la page : La palette a levé une erreur. Error: la palette a levé (App.tsx:12)");
    expect(attrapee.pile).toBe("    at Palette (palette.js:3)\n\n    at FrontiereLocale");
    expect(m.journal.nonVues(), "la pastille monte").toBe(1);
  });

  it("lit aussi les arguments positionnels d'avant Electron 35", () => {
    expect(lireConsole([{}, 3, "Uncaught Error: x", 4, "f.js"])).toEqual({ niveau: "error", message: "Uncaught Error: x", ligne: 4, source: "f.js" });
  });

  it("ne recueille pas la console de la fenêtre du journal elle-même", () => {
    const m = montage();
    const duJournal = contenu();
    m.poserJournal(duJournal);
    m.app.emit("web-contents-created", {}, duJournal);
    ecrire(duJournal, "error", "Uncaught Error: dans le journal");
    expect(m.entrees()).toHaveLength(0);
  });
});

describe("D7 — l'écriture du stockage", () => {
  it("un échec se dit au journal, et n'arrête pas l'écouteur", () => {
    const m = montage();
    m.flushStorageData.mockImplementation(() => { throw new Error("session fermée"); });
    m.app.emit("render-process-gone", {}, m.wc, { reason: "crashed", exitCode: 2 });
    expect(m.entrees().map((e: any) => e.cle)).toEqual(["rendu.arrete", "stockage.echec"]);
    expect(m.dialogues).toHaveLength(1);
  });
});

describe("D7-B — le stockage écrit toutes les deux secondes", () => {
  it("écrit en silence à chaque période, une fois l'application prête, et s'arrête à la sortie", async () => {
    const m = montage();
    await attendre();
    expect(m.minuteurs.map((j) => j.ms)).toEqual([2000]);
    expect(ECRITURE_PERIODIQUE_MS).toBe(2000);
    m.tic();
    m.tic();
    expect(m.flushStorageData).toHaveBeenCalledTimes(2);
    // UNE LIGNE TOUTES LES DEUX SECONDES REMPLIRAIT LE JOURNAL : rien n'y entre.
    expect(m.journal.entrees()).toEqual([]);
    m.app.emit("will-quit");
    expect(m.arretes).toEqual([m.minuteurs[0]]);
  });

  it("ne dit que le premier échec, et ne lève jamais", async () => {
    const m = montage();
    await attendre();
    m.flushStorageData.mockImplementation(() => { throw new Error("disque plein"); });
    expect(() => { m.tic(); m.tic(); m.tic(); }).not.toThrow();
    expect(m.journal.entrees().map((e: any) => [e.niveau, e.cle, e.message]))
      .toEqual([["avertissement", "stockage.echec", "Le stockage de la page n'a pas pu être écrit sur le disque : disque plein"]]);
  });
});

describe("la fin de séance", () => {
  it("une sortie propre écrit sa fin, une seule fois", () => {
    const m = montage();
    m.app.emit("will-quit");
    m.app.emit("will-quit");
    expect(m.entrees().map((e: any) => [e.niveau, e.cle, e.message])).toEqual([["info", "seance.fin", "Attic se ferme."]]);
  });

  it("la fin d'une session Windows écrit le stockage puis la fin, avant que le système ne tue le processus", () => {
    const m = montage();
    const fenetre = new EventEmitter();
    m.app.emit("browser-window-created", {}, fenetre);
    fenetre.emit("session-end");
    m.app.emit("will-quit");
    expect(m.flushStorageData).toHaveBeenCalledTimes(1);
    expect(m.entrees().map((e: any) => e.cle)).toEqual(["seance.fin.systeme"]);
  });

  it("le lancement suivant dit une séance arrêtée sans se fermer, en avertissement, à l'heure de sa dernière ligne", () => {
    const journal = creerJournal({ dossier: "/profil", fs: disqueMuet });
    const maintenant = new Date(2026, 11, 12, 15, 0, 0);
    const derniere = new Date(2026, 11, 12, 13, 2, 48).toISOString();
    const e = constaterInterruption({ journal, etat: { langue: "fr" }, precedente: { finie: false, derniere }, maintenant });
    expect([e.niveau, e.source, e.message]).toEqual(["avertissement", "principal",
      "La séance précédente s'est arrêtée sans se fermer ; sa dernière ligne date de 13:02:48. Les gestes de ses dernières secondes peuvent manquer au graphe."]);
    // UN AVERTISSEMENT NE FAIT PAS MONTER LA PASTILLE : un `taskkill` voulu y mène aussi.
    expect(journal.nonVues()).toBe(0);
    // Un autre jour, la date précède l'heure.
    const veille = new Date(2026, 11, 11, 23, 59, 1).toISOString();
    expect(constaterInterruption({ journal, etat: { langue: "en" }, precedente: { finie: false, derniere: veille }, maintenant }).message)
      .toBe("The previous session stopped without closing; its last line dates from 2026-12-11 23:59:01. Edits from its last few seconds may be missing from the graph.");
  });

  it("ne dit rien d'une séance finie, ni au premier lancement", () => {
    const journal = creerJournal({ dossier: "/profil", fs: disqueMuet });
    expect(constaterInterruption({ journal, etat: { langue: "fr" }, precedente: { finie: true, derniere: new Date().toISOString() } })).toBeNull();
    expect(constaterInterruption({ journal, etat: { langue: "fr" }, precedente: null })).toBeNull();
    expect(journal.entrees()).toEqual([]);
  });
});

describe("les mots", () => {
  it("existent dans les deux langues, clé pour clé", () => {
    expect(Object.keys(T.TEXTES.en).sort()).toEqual(Object.keys(T.TEXTES.fr).sort());
  });

  it("couvrent chaque clé que les écouteurs emploient", () => {
    const source = readFileSync(new URL("./plantages.cjs", import.meta.url), "utf8");
    const cles = new Set([
      ...[...source.matchAll(/dire\("\w+", "[\w-]+", "([\w.]+)"/g)].map((x) => x[1]),
      ...[...source.matchAll(/formuler\("([\w.]+)"/g)].map((x) => x[1]),
      ...[...source.matchAll(/(?:marquerFin\(|cle: )"([\w.]+)"/g)].map((x) => x[1]),
    ]);
    for (const neuve of ["demarrage", "seance.fin", "seance.fin.systeme", "seance.interrompue"]) expect([...cles]).toContain(neuve);
    expect(cles.size).toBeGreaterThanOrEqual(15);
    for (const cle of cles) {
      expect(T.TEXTES.fr, cle).toHaveProperty([cle]);
      expect(T.TEXTES.en, cle).toHaveProperty([cle]);
    }
  });

  it("couvrent chaque niveau et chaque source que la fenêtre affiche", () => {
    for (const niveau of ["erreur", "avertissement", "info", "detail"]) expect(T.TEXTES.en).toHaveProperty([`page.mode.${niveau}`]);
    for (const source of ["page", "principal", "processus", "console", "console-page"]) expect(T.TEXTES.en).toHaveProperty([`page.source.${source}`]);
  });

  it("choisissent la langue, remplacent les valeurs, et rendent une raison inconnue telle quelle", () => {
    expect([T.langueDe("fr-FR"), T.langueDe("fr"), T.langueDe("en-US"), T.langueDe(""), T.langueDe("frisian")]).toEqual(["fr", "fr", "en", "en", "en"]);
    expect(T.formuler("en", "gel.fin", { duree: 3 })).toBe("The page responds again; it had not responded for 3 s.");
    expect(T.nommerRaison("fr", "nouvelle-raison")).toBe("nouvelle-raison");
  });

  it("disent le texte d'une valeur levée, Error ou non", () => {
    expect(texteDe(new TypeError("mauvais type"))).toBe("mauvais type");
    expect(texteDe("chaîne")).toBe("chaîne");
    expect(texteDe(undefined)).toBe("undefined");
  });
});
