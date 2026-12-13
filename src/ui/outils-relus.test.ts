// ui/outils-relus.test.ts — Les fichiers des sous-nœuds d'un outil reviennent à l'ouverture et à la reprise.
//
// CE QUE CES CAS GARDENT, décidé par Fabien le 2026-12-13 (H4-A). Mesuré dans l'application : une entrée
// audio et une réverbération groupées en outil échouaient après une reprise sur « Branche sans résultat :
// entree-audio », et une réverbération groupée rendait une IR générée de 2,4 s au lieu de la sienne. La
// définition ne gardait aucun chemin, et rien ne relisait ses sous-nœuds. Le premier cas fait le trajet
// réel : la définition passe par `serialiserMeta` et JSON, comme dans le stockage et le fichier de projet,
// puis l'ouverture la relit. Sur l'ancien code, l'IR n'y revient pas.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { configurerRegistreMeta, supprimerMeta, tousLesMetas, trouverMeta, enregistrerMeta, type MetaComposant } from "../core";
import { serialiserMeta } from "./metasLocaux";
import { fichiersIntrouvables } from "./fichiers-relus";
import { relireLesOutils } from "./outils-relus";

const octets = (texte: string) => new TextEncoder().encode(texte);
const DISQUE: Record<string, { nom: string; donnees: Uint8Array }> = {
  "D:/s/voix.wav": { nom: "voix.wav", donnees: octets("RIFF voix") },
  "D:/ir/salle.wav": { nom: "salle.wav", donnees: octets("RIFF salle") },
};

let inscriptions: string[];
let adresses: number;
const createObjectURL = URL.createObjectURL;

configurerRegistreMeta({ enregistrer: (d: { id: string }) => { inscriptions.push(d.id); return { inscrite: true }; }, desenregistrer: () => {} } as never);

beforeEach(() => {
  for (const m of tousLesMetas()) supprimerMeta(m.id);
  inscriptions = [];
  adresses = 0;
  URL.createObjectURL = (() => `blob:essai/${++adresses}`) as typeof URL.createObjectURL;
  const lire = async (chemin: string) => DISQUE[chemin] ?? null;
  (globalThis as any).window = { api: { lireFichierAudio: vi.fn(lire), lireBinaire: vi.fn(lire) } };
});

afterEach(() => {
  URL.createObjectURL = createObjectURL;
  delete (globalThis as any).window;
});

const outil = (id: string, sousNoeuds: MetaComposant["sousNoeuds"]): MetaComposant => ({
  id, nom: id, entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds, sousAretes: [],
});

/** Inscrit l'outil tel que le stockage et le fichier de projet le rendent : par `serialiserMeta`, puis JSON. */
const commeRelu = (m: MetaComposant) => enregistrerMeta(JSON.parse(JSON.stringify(serialiserMeta(m))));

const salle = () => outil("meta-salle", [
  { id: "ea", data: { ficheId: "entree-audio", parametres: { Chemin: "D:/s/voix.wav" }, audioNom: "voix.wav", audioFichier: new File([], "voix.wav") } },
  { id: "rv", data: { ficheId: "reverbe-convolution", parametres: {}, irNom: "salle.wav", irChemin: "D:/ir/salle.wav", irFichier: new File([], "salle.wav") } },
]);

describe("les fichiers des sous-nœuds d'un outil", () => {
  it("REVIENNENT DANS SA DÉFINITION après le stockage, l'IR comprise, et sans adresse d'objet", async () => {
    commeRelu(salle());
    expect(trouverMeta("meta-salle")!.sousNoeuds[1].data.irFichier, "le stockage ne garde pas le fichier").toBeUndefined();
    expect(await relireLesOutils([{ data: { ficheId: "meta-salle" } }])).toEqual(["meta-salle"]);
    const [ea, rv] = trouverMeta("meta-salle")!.sousNoeuds;
    expect([(ea.data.audioFichier as File).name, new TextDecoder().decode(await (ea.data.audioFichier as File).arrayBuffer())]).toEqual(["voix.wav", "RIFF voix"]);
    expect([(rv.data.irFichier as File).name, new TextDecoder().decode(await (rv.data.irFichier as File).arrayBuffer())]).toEqual(["salle.wav", "RIFF salle"]);
    expect([ea.data.audioUrl, adresses], "la définition d'un outil ne porte aucune adresse blob:").toEqual([undefined, 0]);
    expect(fichiersIntrouvables([{ id: "noeud-1", data: { ficheId: "meta-salle" } }])).toEqual({ medias: [], nomsSeuls: [] });
  });

  it("UN FICHIER QUE LE DISQUE NE REND PAS LAISSE SON NOM ET SON CHEMIN, et le rapport le nomme", async () => {
    commeRelu(outil("meta-cave", [
      { id: "rv", data: { ficheId: "reverbe-convolution", parametres: {}, irNom: "cave.wav", irChemin: "D:/ir/cave.wav" } },
    ]));
    await relireLesOutils([{ data: { ficheId: "meta-cave" } }]);
    expect(trouverMeta("meta-cave")!.sousNoeuds[0].data).toMatchObject({ irNom: "cave.wav", irChemin: "D:/ir/cave.wav" });
    expect(fichiersIntrouvables([{ id: "noeud-1", data: { ficheId: "meta-cave" } }]).medias).toEqual(["noeud-1 › rv (reverbe-convolution) · D:/ir/cave.wav"]);
  });

  it("SEULS LES OUTILS EMPLOYÉS SONT RELUS, imbriqués compris, et un outil sans rien à relire n'est pas réinscrit", async () => {
    commeRelu(salle());
    commeRelu(outil("meta-englobant", [{ id: "dedans", data: { ficheId: "meta-salle", parametres: {} } }]));
    commeRelu(outil("meta-ailleurs", [
      { id: "rv", data: { ficheId: "reverbe-convolution", parametres: {}, irChemin: "D:/ir/salle.wav" } },
    ]));
    commeRelu(outil("meta-sans-fichier", [{ id: "g", data: { ficheId: "gain", parametres: { Gain: 2 } } }]));
    inscriptions = [];
    const relus = await relireLesOutils([{ data: { ficheId: "meta-englobant" } }, { data: { ficheId: "meta-sans-fichier" } }]);
    expect(relus).toEqual(["meta-salle"]);
    expect(inscriptions).toEqual(["meta-salle"]);
    expect(trouverMeta("meta-ailleurs")!.sousNoeuds[0].data.irFichier).toBeUndefined();
  });

  it("CE QU'UN PAQUET PORTE PASSE AVANT LE DISQUE, sous-nœud par sous-nœud", async () => {
    commeRelu(salle());
    const duPaquet = new File([octets("RIFF du paquet")], "salle.wav");
    await relireLesOutils([{ data: { ficheId: "meta-salle" } }], new Map([["meta-salle", new Map([["rv", { irFichier: duPaquet }]])]]));
    const [ea, rv] = trouverMeta("meta-salle")!.sousNoeuds;
    expect(rv.data.irFichier).toBe(duPaquet);
    expect((ea.data.audioFichier as File).name, "le reste se relit du disque").toBe("voix.wav");
    expect((globalThis as any).window.api.lireBinaire).not.toHaveBeenCalledWith("D:/ir/salle.wav");
  });
});
