// electron/principal-occupe.test.ts — Un principal occupé plus de 2 s s'écrit au journal (D31-A).
//
// MESURÉ AVANT, LE 2026-12-13 : le principal tenu 90 s par une boucle, le processus a survécu, et
// rien ne l'a écrit au journal des plantages. Ces cas tiennent la minuterie qui mesure son propre
// retard, sur une horloge à eux puis sur une vraie boucle bloquée, et le branchement au journal.
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const requerir = createRequire(import.meta.url);
const { surveillerLeRetard, installerPrincipalOccupe, secondes, PERIODE_MS, SEUIL_MS } = requerir("./principal-occupe.cjs");
const T = requerir("./plantages-textes.cjs");

/** Une horloge et une minuterie à la main : `tour(ms)` avance l'horloge, puis fait revenir la minuterie. */
function montage(seuilMs = SEUIL_MS) {
  let t = 1000;
  let rappel: (() => void) | null = null;
  const signaux: number[] = [];
  const arretes: unknown[] = [];
  const minuteur = { unref: vi.fn() };
  const arreter = surveillerLeRetard({
    signaler: ({ ms }: { ms: number }) => signaux.push(ms),
    horloge: () => t,
    repeter: (f: () => void, ms: number) => { expect(ms).toBe(PERIODE_MS); rappel = f; return minuteur; },
    arreter: (j: unknown) => arretes.push(j),
    seuilMs,
  });
  return { signaux, arretes, minuteur, arreter, tour: (ms: number) => { t += ms; rappel?.(); } };
}

describe("surveillerLeRetard : la minuterie mesure son propre retard", () => {
  it("se tait tant que la minuterie revient à l'heure", () => {
    const m = montage();
    for (let i = 0; i < 20; i++) m.tour(PERIODE_MS + 40);
    expect(m.signaux).toEqual([]);
  });

  it("signale un retard de 2 s et plus, et lui seul, avec la durée du retard", () => {
    const m = montage();
    m.tour(PERIODE_MS + 1999);
    expect(m.signaux).toEqual([]);
    m.tour(PERIODE_MS + 2000);
    m.tour(PERIODE_MS);
    m.tour(PERIODE_MS + 37_400);
    expect(m.signaux).toEqual([2000, 37_400]);
  });

  it("ne retient pas le processus, et s'arrête", () => {
    const m = montage();
    expect(m.minuteur.unref).toHaveBeenCalled();
    m.arreter();
    expect(m.arretes).toEqual([m.minuteur]);
  });

  it("un signalement qui lève ne fait pas lever la minuterie", () => {
    let rappel: () => void = () => {};
    let t = 0;
    surveillerLeRetard({ signaler: () => { throw new Error("journal tombé"); }, horloge: () => t,
      repeter: (f: () => void) => { rappel = f; return {}; } });
    t = 5000;
    expect(() => rappel()).not.toThrow();
  });

  it("SUR UNE VRAIE BOUCLE TENUE, le retard revient avec la durée du blocage", async () => {
    const signaux: number[] = [];
    // La période et le seuil sont réduits ici pour que le cas reste bref ; le calcul est le même.
    const arreter = surveillerLeRetard({ signaler: ({ ms }: { ms: number }) => signaux.push(ms), periodeMs: 20, seuilMs: 300 });
    try {
      await new Promise((r) => setTimeout(r, 60));
      const debut = Date.now();
      while (Date.now() - debut < 450) { /* le principal tenu */ }
      await new Promise((r) => setTimeout(r, 60));
    } finally {
      arreter();
    }
    expect(signaux.length).toBeGreaterThanOrEqual(1);
    expect(Math.max(...signaux)).toBeGreaterThanOrEqual(300);
  });
});

describe("une mise en veille n'est pas un blocage", () => {
  /** Le témoin, sur une horloge à la main, et le compte d'un fil veilleur que le cas avance lui-même. */
  function montageAvecVeilleur() {
    let t = 1000;
    let compte = 1;
    let rappel: () => void = () => {};
    const dits: [string, number][] = [];
    surveillerLeRetard({
      signaler: ({ ms }: { ms: number }) => dits.push(["occupé", ms]),
      signalerVeille: ({ depuis }: { depuis: number }) => dits.push(["veille depuis", depuis]),
      horloge: () => t, eveil: () => compte, repeter: (f: () => void) => { rappel = f; return {}; },
    });
    /** Le temps avance de `ms`, dont `eveille` où le fil veilleur a tourné. */
    return { dits, heure: () => t, oublier: () => { compte = 0; }, tour: (ms: number, eveille = ms) => { t += ms; compte += eveille; rappel(); } };
  }

  it("L'ORDINATEUR ENDORMI DIX-HUIT HEURES ne dit pas le principal occupé : il dit la veille, et son début", () => {
    const m = montageAvecVeilleur();
    m.tour(PERIODE_MS);
    const endormi = m.heure();
    m.tour(65_628_500, 480);
    expect(m.dits).toEqual([["veille depuis", endormi]]);
    m.tour(PERIODE_MS);
    m.tour(PERIODE_MS);
    expect(m.dits, "dite une seule fois").toHaveLength(1);
  });

  it("le principal seul tenu reste un blocage, de toute sa durée, malgré l'imprécision des deux minuteries", () => {
    const m = montageAvecVeilleur();
    m.tour(PERIODE_MS);
    // Le fil bat toutes les 500 ms lui aussi : son compte peut avoir un tour de retard, ou d'avance.
    m.tour(PERIODE_MS + 11_000, 11_000);
    m.tour(PERIODE_MS + 11_000, 12_000);
    m.tour(PERIODE_MS + 2000, 2000);
    expect(m.dits).toEqual([["occupé", 11_000], ["occupé", 11_000], ["occupé", 2000]]);
  });

  it("une veille PUIS un blocage se disent tous les deux, le blocage pour sa seule part", () => {
    const m = montageAvecVeilleur();
    const debut = m.heure();
    m.tour(993_000 + 7000 + PERIODE_MS, 7000 + PERIODE_MS);
    expect(m.dits).toEqual([["veille depuis", debut], ["occupé", 7000]]);
  });

  it("sans compte du fil, pas encore parti ou tombé, le retard entier est un blocage, comme avant", () => {
    const m = montageAvecVeilleur();
    m.oublier();
    m.tour(PERIODE_MS + 9000, 0);
    m.tour(PERIODE_MS + 9000, 9500);
    expect(m.dits).toEqual([["occupé", 9000], ["occupé", 9000]]);
  });

  it("une veille mal reçue n'empêche ni la minuterie de tourner, ni le blocage d'être dit", () => {
    let rappel: () => void = () => {};
    let t = 0;
    let compte = 1;
    const occupe: number[] = [];
    surveillerLeRetard({ signalerVeille: () => { throw new Error("journal tombé"); }, signaler: ({ ms }: { ms: number }) => occupe.push(ms),
      horloge: () => t, eveil: () => compte, repeter: (f: () => void) => { rappel = f; return {}; } });
    t = 60_000; compte = 5001;
    expect(() => rappel()).not.toThrow();
    expect(occupe).toEqual([4500]);
  });
});

describe("installerPrincipalOccupe : le pouls et le journal", () => {
  function application() {
    const app = Object.assign(new EventEmitter(), { whenReady: () => Promise.resolve() });
    const canaux = new Map<string, () => unknown>();
    const ipcMain = { handle: (canal: string, f: () => unknown) => canaux.set(canal, f) };
    return { app, canaux, ipcMain };
  }

  it("le pouls répond tout de suite, sans rien faire", () => {
    const { app, canaux, ipcMain } = application();
    installerPrincipalOccupe({ app, ipcMain, noter: () => {}, surveiller: () => () => {} });
    expect(canaux.get("principal:pouls")?.()).toBe(true);
  });

  it("une fois l'application prête, chaque retard est noté sous sa clé, en secondes, et la sortie arrête tout", async () => {
    const { app, ipcMain } = application();
    const notes: [string, string, unknown][] = [];
    let temoin = {} as { signaler: (s: { ms: number; bilan: object }) => void; signalerVeille: (s: { depuis: number }) => void; eveil: unknown; relever: unknown };
    const arreter = vi.fn();
    const eveil = () => 0;
    const relever = () => ({ tenus: [], enCours: [] });
    installerPrincipalOccupe({ app, ipcMain, eveil, relever, noter: (niveau: string, cle: string, v: unknown) => notes.push([niveau, cle, v]),
      surveiller: (o: typeof temoin) => { temoin = o; return arreter; } });
    await Promise.resolve();
    expect(temoin.eveil).toBe(eveil);
    expect(temoin.relever).toBe(relever);
    temoin.signaler({ ms: 37_449, bilan: { tenus: [{ nom: "doc:ouvrir", ms: 36_900 }], enCours: ["sdcpp:klein"] } });
    const depuis = Date.parse("2026-12-15T01:30:52.000Z");
    temoin.signalerVeille({ depuis });
    expect(notes).toEqual([
      ["avertissement", "principal.occupe", { duree: 37 }],
      ["avertissement", "principal.cause", { noms: "doc:ouvrir (36 s)" }],
      ["info", "principal.suspendu", { depuis: T.heureLisible(depuis), debut: "2026-12-15T01:30:52.000Z" }],
    ]);
    app.emit("will-quit");
    expect(arreter).toHaveBeenCalledTimes(1);
  });

  it("la clé se dit dans les deux langues, et dit que la durée est un minimum", () => {
    expect(T.formuler("fr", "principal.occupe", { duree: 37 }))
      .toBe("Le processus principal a été occupé au moins 37 s : la fenêtre ne répondait plus aux clics.");
    expect(T.formuler("en", "principal.occupe", { duree: 37 })).toMatch(/^The main process was busy for at least 37 s/);
    // « Au moins » : la durée s'arrondit par défaut.
    expect(secondes(2999)).toBe(2);
    expect(secondes(3000)).toBe(3);
    expect(T.formuler("fr", "principal.suspendu", { depuis: "02:30:52" }))
      .toBe("Attic n'a pas tourné depuis 02:30:52 : l'ordinateur était en veille, ou le programme suspendu.");
    expect(T.formuler("en", "principal.suspendu", { depuis: "02:30:52" })).toMatch(/^Attic has not run since 02:30:52/);
  });

  it("le préchargement donne le pouls à la page, sur ce canal-là", async () => {
    // Chargé sur un faux « electron », comme dans `preload-adresse-data.test.ts`.
    const appels: unknown[][] = [];
    let api: Record<string, (...a: unknown[]) => Promise<unknown>> = {};
    const electron = {
      contextBridge: { exposeInMainWorld: (_n: string, a: typeof api) => { api = a; } },
      ipcRenderer: { on: () => undefined, removeListener: () => undefined, send: () => undefined,
        invoke: async (...a: unknown[]) => { appels.push(a); return true; }, sendSync: () => undefined },
      webUtils: {},
    };
    const cheminElectron = requerir.resolve("electron");
    const cheminPont = requerir.resolve("./preload.cjs");
    const avant = requerir.cache[cheminElectron];
    requerir.cache[cheminElectron] = { id: cheminElectron, filename: cheminElectron, loaded: true, exports: electron } as unknown as NodeJS.Module;
    delete requerir.cache[cheminPont];
    try { requerir(cheminPont); } finally {
      if (avant) requerir.cache[cheminElectron] = avant; else delete requerir.cache[cheminElectron];
      delete requerir.cache[cheminPont];
    }
    expect(await api.pouls()).toBe(true);
    expect(appels).toEqual([["principal:pouls"]]);
  });

  it("plantages.cjs le branche sur le journal, au niveau qu'il donne, et lui donne le compte du veilleur", () => {
    const source = readFileSync(resolve(__dirname, "plantages.cjs"), "utf8");
    expect(source).toMatch(/installerPrincipalOccupe\(\{ app, ipcMain, noter: \(niveau, cle, valeurs\) => journal\.noter\(\{\s*niveau, source: "principal", cle, valeurs[\s\S]*?eveil: veilleur\.eveil, relever: releve\.relever \}\);/);
  });
});
