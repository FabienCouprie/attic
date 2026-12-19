// electron/veilleur-principal.test.ts — Un blocage du principal s'écrit pendant qu'il dure, et la relance
// qui suit une mort pendant un blocage le dit (D68-A).
//
// MESURÉ AVANT, LE 2026-12-14 DANS ELECTRON : le principal tué net pendant un blocage, le journal n'en
// disait rien, la relance notait une heure 49 s antérieure à la mort, et rien ne paraissait à l'écran.
// Ces cas tiennent le tour du veilleur, sa ligne, la relecture de la séance, le battement que le témoin de
// D31-A lui donne, et un vrai fil qui écrit pendant que le fil des cas est tenu. La boîte du lancement a
// les siens : `boite-du-lancement.test.ts`.
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fs from "node:fs";

const requerir = createRequire(import.meta.url);
const { SEUIL_VEILLE_MS, MARQUE, creerVeille, creerCompteur, lignesDeBlocage, installerVeilleur } = requerir("./veilleur-principal.cjs");
const { creerJournal, seancePrecedente } = requerir("./journal-plantages.cjs");
const { constaterInterruption } = requerir("./plantages.cjs");
const { surveillerLeRetard, installerPrincipalOccupe, SEUIL_MS, PERIODE_MS } = requerir("./principal-occupe.cjs");
const T = requerir("./plantages-textes.cjs");
const { creerReleve } = requerir("./releve-des-fonctions.cjs");

describe("le tour du veilleur", () => {
  /** Fait tourner le veilleur toutes les `pas` ms, avec le battement que rend `battement(t)`. */
  function derouler(tour: (b: number, t: number) => unknown, debut: number, fin: number, pas: number, battement: (t: number) => number) {
    const vus: unknown[] = [];
    for (let t = debut; t <= fin; t += pas) { const r = tour(battement(t), t); if (r) vus.push({ t, ...(r as object) }); }
    return vus;
  }

  it("se tait tant que le principal bat", () => {
    const tour = creerVeille();
    expect(derouler(tour, 0, 60_000, 500, (t) => 1 + Math.floor(t / 500))).toEqual([]);
  });

  it("n'arme rien avant le premier battement : un principal pas encore prêt n'est pas bloqué", () => {
    const tour = creerVeille();
    expect(derouler(tour, 0, 20_000, 500, () => 0)).toEqual([]);
  });

  it("ÉCRIT LE BLOCAGE UNE FOIS, au seuil, avec l'heure du dernier battement vu", () => {
    const tour = creerVeille();
    // Bat jusqu'à 10 000, puis plus rien jusqu'à 40 000.
    const vus = derouler(tour, 0, 40_000, 500, (t) => 1 + Math.floor(Math.min(t, 10_000) / 500));
    expect(vus).toEqual([{ t: 10_000 + SEUIL_VEILLE_MS, depuis: 10_000 }]);
  });

  it("se tait sous le seuil, et réécrit un second blocage", () => {
    const tour = creerVeille();
    // Un battement à 0, puis rien jusqu'à 2 999 : sous le seuil.
    expect(derouler(tour, 0, 2999, 250, () => 1)).toEqual([]);
    // Deux blocages : de 0 à 5 000, puis de 5 000 (un battement) à 20 000.
    const vus = derouler(creerVeille(), 0, 20_000, 500, (t) => (t < 5000 ? 1 : 2));
    expect(vus).toEqual([{ t: SEUIL_VEILLE_MS, depuis: 0 }, { t: 5000 + SEUIL_VEILLE_MS, depuis: 5000 }]);
  });

  it("UN VEILLEUR SUSPENDU (le système endormi) n'accuse pas le principal", () => {
    const tour = creerVeille();
    tour(5, 0);
    expect(tour(5, 60_000), "le veilleur lui-même n'a pas tourné pendant une minute").toBeNull();
    expect(tour(5, 60_500)).toBeNull();
    expect(tour(5, 60_000 + SEUIL_VEILLE_MS)).toEqual({ depuis: 60_000 });
  });

  it("son seuil dépasse celui du témoin d'une période et plus : un blocage écrit sera écrit à sa fin", () => {
    expect(SEUIL_VEILLE_MS - PERIODE_MS).toBeGreaterThanOrEqual(SEUIL_MS);
  });
});

describe("le compte du temps éveillé, que le témoin retire de ses retards", () => {
  it("compte le temps où le fil tourne, et rien de celui où il dort ; l'horloge reculée n'enlève rien", () => {
    const compter = creerCompteur();
    expect(compter(1_000_000), "le premier tour arme : zéro voudrait dire « ne compte pas »").toBe(1);
    expect(compter(1_000_500)).toBe(500);
    expect(compter(1_000_500 + SEUIL_VEILLE_MS - 1), "un tour en retard, mais le fil a tourné").toBe(SEUIL_VEILLE_MS - 1);
    expect(compter(90_000_000), "endormi").toBe(0);
    expect(compter(90_000_500)).toBe(500);
    expect(compter(80_000_000), "l'horloge du système remise").toBe(0);
    expect(compter(80_000_500)).toBe(500);
  });

  it("UN BLOCAGE ÉCRIT PENDANT QU'IL DURE EST TOUJOURS ÉCRIT À SA FIN, même coupé par une veille", () => {
    // Sans quoi la relance croirait la séance morte pendant lui. Le fil et le principal battent décalés
    // de `decalage` ; le principal est tenu 3,6 s, l'ordinateur dort une heure, puis le principal revient.
    for (let decalage = 0; decalage < PERIODE_MS; decalage += 50) {
      const compter = creerCompteur();
      const tour = creerVeille();
      let t = 0;
      let compte = 0;
      let battement = 0;
      let rappel: () => void = () => {};
      const dits: string[] = [];
      const filDuVeilleur = (a: number) => { compte += compter(a); if (tour(battement, a)) dits.push("figé"); };
      surveillerLeRetard({ battre: () => { battement++; }, horloge: () => t, eveil: () => compte,
        signaler: () => dits.push("occupé"), signalerVeille: () => dits.push("veille"), repeter: (f: () => void) => { rappel = f; return {}; } });
      for (let a = 0; a <= 10_000; a += 50) {
        t = a;
        if (a % PERIODE_MS === 0) rappel();
        if (a % PERIODE_MS === decalage) filDuVeilleur(a);
      }
      for (let a = 10_050; a <= 13_600; a += 50) { t = a; if (a % PERIODE_MS === decalage) filDuVeilleur(a); }
      t = 13_600 + 3_600_000;
      filDuVeilleur(t);
      rappel();
      expect(dits, `décalage ${decalage}`).toEqual(["figé", "veille", "occupé"]);
    }
  });
});

describe("la ligne d'un blocage, et la séance qui meurt pendant lui", () => {
  const depuis = new Date(2026, 11, 14, 21, 33, 4).getTime();
  const maintenant = depuis + 3000;

  const cause = { cle: "principal.cause", valeurs: { noms: "doc:ouvrir" } };

  it("est une ligne du journal : niveau, source, clé, début et heure lisible, dans la langue donnée, puis sa cause", () => {
    const texte = lignesDeBlocage({ depuis, maintenant, langue: "fr", cause });
    expect(texte.endsWith("\n")).toBe(true);
    const [e, c] = texte.trim().split("\n").map((x: string) => JSON.parse(x));
    expect(c).toEqual({ t: new Date(maintenant).toISOString(), niveau: "avertissement", source: "principal",
      message: "Cause du blocage : doc:ouvrir.", ...cause });
    expect(e).toMatchObject({ niveau: "avertissement", source: "principal", cle: "principal.fige",
      t: new Date(maintenant).toISOString(), valeurs: { depuis: "21:33:04", debut: new Date(depuis).toISOString() } });
    expect(e.message).toBe("Le processus principal est occupé depuis 21:33:04, et le blocage dure encore : la fenêtre ne répond plus aux clics.");
    const anglais = lignesDeBlocage({ depuis, maintenant, langue: "en", cause });
    expect(anglais).toContain("busy since 21:33:04");
    expect(anglais).toContain("Cause of the block: doc:ouvrir.");
  });

  /** Un journal relu d'un dossier jetable, dont le fichier porte ces lignes. */
  function relire(lignes: object[], ajout = "") {
    const dossier = mkdtempSync(join(tmpdir(), "attic-veilleur-"));
    try {
      writeFileSync(join(dossier, "plantages.log"), lignes.map((l) => JSON.stringify(l)).join("\n") + "\n" + ajout);
      return seancePrecedente(creerJournal({ dossier, fs }).entrees());
    } finally { rmSync(dossier, { recursive: true, force: true }); }
  }
  const l = (cle: string, t = "2026-12-14T20:00:00.000Z", valeurs?: object) => ({ t, niveau: "avertissement", source: "principal", message: cle, cle, valeurs });

  it("UNE SÉANCE DONT LE BLOCAGE N'A PAS DE FIN EST MORTE PENDANT LUI : la ligne du fil, relue, le dit", () => {
    const p = relire([l("demarrage")], lignesDeBlocage({ depuis, maintenant, langue: "fr", cause }));
    expect(p).toEqual({ finie: false, derniere: new Date(maintenant).toISOString(), figee: new Date(depuis).toISOString() });
  });

  it("un blocage que le témoin a fini ne compte pas, un second qui dure encore compte", () => {
    const fige = (debut: string) => l("principal.fige", debut, { debut });
    expect(relire([l("demarrage"), fige("A"), l("principal.occupe")])).toEqual({ finie: false, derniere: "2026-12-14T20:00:00.000Z" });
    expect(relire([l("demarrage"), fige("A"), l("principal.occupe"), fige("B")])!.figee).toBe("B");
    expect(relire([l("demarrage"), fige("A"), l("demarrage")]), "le blocage d'une séance plus ancienne").not.toHaveProperty("figee");
    expect(relire([l("demarrage"), l("principal.fige", "C")])!.figee, "sans début, l'heure de la ligne").toBe("C");
  });

  it("la relance l'écrit avec le début du blocage, et non l'heure de la dernière ligne ; une séance finie ne dit rien", () => {
    const notees: object[] = [];
    const journal = { noter: (e: object) => { notees.push(e); return e; } };
    const debut = new Date(depuis).toISOString();
    const e = constaterInterruption({ journal, etat: { langue: "fr" }, precedente: { finie: false, derniere: "2026-12-14T19:00:00.000Z", figee: debut }, maintenant: new Date(maintenant) });
    expect(e).toMatchObject({ cle: "seance.interrompue.figee", valeurs: { depuis: "21:33:04" }, niveau: "avertissement" });
    expect(e.message).toContain("pendant que le processus principal était occupé, depuis 21:33:04");
    expect(constaterInterruption({ journal, etat: { langue: "fr" }, precedente: { finie: true, derniere: debut, figee: debut } })).toBeNull();
    expect(notees).toHaveLength(1);
  });

  it("ses textes existent dans les deux langues", () => {
    for (const cle of ["principal.fige", "seance.interrompue.figee", "dialogue.figee.message", "dialogue.figee.detail"]) {
      expect(T.TEXTES.fr, cle).toHaveProperty([cle]);
      expect(T.TEXTES.en, cle).toHaveProperty([cle]);
    }
    const source = readFileSync(new URL("./veilleur-principal.cjs", import.meta.url), "utf8");
    for (const [, cle] of source.matchAll(/(?:formuler\(|formuler\(langue, )"([\w.]+)"/g)) expect(T.TEXTES.fr, cle).toHaveProperty([cle]);
  });
});

/** Une application réduite à `whenReady`, à ses écouteurs, et à ce qu'il faut pour les déclencher. */
function application() {
  const app = new EventEmitter() as EventEmitter & { whenReady: () => Promise<void> };
  app.whenReady = () => Promise.resolve();
  return app;
}

describe("installerVeilleur : le fil, son battement, sa langue", () => {
  function fil() {
    const f = new EventEmitter() as EventEmitter & { unref: () => void; postMessage: (m: unknown) => void; terminate: () => void };
    f.unref = vi.fn(); f.postMessage = vi.fn(); f.terminate = vi.fn();
    return f;
  }

  it("lance le fil à l'application prête, sur ce fichier, avec le battement partagé ; battre l'avance", async () => {
    const app = application();
    const f = fil();
    const creerFil = vi.fn(() => f);
    const etat = { langue: "fr" };
    const releve = creerReleve();
    releve.suivre("doc:ouvrir", () => {});
    const v = installerVeilleur({ app, chemin: "C:/profil/plantages.log", etat, creerFil, releve });
    expect(creerFil).not.toHaveBeenCalled();
    await Promise.resolve(); await Promise.resolve();
    expect(creerFil).toHaveBeenCalledTimes(1);
    const [fichier, { workerData }] = creerFil.mock.calls[0] as unknown as [string, { workerData: Record<string, unknown> }];
    expect(fichier).toMatch(/veilleur-principal\.cjs$/);
    expect(workerData).toMatchObject({ marque: MARQUE, chemin: "C:/profil/plantages.log", langue: "fr", seuilMs: SEUIL_VEILLE_MS });
    expect(workerData.noms).toEqual(["doc:ouvrir"]);
    expect(workerData.fonctions).toBe(releve.vue.buffer);
    expect(f.unref).toHaveBeenCalled();
    const vue = new Int32Array(workerData.battement as SharedArrayBuffer);
    v.battre(); v.battre();
    expect(Atomics.load(vue, 0)).toBe(2);
    expect(v.eveil(), "le fil n'a pas encore compté").toBe(0);
    Atomics.add(new BigInt64Array(workerData.compte as SharedArrayBuffer), 0, 501n);
    expect(v.eveil()).toBe(501);
    expect(f.postMessage).not.toHaveBeenCalled();
    etat.langue = "en";
    v.battre(); v.battre();
    expect(f.postMessage).toHaveBeenCalledTimes(1);
    expect(f.postMessage).toHaveBeenLastCalledWith({ langue: "en", noms: ["doc:ouvrir"] });
    releve.suivre("flushStorageData", () => {});
    v.battre(); v.battre();
    expect(f.postMessage, "une fonction suivie après le départ du fil lui est annoncée").toHaveBeenCalledTimes(2);
    expect(f.postMessage).toHaveBeenLastCalledWith({ langue: "en", noms: ["doc:ouvrir", "flushStorageData"] });
    app.emit("will-quit");
    expect(f.terminate).toHaveBeenCalled();
  });

  it("un fil qui ne part pas, ou qui tombe, se dit, et battre ne lève jamais", async () => {
    const dire = vi.fn();
    const v = installerVeilleur({ app: application(), chemin: "x", etat: { langue: "fr" }, dire, creerFil: () => { throw new Error("pas de fil"); } });
    await Promise.resolve(); await Promise.resolve();
    expect(dire).toHaveBeenCalledWith("[attic] le veilleur du principal s'est arrêté : pas de fil");
    expect(() => v.battre()).not.toThrow();
    const f = fil();
    const dire2 = vi.fn();
    const creerFil2 = vi.fn(() => f);
    const v2 = installerVeilleur({ app: application(), chemin: "x", etat: { langue: "fr" }, dire: dire2, creerFil: creerFil2 });
    await Promise.resolve(); await Promise.resolve();
    const { workerData: donnees } = (creerFil2.mock.calls[0] as unknown as [string, { workerData: { compte: SharedArrayBuffer } }])[1];
    Atomics.add(new BigInt64Array(donnees.compte), 0, 700n);
    expect(v2.eveil()).toBe(700);
    f.emit("error", new Error("tombé"));
    expect(v2.eveil(), "un fil tombé ne compte plus : le témoin revient à son seul retard").toBe(0);
    expect(dire2).toHaveBeenCalledWith("[attic] le veilleur du principal s'est arrêté : tombé");
  });

  it("LE TÉMOIN DE D31-A BAT À CHAQUE TOUR, même quand son signalement lève, et un battement qui lève ne l'arrête pas", () => {
    let rappel: () => void = () => {};
    let t = 0;
    const battre = vi.fn();
    surveillerLeRetard({ battre, signaler: () => { throw new Error("journal tombé"); }, horloge: () => t, repeter: (f: () => void) => { rappel = f; return {}; } });
    t = 500; rappel();
    t = 9000; rappel();
    expect(battre).toHaveBeenCalledTimes(2);
    const signaux: number[] = [];
    surveillerLeRetard({ battre: () => { throw new Error("veilleur tombé"); }, signaler: ({ ms }: { ms: number }) => signaux.push(ms),
      horloge: () => t, repeter: (f: () => void) => { rappel = f; return {}; } });
    t += 3000;
    expect(() => rappel()).not.toThrow();
    expect(signaux).toEqual([2500]);
  });

  it("installerPrincipalOccupe donne le battement à sa minuterie, à l'application prête", async () => {
    const battre = vi.fn();
    const surveiller = vi.fn(() => () => {});
    installerPrincipalOccupe({ app: application(), ipcMain: { handle: vi.fn() }, noter: vi.fn(), battre, surveiller });
    await Promise.resolve(); await Promise.resolve();
    expect((surveiller.mock.calls[0] as unknown as [{ battre: unknown }])[0].battre).toBe(battre);
  });

  it("plantages.cjs donne au témoin le battement du veilleur", () => {
    const source = readFileSync(new URL("./plantages.cjs", import.meta.url), "utf8");
    expect(source).toMatch(/installerPrincipalOccupe\(\{[\s\S]*?battre: veilleur\.battre, eveil: veilleur\.eveil, relever: releve\.relever \}\)/);
    expect(source).toMatch(/installerVeilleur\(\{ [^}]*\breleve \}\)/);
  });

  it("SUR UN VRAI FIL, LE BLOCAGE DU FIL DES CAS S'ÉCRIT PENDANT QU'IL DURE, une fois, et pas sans blocage", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "attic-veilleur-"));
    const chemin = join(dossier, "plantages.log");
    const app = application();
    // La période et le seuil sont réduits ici pour que le cas reste bref ; le calcul est le même.
    const releve = creerReleve();
    const v = installerVeilleur({ app, chemin, etat: { langue: "fr" }, periodeMs: 20, seuilMs: 300, releve });
    // Suivie APRÈS le départ du fil : son nom lui arrive par un battement.
    await Promise.resolve(); await Promise.resolve();
    const tenir = releve.suivre("doc:ouvrir", (ms: number) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { /* le fil des cas tenu, comme le principal */ } });
    const battement = setInterval(v.battre, 20);
    try {
      await new Promise((r) => setTimeout(r, 600));
      expect(() => readFileSync(chemin, "utf8"), "le témoin : sans blocage, rien n'est écrit").toThrow();
      const tenu = Date.now();
      const compte = v.eveil();
      expect(compte, "le fil compte").toBeGreaterThan(0);
      tenir(900);
      expect(v.eveil() - compte, "il compte aussi pendant que ce fil-ci est tenu").toBeGreaterThanOrEqual(600);
      const lignes = readFileSync(chemin, "utf8").trim().split("\n").map((x) => JSON.parse(x));
      expect(lignes, "écrites PENDANT le blocage : ce fil n'a pas encore rendu la main").toHaveLength(2);
      expect(lignes[0].cle).toBe("principal.fige");
      expect(lignes[1], "et ce qui le tient est nommé").toMatchObject({ cle: "principal.cause", message: "Cause du blocage : doc:ouvrir." });
      const debut = Date.parse(lignes[0].valeurs.debut);
      expect(debut).toBeGreaterThanOrEqual(tenu - 200);
      expect(debut).toBeLessThanOrEqual(tenu + 50);
      expect(Date.parse(lignes[0].t) - debut).toBeGreaterThanOrEqual(300);
    } finally {
      clearInterval(battement);
      app.emit("will-quit");
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});
