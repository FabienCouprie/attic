// electron/temporaires.test.ts — Le dossier temporaire choisi sert, et seul ce que le registre nomme s'efface.
//
// CE QUI DOIT ÊTRE TENU (D80-C, 2026-12-20), chaque règle de `temporaires.cjs` par un cas :
//   - le dossier du système par défaut, celui de `config.json` s'il est écrit, créé au besoin ;
//   - un dossier choisi qui refuse l'écriture ne fait pas échouer le calcul, et se dit une fois ;
//   - un temporaire est inscrit tant qu'il vit, et son inscription part avec lui ;
//   - sous « effacer », ce qu'une séance morte a laissé s'efface au lancement, et rien d'autre ;
//   - sous « garder », rien ne s'efface, et passer plus tard à « effacer » emporte tout ;
//   - aucun autre module d'`electron/` ne crée de temporaire dans le système.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const require_ = createRequire(import.meta.url);
const fs = require_("fs") as typeof import("node:fs");

/** Une séance neuve : le module relu, comme au lancement d'Attic. */
function seance(valeurs: Record<string, unknown> = {}) {
  delete require_.cache[require_.resolve("./temporaires.cjs")];
  const t = require_("./temporaires.cjs");
  const fini: Promise<void> = t.installerTemporaires({
    app: { getPath: () => profil, whenReady: () => Promise.resolve() },
    valeurs: { dossierTemporaire: choisi, temporairesLaisses: "garder", ...valeurs },
  });
  return { ...t, fini } as {
    creerDossierTemporaire(nom: string): string; ecrireScriptTemporaire(nom: string, texte: string): { dossier: string; chemin: string };
    effacerTemporaire(chemin: string): void; estANous(chemin: unknown): boolean; fini: Promise<void>;
  };
}

let bac: string, profil: string, choisi: string;
const registre = () => { try { return readdirSync(join(profil, "temporaires-en-cours")); } catch { return []; } };
beforeEach(() => {
  bac = mkdtempSync(join(realpathSync(tmpdir()), "essai-temporaires-"));
  profil = join(bac, "profil");
  choisi = join(bac, "choisi", "dedans");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); rmSync(bac, { recursive: true, force: true }); });

describe("le dossier des temporaires", () => {
  it("LE DOSSIER DE « config.json » SERT, créé au besoin, aux dossiers comme aux scripts, chacun dans le sien", () => {
    const t = seance();
    const dossier = t.creerDossierTemporaire("ced"), script = t.ecrireScriptTemporaire("script.py", "print(1)");
    expect([dirname(dossier), dirname(script.dossier)]).toEqual([choisi, choisi]);
    expect(basename(dossier)).toMatch(/^attic-ced-.{6}$/);
    expect(basename(script.dossier)).toMatch(/^attic-script-.{6}$/);
    expect(script.chemin).toBe(join(script.dossier, "script.py"));
    expect(readFileSync(script.chemin, "utf8")).toBe("print(1)");
  });

  it("UN SCRIPT QUI NE S'ÉCRIT PAS NE LAISSE NI DOSSIER NI INSCRIPTION", () => {
    const t = seance();
    vi.spyOn(fs, "writeFileSync").mockImplementation((c) => { if (String(c).endsWith("script.py")) throw Object.assign(new Error("plein"), { code: "ENOSPC" }); });
    expect(() => t.ecrireScriptTemporaire("script.py", "print(1)")).toThrow("plein");
    vi.restoreAllMocks();
    expect([readdirSync(choisi), registre()]).toEqual([[], []]);
  });

  it("SANS RIEN D'ÉCRIT, celui du système", () => {
    const t = seance({ dossierTemporaire: tmpdir() });
    const dossier = t.creerDossierTemporaire("essai");
    expect(dirname(dossier)).toBe(tmpdir());
    t.effacerTemporaire(dossier);
    expect(existsSync(dossier)).toBe(false);
  });

  it("UN DOSSIER CHOISI QUI REFUSE L'ÉCRITURE ne fait pas échouer le calcul, et se dit une fois", () => {
    const fichier = join(bac, "un-fichier");
    writeFileSync(fichier, "");
    const t = seance({ dossierTemporaire: join(fichier, "impossible") });
    const crees = [t.creerDossierTemporaire("essai"), t.creerDossierTemporaire("essai"), t.ecrireScriptTemporaire("essai.py", "").dossier];
    expect(crees.map((c) => dirname(c))).toEqual([tmpdir(), tmpdir(), tmpdir()]);
    expect(console.warn).toHaveBeenCalledTimes(1);
    crees.forEach(t.effacerTemporaire);
    expect(crees.some((c) => existsSync(c))).toBe(false);
  });
});

describe("le registre des temporaires", () => {
  it("UN TEMPORAIRE EST INSCRIT TANT QU'IL VIT, et son inscription part avec lui", () => {
    const t = seance();
    const dossier = t.creerDossierTemporaire("ced");
    writeFileSync(join(dossier, "entree.wav"), "son");
    expect(registre()).toHaveLength(1);
    t.effacerTemporaire(dossier);
    expect(existsSync(dossier)).toBe(false);
    expect(registre()).toEqual([]);
  });

  it("UN TEMPORAIRE QU'ON NE PEUT PAS EFFACER garde son inscription, et part au lancement suivant", async () => {
    const t = seance();
    const dossier = t.creerDossierTemporaire("ced");
    const vrai = fs.rmSync;
    const tenu = vi.spyOn(fs, "rmSync").mockImplementation((c, o) => {
      if (c === dossier) throw Object.assign(new Error("tenu"), { code: "EBUSY" });
      vrai(c, o);
    });
    t.effacerTemporaire(dossier);
    tenu.mockRestore();
    expect([existsSync(dossier), registre().length]).toEqual([true, 1]);
    await seance({ temporairesLaisses: "effacer" }).fini;
    expect([existsSync(dossier), registre().length]).toEqual([false, 0]);
  });

  it("UN REGISTRE QUI REFUSE L'ÉCRITURE ne retient pas le calcul", () => {
    mkdirSync(profil);
    writeFileSync(join(profil, "temporaires-en-cours"), "un fichier à sa place");
    expect(existsSync(seance().creerDossierTemporaire("ced"))).toBe(true);
  });
});

describe("ce qu'une séance morte a laissé", () => {
  it("« EFFACER » EFFACE CE QUE LE REGISTRE NOMME, et rien d'autre, serait-ce au nom d'Attic", async () => {
    const morte = seance();
    const dossier = morte.creerDossierTemporaire("acestep"), script = morte.ecrireScriptTemporaire("script.py", "").dossier;
    writeFileSync(join(dossier, "chanson.wav"), "son");
    const autre = join(choisi, "attic-acestep-autre1");
    mkdirSync(autre);
    await seance({ temporairesLaisses: "effacer" }).fini;
    expect([dossier, script, autre].map((c) => existsSync(c))).toEqual([false, false, true]);
    expect(registre()).toEqual([]);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining("2 laissé(s)"));
  });

  it("« GARDER » LAISSE TOUT, et passer plus tard à « effacer » emporte aussi ces séances-là", async () => {
    const a = seance().creerDossierTemporaire("ced");
    const b = seance().creerDossierTemporaire("ced");
    await seance().fini;
    expect([existsSync(a), existsSync(b), registre().length]).toEqual([true, true, 2]);
    await seance({ temporairesLaisses: "effacer" }).fini;
    expect([existsSync(a), existsSync(b), registre().length]).toEqual([false, false, 0]);
  });

  it("CE QUE LA SÉANCE NEUVE CRÉE PENDANT L'EFFACEMENT RESTE", async () => {
    const reste = seance().creerDossierTemporaire("ced");
    const neuve = seance({ temporairesLaisses: "effacer" });
    const vivant = neuve.creerDossierTemporaire("ced");
    await neuve.fini;
    expect([existsSync(reste), existsSync(vivant), registre().length]).toEqual([false, true, 1]);
  });

  it("UNE INSCRIPTION FAUSSE NE FAIT RIEN EFFACER, et s'oublie", async () => {
    const precieux = join(bac, "precieux");
    mkdirSync(precieux);
    mkdirSync(join(profil, "temporaires-en-cours"), { recursive: true });
    const contenus = [JSON.stringify({ chemin: precieux }), JSON.stringify({ chemin: "attic-relatif" }), JSON.stringify({ chemin: 3 }), "null", "{\"chemin\": \"C:", ""];
    contenus.forEach((c, i) => writeFileSync(join(profil, "temporaires-en-cours", `1-a-${i}.json`), c));
    await seance({ temporairesLaisses: "effacer" }).fini;
    expect(existsSync(precieux)).toBe(true);
    expect(registre()).toEqual([]);
  });

  it("UN TEMPORAIRE D'ATTIC EST UN CHEMIN ABSOLU, À SON NOM : le registre ne fait effacer rien d'autre", () => {
    const { estANous } = seance();
    expect(estANous(join(bac, "attic-ced-abcdef"))).toBe(true);
    for (const faux of [join(bac, "precieux"), bac, join("attic-ced-abcdef"), join("temp", "attic-ced-abcdef"), "", null, 3]) expect(estANous(faux), String(faux)).toBe(false);
  });

  it("UNE JONCTION S'EFFACE SANS CE QU'ELLE DÉSIGNE", async () => {
    const precieux = join(bac, "precieux");
    mkdirSync(precieux);
    writeFileSync(join(precieux, "a-garder.txt"), "");
    const dossier = seance().creerDossierTemporaire("ced");
    symlinkSync(precieux, join(dossier, "lien"), "junction");
    await seance({ temporairesLaisses: "effacer" }).fini;
    expect([existsSync(dossier), existsSync(join(precieux, "a-garder.txt"))]).toEqual([false, true]);
  });

  it("UN DISQUE DÉBRANCHÉ GARDE SON INSCRIPTION ; un temporaire déjà parti perd la sienne", async () => {
    const t = seance();
    const parti = t.creerDossierTemporaire("ced");
    rmSync(parti, { recursive: true });
    const inscrits = registre();
    writeFileSync(join(profil, "temporaires-en-cours", "1-a-9.json"), JSON.stringify({ chemin: join(bac, "disque absent", "attic-ced-abcdef") }));
    expect(inscrits).toHaveLength(1);
    await seance({ temporairesLaisses: "effacer" }).fini;
    expect(registre()).toEqual(["1-a-9.json"]);
  });
});

describe("les modules d'electron/", () => {
  it("AUCUN NE CRÉE DE TEMPORAIRE DANS LE SYSTÈME SANS PASSER PAR « temporaires.cjs »", () => {
    const FORME = /mkdtemp|\btmpdir\(\)|getPath\("temp"\)/;
    const sansPasser = readdirSync(__dirname)
      .filter((f) => f.endsWith(".cjs") && f !== "temporaires.cjs")
      .flatMap((f) => readFileSync(join(__dirname, f), "utf8").split("\n").map((l, i) => ({ f, l, i })))
      // `main.cjs` LIT CE DOSSIER, sans rien y créer : le défaut de la clé, et les partages réseau connus.
      .filter(({ f, l }) => FORME.test(l) && !/^\s*(\/\/|\*)/.test(l) && !(f === "main.cjs" && /temporaire: os\.tmpdir\(\)|dossiersDeLApplication:/.test(l)));
    expect(sansPasser.map(({ f, i, l }) => `${f}:${i + 1} ${l.trim()}`)).toEqual([]);
  });
});
