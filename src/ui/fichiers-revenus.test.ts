// ui/fichiers-revenus.test.ts — Un fichier introuvable à l'ouverture est relu avant la passe, dès que son chemin le rend (D52-A).
//
// MESURÉ LE 2026-12-14 DANS ELECTRON : un projet relancé clé USB débranchée, puis la clé rebranchée ;
// l'exécution disait encore le son introuvable, alors qu'il était à son chemin. Ces cas tiennent ce que
// la relecture d'avant la passe pose, où, et ce qu'elle ne relit jamais : ce que le secours a sauté.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noterLesSautes, oublierLesSautes, poserLesFichiersRevenus } from "./fichiers-revenus";

type Reponse = { nom: string; donnees: Uint8Array };

let disque: Record<string, Reponse>;
let api: { lireFichierAudio: ReturnType<typeof vi.fn>; lireBinaire: ReturnType<typeof vi.fn> };
const createObjectURL = URL.createObjectURL;

beforeEach(() => {
  disque = {};
  let n = 0;
  URL.createObjectURL = (() => `blob:essai/${++n}`) as typeof URL.createObjectURL;
  api = {
    lireFichierAudio: vi.fn(async (chemin: string) => disque[chemin] ?? null),
    lireBinaire: vi.fn(async (chemin: string) => disque[chemin] ?? null),
  };
  (globalThis as any).window = { api };
  oublierLesSautes();
});

afterEach(() => {
  URL.createObjectURL = createObjectURL;
  delete (globalThis as any).window;
  vi.restoreAllMocks();
});

const entree = (id: string, chemin: string, data: Record<string, unknown> = {}): any =>
  ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "entree-audio", parametres: { Chemin: chemin }, audioNom: "son.wav", ...data } });

/** La référence que le moteur lit, et un `setNodes` qui applique ses mises à jour à un état à part. */
function atelier(noeuds: any[]) {
  const ref = { current: noeuds };
  let etat = noeuds;
  const setNodes = vi.fn((f: (nds: any[]) => any[]) => { etat = f(etat); });
  return { ref, setNodes, etat: () => etat, poserEtat: (e: any[]) => { etat = e; } };
}

describe("poserLesFichiersRevenus : le fichier revenu à son chemin", () => {
  it("LE CHEMIN REND DE NOUVEAU LE FICHIER : il est posé sur la référence que la passe lit, puis par setNodes", async () => {
    const a = atelier([entree("a", "Q:/projet/son.wav"), { id: "n", data: { ficheId: "comment" } }]);
    disque["Q:/projet/son.wav"] = { nom: "son.wav", donnees: new Uint8Array([1, 2, 3]) };
    expect(await poserLesFichiersRevenus(a.ref, a.setNodes)).toBe(1);
    expect(api.lireFichierAudio).toHaveBeenCalledWith("Q:/projet/son.wav");
    expect(a.ref.current[0].data.audioFichier).toBeInstanceOf(File);
    expect(a.ref.current[0].data.audioUrl).toBe("blob:essai/1");
    expect(a.ref.current[0].data.parametres.Chemin).toBe("Q:/projet/son.wav");
    expect(a.setNodes).toHaveBeenCalledTimes(1);
    expect(a.etat()[0].data.audioFichier).toBe(a.ref.current[0].data.audioFichier);
    expect(a.ref.current[1]).toBe(a.etat()[1]);
  });

  it("LE CHEMIN NE REND TOUJOURS RIEN : rien n'est posé, le nœud dira son fichier manquant", async () => {
    const noeuds = [entree("a", "Q:/projet/son.wav")];
    const a = atelier(noeuds);
    expect(await poserLesFichiersRevenus(a.ref, a.setNodes)).toBe(0);
    expect(api.lireFichierAudio).toHaveBeenCalledTimes(1);
    expect(a.ref.current).toBe(noeuds);
    expect(a.setNodes).not.toHaveBeenCalled();
  });

  it("UN NŒUD QUI TIENT SON FICHIER N'EST PAS RELU : la passe ne touche pas au disque", async () => {
    const a = atelier([entree("a", "Q:/projet/son.wav", { audioFichier: new File([new Uint8Array([9])], "son.wav") })]);
    expect(await poserLesFichiersRevenus(a.ref, a.setNodes)).toBe(0);
    expect(api.lireFichierAudio).not.toHaveBeenCalled();
    expect(api.lireBinaire).not.toHaveBeenCalled();
  });

  it("CE QUE LE SECOURS A SAUTÉ N'EST JAMAIS RELU, même quand le chemin le rend : sa lecture a tué la page", async () => {
    const noeuds = [entree("a", "E:/gros.wav"), entree("b", "Q:/projet/son.wav")];
    noterLesSautes([noeuds[0]]);
    disque["E:/gros.wav"] = { nom: "gros.wav", donnees: new Uint8Array([1]) };
    disque["Q:/projet/son.wav"] = { nom: "son.wav", donnees: new Uint8Array([2]) };
    const a = atelier(noeuds);
    expect(await poserLesFichiersRevenus(a.ref, a.setNodes)).toBe(1);
    expect(api.lireFichierAudio.mock.calls).toEqual([["Q:/projet/son.wav"]]);
    expect(a.ref.current[0].data).not.toHaveProperty("audioFichier");
    expect(a.ref.current[1].data.audioFichier).toBeInstanceOf(File);
  });

  it("SEUL LE SECOURS SAUTÉ EMPÊCHE LA RELECTURE : sans rien à relire, aucun appel", async () => {
    const noeuds = [entree("a", "E:/gros.wav")];
    noterLesSautes(noeuds);
    const a = atelier(noeuds);
    expect(await poserLesFichiersRevenus(a.ref, a.setNodes)).toBe(0);
    expect(api.lireFichierAudio).not.toHaveBeenCalled();
  });

  it("L'ÉTAT DE REACT A BOUGÉ ENTRE-TEMPS : seuls les champs du fichier s'y posent, par l'identifiant", async () => {
    const a = atelier([entree("a", "Q:/projet/son.wav")]);
    a.poserEtat([{ ...entree("a", "Q:/projet/son.wav"), position: { x: 40, y: 40 }, data: { ...entree("a", "Q:/projet/son.wav").data, nom: "Voix" } }]);
    disque["Q:/projet/son.wav"] = { nom: "son.wav", donnees: new Uint8Array([1]) };
    await poserLesFichiersRevenus(a.ref, a.setNodes);
    expect(a.etat()[0].position).toEqual({ x: 40, y: 40 });
    expect(a.etat()[0].data.nom).toBe("Voix");
    expect(a.etat()[0].data.audioFichier).toBeInstanceOf(File);
  });
});
