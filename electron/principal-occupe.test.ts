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
    const notes: [string, unknown][] = [];
    let signaler: (s: { ms: number }) => void = () => {};
    const arreter = vi.fn();
    installerPrincipalOccupe({ app, ipcMain, noter: (cle: string, v: unknown) => notes.push([cle, v]),
      surveiller: (o: { signaler: typeof signaler }) => { signaler = o.signaler; return arreter; } });
    await Promise.resolve();
    signaler({ ms: 37_449 });
    expect(notes).toEqual([["principal.occupe", { duree: 37 }]]);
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

  it("plantages.cjs le branche sur le journal, au même niveau que les autres avertissements du principal", () => {
    const source = readFileSync(resolve(__dirname, "plantages.cjs"), "utf8");
    expect(source).toMatch(/installerPrincipalOccupe\(\{ app, ipcMain, noter: \(cle, valeurs\) => journal\.noter\(\{\s*niveau: "avertissement", source: "principal"/);
  });
});
