// electron/instance-unique-blocage.test.ts — Un second lancement pendant un blocage du principal n'est plus
// perdu : il laisse sa marque, et la fin du blocage ramène la fenêtre (D69-A).
//
// MESURÉ AVANT, LE 2026-12-14 DANS ELECTRON : le principal bloqué depuis 7 s, un second lancement sortait
// en 0,2 s sans rien montrer, et la fenêtre réduite restait réduite après le blocage ; sans blocage, elle
// revenait. Ces cas tiennent la marque, sa lecture à la fin d'un blocage, et l'âge qui la fait écarter.
import { describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fs from "node:fs";

const requerir = createRequire(import.meta.url);
const { MARQUE_SECOND_LANCEMENT, laisserLaMarque, poserInstanceUnique } = requerir("./instance-unique.cjs");
const { surveillerLeRetard } = requerir("./principal-occupe.cjs");

/** Un profil jetable, et une application d'Electron réduite au verrou, au profil et aux écouteurs. */
function application(verrou: boolean, dossier: string) {
  const ecouteurs = new Map<string, () => void>();
  const app = {
    requestSingleInstanceLock: vi.fn(() => verrou),
    getPath: (nom: string) => { expect(nom).toBe("userData"); return dossier; },
    on: (nom: string, f: () => void) => { ecouteurs.set(nom, f); },
    relaunch: vi.fn(),
  };
  return { app, ecouteurs };
}

/** Une fenêtre réduite qui note ce qu'on lui fait. */
function fenetre() {
  const gestes: string[] = [];
  return { gestes, isDestroyed: () => false, isMinimized: () => true,
    restore: () => gestes.push("restore"), show: () => gestes.push("show"), focus: () => gestes.push("focus") };
}

function avecProfil(f: (dossier: string) => void | Promise<void>) {
  return async () => {
    const dossier = mkdtempSync(join(tmpdir(), "attic-instance-"));
    try { await f(dossier); } finally { rmSync(dossier, { recursive: true, force: true }); }
  };
}

/** Pose l'instance, sur une horloge à la main, et rend la fin de blocage à déclencher. `disque` : le vrai sans lui. */
function premiere(dossier: string, disque?: Pick<typeof fs, "readFileSync" | "unlinkSync">) {
  const { app, ecouteurs } = application(true, dossier);
  let signaler: (s: { ms: number }) => void = () => {};
  const arreter = vi.fn();
  const surveiller = vi.fn((o: { signaler: typeof signaler }) => { signaler = o.signaler; return arreter; });
  let maintenant = Date.parse("2026-12-14T20:35:40.000Z");
  const principale = fenetre();
  const dire = vi.fn();
  expect(poserInstanceUnique({ app, fenetres: () => [principale], creerFenetre: vi.fn(), dire, surveiller, fs: disque, horloge: () => maintenant })).toBe(true);
  const marquer = (iso: string) => laisserLaMarque({ app, horloge: () => Date.parse(iso) });
  return {
    app, ecouteurs, principale, dire, arreter, marquer,
    finDeBlocage: (ms: number) => signaler({ ms }),
    avancer: (ms: number) => { maintenant += ms; },
    marque: join(dossier, MARQUE_SECOND_LANCEMENT),
  };
}

describe("le second lancement laisse sa marque (D69-A)", () => {
  it("un verrou refusé laisse la marque, son heure, et rend false sans rien poser d'autre", avecProfil((dossier) => {
    const { app, ecouteurs } = application(false, dossier);
    expect(poserInstanceUnique({ app, fenetres: () => [], creerFenetre: vi.fn(), horloge: () => 0 })).toBe(false);
    expect(ecouteurs.size).toBe(0);
    const lue = JSON.parse(readFileSync(join(dossier, MARQUE_SECOND_LANCEMENT), "utf8"));
    expect(Date.parse(lue.t)).toBeGreaterThan(Date.now() - 60_000);
  }));

  it("une marque impossible à écrire ne lève pas", () => {
    expect(() => laisserLaMarque({ app: { getPath: () => { throw new Error("pas de profil"); } } })).not.toThrow();
    expect(() => laisserLaMarque({ app: { getPath: () => "Z:/n/existe/pas" } })).not.toThrow();
  });
});

describe("la fin d'un blocage sert le second lancement qui l'a attendue (D69-A)", () => {
  it("UNE MARQUE DU BLOCAGE RAMÈNE LA FENÊTRE RÉDUITE, le dit, et s'efface", avecProfil((dossier) => {
    const p = premiere(dossier);
    // Le blocage a duré 20 s jusqu'à 20:35:40 ; le second lancement est venu à 20:35:27.
    p.marquer("2026-12-14T20:35:27.300Z");
    p.finDeBlocage(20_000);
    expect(p.principale.gestes, "avant D69-A, la fenêtre restait réduite").toEqual(["restore", "show", "focus"]);
    expect(p.dire).toHaveBeenCalledWith("[attic] second lancement pendant un blocage du principal : servi à la fin du blocage");
    expect(existsSync(p.marque)).toBe(false);
  }));

  it("UN DISQUE LENT NE VIEILLIT PAS LA MARQUE : l'heure se prend avant de la lire", avecProfil((dossier) => {
    // VU SUR LA CI LE 2026-12-19, dans le cas de la vraie boucle plus bas : 1,8 s au lieu de 0,6, et rien
    // de ramené. Ici le second lancement vient au début du blocage, et lire sa marque prend 1,5 s.
    const p = premiere(dossier, {
      readFileSync: ((...a: Parameters<typeof readFileSync>) => { p.avancer(1500); return readFileSync(...a); }) as typeof readFileSync,
      unlinkSync: fs.unlinkSync,
    });
    p.marquer("2026-12-14T20:35:20.000Z");
    p.finDeBlocage(20_000);
    expect(p.principale.gestes).toEqual(["restore", "show", "focus"]);
  }));

  it("UNE MARQUE PLUS ANCIENNE QUE LE BLOCAGE s'efface sans rien ramener", avecProfil((dossier) => {
    const p = premiere(dossier);
    // Un second lancement servi par `second-instance` à 20:30, puis un blocage de 20 s fini à 20:35:40.
    p.marquer("2026-12-14T20:30:00.000Z");
    p.finDeBlocage(20_000);
    expect(p.principale.gestes).toEqual([]);
    expect(existsSync(p.marque)).toBe(false);
  }));

  it("sans marque, ou avec une marque illisible, la fin d'un blocage ne fait rien", avecProfil((dossier) => {
    const p = premiere(dossier);
    expect(() => p.finDeBlocage(20_000)).not.toThrow();
    fs.writeFileSync(p.marque, "{coupée");
    expect(() => p.finDeBlocage(20_000)).not.toThrow();
    expect(p.principale.gestes).toEqual([]);
  }));

  it("pendant la sortie, la marque du blocage relance Attic au lieu de montrer la fenêtre (D55-A)", avecProfil((dossier) => {
    const p = premiere(dossier);
    p.ecouteurs.get("before-quit")!();
    p.marquer("2026-12-14T20:35:30.000Z");
    p.finDeBlocage(20_000);
    expect(p.app.relaunch).toHaveBeenCalledTimes(1);
    expect(p.principale.gestes).toEqual([]);
  }));

  it("la minuterie s'arrête à la sortie", avecProfil((dossier) => {
    const p = premiere(dossier);
    p.ecouteurs.get("will-quit")!();
    expect(p.arreter).toHaveBeenCalledTimes(1);
  }));

  it("SUR UNE VRAIE BOUCLE TENUE, la marque laissée pendant le blocage ramène la fenêtre à sa fin", avecProfil(async (dossier) => {
    const { app, ecouteurs } = application(true, dossier);
    const principale = fenetre();
    // La période et le seuil sont réduits ici pour que le cas reste bref ; le calcul est le même.
    poserInstanceUnique({ app, fenetres: () => [principale], creerFenetre: vi.fn(), dire: vi.fn(),
      surveiller: (o: object) => surveillerLeRetard({ ...o, periodeMs: 20, seuilMs: 300 }) });
    try {
      await new Promise((r) => setTimeout(r, 60));
      const debut = Date.now();
      while (Date.now() - debut < 200) { /* le principal tenu */ }
      laisserLaMarque({ app });
      while (Date.now() - debut < 450) { /* toujours tenu */ }
      expect(principale.gestes, "rien tant que le blocage dure").toEqual([]);
      await new Promise((r) => setTimeout(r, 80));
      expect(principale.gestes).toEqual(["restore", "show", "focus"]);
    } finally {
      ecouteurs.get("will-quit")!();
    }
  }));
});
