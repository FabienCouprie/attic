// electron/moteur-sans-sa-page.test.ts — Un moteur externe ne survit pas à la page qui l'a lancé.
//
// LE DÉFAUT, trouvé le 2026-12-19 sur une question de Fabien. Deux fenêtres ouvertes, celle qui calcule se
// ferme : le moteur allait au bout pour personne, 65 s pour OpenUtau, 174 s pour FLUX.2 [klein], 280 s pour
// MOSS-Image, la carte graphique prise.
//
// LES PROCESSUS SONT VRAIS, comme dans `travaux.test.ts`. Seules les pages sont fausses : elles disent leur
// fermeture, leur rechargement et leur chute par les événements d'Electron.
import { afterEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";

const {
  lancerTravail, inscrireTravail, travauxEnCours, avecProprietaire, arreterAvecLaPage, arreterTousLesTravaux,
} = createRequire(import.meta.url)("./travaux.cjs") as {
  lancerTravail: (binaire: string, args: string[], surLigne?: (l: string) => void) => Promise<{ code: number | null; journal: string }>;
  inscrireTravail: (enfant: { pid?: number; kill: () => unknown }) => () => void;
  travauxEnCours: (proprietaire?: number) => number;
  avecProprietaire: <T>(proprietaire: number, fn: () => T) => T;
  arreterAvecLaPage: (app: EventEmitter) => void;
  arreterTousLesTravaux: () => Promise<number>;
};

const DORT = ["-e", "setTimeout(() => process.exit(0), 60000)"];
const app = new EventEmitter();
arreterAvecLaPage(app);

/** Une page neuve. Son numéro ne sert qu'une fois, comme dans Electron. */
let dernier = 100;
function page() {
  const contenu = Object.assign(new EventEmitter(), { id: ++dernier });
  app.emit("web-contents-created", {}, contenu);
  return contenu;
}
const calculer = (id: number) => avecProprietaire(id, () => lancerTravail(process.execPath, DORT));

afterEach(async () => { await arreterTousLesTravaux(); });

describe("la page qui a lancé un moteur n'est plus là", () => {
  it.each(["destroyed", "render-process-gone", "did-navigate"])("%s : son moteur meurt, celui de l'autre page continue", async (evenement) => {
    const [une, autre] = [page(), page()];
    const calcul = calculer(une.id);
    void calculer(autre.id);
    expect(travauxEnCours(une.id)).toBe(1);
    une.emit(evenement);
    expect((await calcul).code, "le moteur est allé au bout de son sommeil").not.toBe(0);
    expect(travauxEnCours(une.id), "un mort reste au registre").toBe(0);
    // UN SECOND ARRÊT ENTIER AVANT DE CONCLURE : tué en même temps que le premier, le moteur de l'autre page
    // pourrait n'être pas encore mort à l'instant où l'on regarde.
    const temoin = page();
    const second = calculer(temoin.id);
    temoin.emit("destroyed");
    await second;
    expect(travauxEnCours(autre.id), "le moteur de l'autre page est mort avec").toBe(1);
  });

  it("une page rechargée peut relancer un moteur", async () => {
    const une = page();
    une.emit("did-navigate");
    void calculer(une.id);
    expect(travauxEnCours(une.id)).toBe(1);
  });

  it("rien ne part au nom d'une page fermée : son modèle vient de finir de descendre, ou un premier exécutable est mort", async () => {
    const une = page();
    une.emit("destroyed");
    const r = await calculer(une.id);
    expect(r.code).toBe(-1);
    expect(r.journal).toContain("fermee");
    expect(travauxEnCours(une.id)).toBe(0);
  });

  // LA PAGE RECHARGÉE GARDE SON NUMÉRO : lui seul ne dit pas que celle qui a demandé n'est plus là. Mesuré le
  // 2026-12-20 dans Electron : rechargée pendant que klein prenait ses modèles, son moteur partait ensuite, et
  // le nœud relancé en faisait tourner un second.
  it.each(["render-process-gone", "did-navigate"])("%s pendant que le modèle descend : le moteur ne part pas, et la page d'après en lance un", async (evenement) => {
    const une = page();
    let pris = () => {};
    const demande = avecProprietaire(une.id, async () => {
      await new Promise<void>((r) => { pris = r; });
      return lancerTravail(process.execPath, DORT);
    });
    une.emit(evenement);
    pris();
    expect(await Promise.race([demande, new Promise((r) => setTimeout(() => r("calcule pour personne"), 500))]))
      .toMatchObject({ code: -1, journal: expect.stringContaining("rechargee") });
    expect(travauxEnCours(une.id)).toBe(0);
    void calculer(une.id);
    expect(travauxEnCours(une.id)).toBe(1);
  });

  it("le départ d'une autre page ne retient pas le moteur", async () => {
    const [une, autre] = [page(), page()];
    let pris = () => {};
    void avecProprietaire(une.id, async () => {
      await new Promise<void>((r) => { pris = r; });
      return lancerTravail(process.execPath, DORT);
    });
    autre.emit("did-navigate");
    autre.emit("destroyed");
    pris();
    await new Promise((r) => setTimeout(r, 0));
    expect(travauxEnCours(une.id)).toBe(1);
  });

  it("le script de l'utilisateur et le modèle qu'un moteur prend vont au bout", async () => {
    const une = page();
    let coupe = 0;
    const script: ChildProcess = spawn(process.execPath, DORT, { windowsHide: true });
    avecProprietaire(une.id, () => {
      const retirer = inscrireTravail(script);
      script.on("close", retirer);
      return inscrireTravail({ kill: () => { coupe += 1; } });
    });
    const moteur = calculer(une.id);
    une.emit("destroyed");
    // LA MORT DU MOTEUR EST LE TÉMOIN : l'arrêt est bien passé sur cette page, et n'a pris que lui.
    await moteur;
    expect(script.exitCode, "le script de l'utilisateur est mort").toBeNull();
    expect(script.signalCode).toBeNull();
    expect(coupe, "le téléchargement est coupé").toBe(0);
    expect(travauxEnCours(une.id)).toBe(2);
  });
});
