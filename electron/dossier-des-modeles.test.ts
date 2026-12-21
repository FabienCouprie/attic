// electron/dossier-des-modeles.test.ts — Changer de dossier de modèles : ce qui reste, et « Déplacer ».
//
// SUR DE VRAIS DOSSIERS TEMPORAIRES, parce que tout se joue dans ce que le disque porte à la fin. Seul le
// passage d'un disque à l'autre est joué : `renommer` et `migrer` y lèvent `EXDEV`, comme le système le fait,
// puisqu'une machine d'essai n'a souvent qu'un disque.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statfsSync, symlinkSync, writeFileSync } from "node:fs";
import * as fsp from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AncienDossier, AvancementDeLaFile, ReponseDuDeplacement } from "../types/canaux-des-modeles";

const requerir = createRequire(import.meta.url);
type Migrer = (ancien: string, nouveau: string, injectes?: object) => { dossier: string; action: string };
interface Options {
  profil: string; voulu: string; defaut: string; memoire: string; lireManifeste: () => object; jamais?: string[];
  surChangement?: (dossier: string) => void; migrer?: Migrer; renommer?: (de: string, vers: string) => Promise<void>;
}
interface Service {
  dossier: () => string;
  ancien: () => AncienDossier | null;
  deplacer: (o: { signal: AbortSignal; dire: (etat: AvancementDeLaFile & { nom: string }) => void }) => Promise<ReponseDuDeplacement>;
}
const { servirLeDossierDesModeles } = requerir("./dossier-des-modeles.cjs") as { servirLeDossierDesModeles: (o: Options) => Service };
const { migrerRessources } = requerir("./dossier-ressources.cjs") as { migrerRessources: Migrer };
const { installerIpcModeles } = requerir("./ipc-modeles.cjs") as { installerIpcModeles: (o: object) => unknown };

let base = "";
const dans = (...morceaux: string[]) => join(base, ...morceaux);
const MANIFESTE = { modeles: [{ fichiers: [{ chemin: "oonx/a.onnx" }, { chemin: "magenta/b/poids.bin" }] }] };

function poser(chemin: string, contenu = "x") {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, contenu);
}
const lire = (chemin: string) => readFileSync(chemin, "utf8");
const exdev = () => Object.assign(new Error("EXDEV: cross-device link not permitted"), { code: "EXDEV" });
const entreDisques = async () => { throw exdev(); };

/** Un lancement d'Attic, sur ce dossier choisi. */
const lancer = (voulu: string, options: Partial<Options> = {}) => servirLeDossierDesModeles({
  profil: dans("profil", "ressources"), voulu, defaut: dans("defaut"), memoire: dans("profil", "dossier-des-modeles.json"),
  lireManifeste: () => MANIFESTE, ...options,
});
/** Le même, quand le dossier choisi est sur un autre disque que le profil. */
const lancerAilleurs = (voulu: string, options: Partial<Options> = {}) => lancer(voulu, {
  migrer: (a, n) => migrerRessources(a, n, { renommer: () => { throw exdev(); } }), renommer: entreDisques, ...options,
});
const deplacer = (s: Service, dire: (e: { nom: string }) => void = () => {}, arret = new AbortController()) =>
  s.deplacer({ signal: arret.signal, dire });

let avertis: string[] = [];
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "attic-dossier-modeles-"));
  mkdirSync(dans("profil"));
  avertis = [];
  vi.spyOn(console, "warn").mockImplementation((m: string) => { avertis.push(m); });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); rmSync(base, { recursive: true, force: true }); });

describe("ce qui est resté dans l'ancien dossier se dit", () => {
  it("D'UN DOSSIER CHOISI À UN AUTRE : l'ancien, le nouveau, le poids et le nombre, au panneau et au journal", () => {
    poser(dans("d1", "oonx", "a.onnx"), "douze octets");
    expect(lancer(dans("d1")).ancien(), "au premier lancement, tout est à sa place").toBeNull();
    expect(avertis).toEqual([]);
    const s = lancer(dans("d2"));
    expect(s.dossier()).toBe(dans("d2"));
    expect(s.ancien()).toEqual({ dossier: dans("d1"), vers: dans("d2"), octets: 12, nombre: 1, sert: false });
    expect(avertis.join("\n")).toContain(dans("d1"));
  });

  it("LE RETOUR AU DÉFAUT LE DIT AUSSI, comme un défaut quitté avant que rien ne soit retenu", () => {
    poser(dans("d1", "oonx", "a.onnx"));
    lancer(dans("d1"));
    expect(lancer(dans("defaut")).ancien()?.dossier).toBe(dans("d1"));
    rmSync(dans("profil", "dossier-des-modeles.json"));
    poser(dans("defaut", "oonx", "a.onnx"));
    expect(lancer(dans("d3")).ancien()?.dossier).toBe(dans("defaut"));
  });

  it("DEUX CHANGEMENTS DE SUITE NE FONT PAS OUBLIER LE PREMIER", () => {
    poser(dans("d1", "oonx", "a.onnx"));
    lancer(dans("d1"));
    lancer(dans("d2"));
    expect(lancer(dans("d3")).ancien()?.dossier).toBe(dans("d1"));
  });

  it("NI CE QUI N'EST PAS À ATTIC, NI CE QUE LE NOUVEAU A DÉJÀ : il n'y a alors rien à déplacer", () => {
    poser(dans("d1", "photos", "vacances.jpg"));
    poser(dans("d1", "lettre.txt"));
    poser(dans("d1", "oonx", "a.onnx"), "vieux");
    poser(dans("d2", "oonx", "a.onnx"), "neuf");
    lancer(dans("d1"));
    expect(lancer(dans("d2")).ancien()).toBeNull();
  });

  it("UN DOSSIER ÉCARTÉ N'EST JAMAIS PROPOSÉ : en développement, celui de l'application installée", () => {
    poser(dans("defaut", "oonx", "a.onnx"));
    lancer(dans("defaut"));
    expect(lancer(dans("d2"), { jamais: [dans("defaut")] }).ancien()).toBeNull();
  });

  it("LE NOUVEAU DOSSIER, RANGÉ DANS L'ANCIEN, N'EST PAS UN RESTE", () => {
    poser(dans("d1", "oonx", "a.onnx"));
    lancer(dans("d1"));
    poser(dans("d1", "oonx", "neuf", "oonx", "c.onnx"));
    const s = lancer(dans("d1", "oonx", "neuf"));
    expect(s.ancien()?.nombre).toBe(1);
  });
});

describe("« Déplacer », quand le nouveau dossier sert déjà", () => {
  it("AMÈNE CE QUI MANQUE, LAISSE CE QUI N'EST PAS À ATTIC, ET N'ÉCRASE RIEN", async () => {
    poser(dans("d1", "oonx", "a.onnx"), "modele");
    poser(dans("d1", "oonx", "double.onnx"), "vieux");
    poser(dans("d1", "magenta", "b", "poids.bin"), "poids");
    poser(dans("d1", "photos", "vacances.jpg"), "photo");
    poser(dans("d2", "oonx", "double.onnx"), "neuf");
    lancer(dans("d1"));
    const s = lancer(dans("d2"));
    expect(await deplacer(s)).toEqual({ ok: true, nombre: 2, octets: 11 });
    expect(lire(dans("d2", "oonx", "a.onnx"))).toBe("modele");
    expect(lire(dans("d2", "magenta", "b", "poids.bin"))).toBe("poids");
    expect(lire(dans("d2", "oonx", "double.onnx"))).toBe("neuf");
    expect(lire(dans("d1", "oonx", "double.onnx")), "le doublon reste où il est").toBe("vieux");
    expect(lire(dans("d1", "photos", "vacances.jpg"))).toBe("photo");
    expect(existsSync(dans("d1", "magenta")), "un dossier vidé s'efface").toBe(false);
    expect(s.ancien()).toBeNull();
  });

  it("D'UN DISQUE À L'AUTRE, IL COPIE PUIS EFFACE, et annonce son avancement", async () => {
    poser(dans("d1", "oonx", "a.onnx"), "modele");
    lancer(dans("d1"));
    const s = lancer(dans("d2"), { renommer: entreDisques });
    const annonces: { nom: string }[] = [];
    expect((await deplacer(s, (e) => annonces.push(e))).ok).toBe(true);
    expect(lire(dans("d2", "oonx", "a.onnx"))).toBe("modele");
    expect(existsSync(dans("d1", "oonx", "a.onnx"))).toBe(false);
    expect(annonces[0]).toMatchObject({ nom: join("oonx", "a.onnx"), octets: 6, total: 6, fraction: 1, nombre: 1 });
  });

  it("INTERROMPU, IL GARDE CHAQUE MODÈLE ENTIER D'UN CÔTÉ OU DE L'AUTRE, et propose la suite", async () => {
    for (const n of ["a", "b", "c"]) poser(dans("d1", "oonx", `${n}.onnx`), n.repeat(5));
    lancer(dans("d1"));
    const arret = new AbortController();
    let faits = 0;
    const s = lancer(dans("d2"), {
      renommer: async (de, vers) => { await fsp.rename(de, vers); if (++faits === 1) arret.abort(); },
    });
    expect(await deplacer(s, undefined, arret)).toEqual({ ok: false, annule: true });
    expect(lire(dans("d2", "oonx", "a.onnx"))).toBe("aaaaa");
    expect(s.ancien()).toMatchObject({ nombre: 2, octets: 10 });
    expect((await deplacer(s)).ok).toBe(true);
    expect(lire(dans("d2", "oonx", "c.onnx"))).toBe("ccccc");
  });

  it("UN LIEN N'EST PAS SUIVI : ce qu'il montre est ailleurs, et y reste", async () => {
    poser(dans("autre", "tresor.bin"), "tresor");
    poser(dans("d1", "oonx", "a.onnx"));
    symlinkSync(dans("autre"), dans("d1", "oonx", "lien"), "junction");
    lancer(dans("d1"));
    const s = lancer(dans("d2"));
    expect(s.ancien()?.nombre).toBe(1);
    await deplacer(s);
    expect(lire(dans("autre", "tresor.bin"))).toBe("tresor");
  });

  it("LE DOSSIER DU PROFIL, UNE FOIS VIDÉ, S'EFFACE ; un dossier choisi reste", async () => {
    poser(dans("profil", "ressources", "oonx", "a.onnx"));
    mkdirSync(dans("d2"));
    expect((await deplacer(lancer(dans("d2")))).ok).toBe(true);
    expect(existsSync(dans("profil", "ressources"))).toBe(false);
    await deplacer(lancer(dans("d3")));
    expect(existsSync(dans("d2"))).toBe(true);
  });
});

describe("« Déplacer », quand l'ancien sert encore, faute d'avoir pu être renommé", () => {
  const RELATIF = join("oonx", "a.onnx");

  it("COPIE TOUT, CHANGE DE DOSSIER, PUIS VIDE L'ANCIEN", async () => {
    poser(dans("profil", "ressources", RELATIF), "modele");
    const surChangement = vi.fn();
    const s = lancerAilleurs(dans("d2"), { surChangement });
    expect(s.dossier(), "avant, l'ancien sert").toBe(dans("profil", "ressources"));
    expect(s.ancien()).toMatchObject({ dossier: dans("profil", "ressources"), vers: dans("d2"), sert: true });
    expect(await deplacer(s)).toEqual({ ok: true, nombre: 1, octets: 6 });
    expect(s.dossier()).toBe(dans("d2"));
    expect(surChangement).toHaveBeenCalledWith(dans("d2"));
    expect(lire(dans("d2", RELATIF))).toBe("modele");
    expect(existsSync(dans("profil", "ressources"))).toBe(false);
    expect(s.ancien()).toBeNull();
    expect(lancerAilleurs(dans("d2")).ancien(), "et au lancement suivant").toBeNull();
  });

  it("INTERROMPU, RIEN N'A CHANGÉ, et la copie commencée s'efface", async () => {
    for (const n of ["a", "b"]) poser(dans("profil", "ressources", "oonx", `${n}.onnx`), "modele");
    const s = lancerAilleurs(dans("d2"));
    const arret = new AbortController();
    expect(await deplacer(s, () => arret.abort(), arret)).toEqual({ ok: false, annule: true });
    expect(s.dossier()).toBe(dans("profil", "ressources"));
    expect(lire(dans("profil", "ressources", "oonx", "b.onnx"))).toBe("modele");
    expect(existsSync(dans("d2"))).toBe(false);
    expect(existsSync(dans("d2.deplacement"))).toBe(false);
  });

  it("LA COPIE D'UNE SÉANCE MORTE S'EFFACE ET RECOMMENCE ; le dossier d'un autre est refusé, et reste", async () => {
    poser(dans("profil", "ressources", RELATIF), "modele");
    poser(dans("d2.deplacement", "oonx", "a.onnx"), "mod");
    const refus = await deplacer(lancerAilleurs(dans("d2")));
    expect(refus.ok, "rien ne dit que ce dossier est à nous").toBe(false);
    expect(lire(dans("d2.deplacement", RELATIF))).toBe("mod");
    writeFileSync(dans("profil", "dossier-des-modeles.json"), JSON.stringify({ attente: dans("d2.deplacement") }));
    expect((await deplacer(lancerAilleurs(dans("d2")))).ok).toBe(true);
    expect(lire(dans("d2", RELATIF))).toBe("modele");
    expect(existsSync(dans("d2.deplacement"))).toBe(false);
  });

  it("UN ANCIEN DOSSIER VIDE NE RETIENT RIEN : le nouveau sert tout de suite", () => {
    mkdirSync(dans("profil", "ressources"));
    const s = lancerAilleurs(dans("d2"));
    expect(s.dossier()).toBe(dans("d2"));
    expect(s.ancien()).toBeNull();
  });

  it("SANS LA PLACE, IL REFUSE AVANT D'ÉCRIRE, et dit ce qu'il faut et ce qu'il reste", async () => {
    poser(dans("profil", "ressources", RELATIF), "modele");
    const s = lancerAilleurs(dans("d2"));
    const libre = vi.spyOn(requerir("node:fs/promises") as typeof fsp, "statfs")
      .mockResolvedValue({ ...statfsSync(base), bavail: 5, bsize: 1 } as never);
    expect(await deplacer(s)).toMatchObject({ ok: false, place: { besoin: 6, libre: 5 } });
    expect(libre).toHaveBeenCalled();
    expect(existsSync(dans("d2.deplacement"))).toBe(false);
    expect(lire(dans("profil", "ressources", RELATIF))).toBe("modele");
  });
});

describe("le canal « modeles:deplacer »", () => {
  /** Les canaux des modèles, sur ce service, et ce que la page en reçoit. */
  function canaux(service: Service) {
    const table = new Map<string, (event: unknown) => unknown>();
    const annonces: { phase: string; deplacement?: object }[] = [];
    installerIpcModeles({
      ipcMain: { handle: (nom: string, f: (event: unknown) => unknown) => table.set(nom, f) },
      contexteRessources: () => ({ empaquete: true, racineRessources: dans("livrees"), dossierUtilisateur: service.dossier() }),
      dossierRessourcesUtilisateur: service.dossier, dossierDesModeles: () => service,
    });
    const page = { isDestroyed: () => false, send: (_canal: string, etat: { phase: string }) => { annonces.push(etat); } };
    return { appeler: async (nom: string) => await table.get(nom)!({ sender: page }) as Record<string, unknown>, annonces };
  }

  it("L'ÉTAT DIT L'ANCIEN DOSSIER, puis le nouveau seul ; l'avancement et la fin s'annoncent", async () => {
    poser(dans("profil", "ressources", "oonx", "a.onnx"), "modele");
    const { appeler, annonces } = canaux(lancerAilleurs(dans("d2")));
    expect(await appeler("modeles:etat")).toMatchObject({ dossier: dans("profil", "ressources"), ancien: { vers: dans("d2"), octets: 6 } });
    expect(await appeler("modeles:deplacer")).toEqual({ ok: true, nombre: 1, octets: 6 });
    expect(annonces.map((a) => a.phase)).toEqual(["deplacement", "fini"]);
    expect(await appeler("modeles:etat")).toMatchObject({ dossier: dans("d2"), ancien: null });
  });

  it("« INTERROMPRE » L'ARRÊTE, et rien d'autre n'écrit dans le dossier pendant qu'il tourne", async () => {
    for (const n of ["a", "b"]) poser(dans("profil", "ressources", "oonx", `${n}.onnx`), "modele");
    const { appeler, annonces } = canaux(lancerAilleurs(dans("d2")));
    const enCours = appeler("modeles:deplacer");
    const refuses = await Promise.all([appeler("modeles:telecharger"), appeler("modeles:deplacer"), appeler("modeles:annuler")]);
    expect(refuses.map((r) => r.ok)).toEqual([false, false, true]);
    expect(await enCours).toEqual({ ok: false, annule: true });
    expect(annonces.at(-1)).toEqual({ phase: "annule" });
    expect((await appeler("modeles:deplacer")).ok, "et il se relance").toBe(true);
  });

  it("UN ÉCHEC S'ANNONCE COMME CELUI D'UN DÉPLACEMENT, et non d'un téléchargement", async () => {
    poser(dans("profil", "ressources", "oonx", "a.onnx"), "modele");
    poser(dans("d2.deplacement", "a-un-autre.txt"));
    const { appeler, annonces } = canaux(lancerAilleurs(dans("d2")));
    expect((await appeler("modeles:deplacer")).ok).toBe(false);
    expect(annonces.at(-1)).toMatchObject({ phase: "erreur", deplacement: {} });
  });
});
