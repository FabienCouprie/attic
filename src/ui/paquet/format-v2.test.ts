// ui/paquet/format-v2.test.ts — Le format 2 du paquet `.attic` : le format 1 et les fichiers des outils.
//
// DÉCIDÉ PAR FABIEN LE 2026-12-13 (H5) : le paquet emporte aussi les fichiers des sous-nœuds d'un outil,
// selon les règles des nœuds du canevas (le PDF part, le modèle non, et l'écart le dit). Sa règle du
// 2026-11-16 en fait le format 2, avec son propre témoin ; et il a choisi qu'un paquet n'y passe QUE
// s'il emporte un tel fichier. Le témoin `temoin-format-v2.attic` a été écrit ce jour-là, et il tient
// les deux sens, comme celui du format 1 :
//
//   1. TOUTE VERSION D'ATTIC LE RELIT : chaque fichier d'outil avec son nom, son type et ses octets ;
//   2. L'ÉCRITURE LE REFAIT ENTRÉE POUR ENTRÉE.
//
// LE TÉMOIN NE SE RÉÉCRIT PAS : `ECRIRE_TEMOIN_PAQUET_V2=1` ne l'écrit que s'il est absent. Le cache n'y
// est pas : ses formes sont celles du format 1, que son témoin tient.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ecrirePaquet } from "./ecrire-paquet";
import { lirePaquet } from "./lire-paquet";
import { extraire, lireRepertoire } from "./zip";
import { sha256, VERSION_APPLICATION, VERSION_PAQUET } from "./format-paquet";

const TEMOIN = join("src", "ui", "paquet", "temoin-format-v2.attic");
const EMPREINTE_DU_TEMOIN = "8a93122d22db0114ed310d152ba6c17012e10c1b2968cb160f92b963d331f592";

const MODIFIE = 1_797_120_000_000;
const fichier = (octets: number[], nom: string, type: string) => new File([new Uint8Array(octets)], nom, { type, lastModified: MODIFIE });
const ir = () => fichier([82, 73, 70, 70, 1, 2, 3], "salle été.wav", "audio/wav");
const pdf = () => fichier([37, 80, 68, 70, 45], "partition.pdf", "application/pdf");
const modele = () => fichier([8, 1, 18, 0], "genre.onnx", "");
const voix = () => fichier([82, 73, 70, 70, 9], "voix.wav", "audio/wav");

const salle = () => ({
  id: "meta-salle", nom: "Salle",
  sousNoeuds: [
    { id: "rv", data: { ficheId: "reverbe-convolution", irNom: "salle été.wav", irChemin: "D:/ir/salle été.wav", irFichier: ir() } },
    { id: "doc", data: { ficheId: "entree-pdf", parametres: { Chemin: "D:/doc/partition.pdf" }, pdfNom: "partition.pdf", pdfFichier: pdf() } },
    { id: "mdl", data: { ficheId: "classificateur-genre", modeleNom: "genre.onnx", modeleChemin: "D:/m/genre.onnx", modeleFichier: modele() } },
    { id: "g", data: { ficheId: "gain", parametres: { Gain: 2 } } },
  ],
});

const PROJET = `${JSON.stringify({ formatVersion: 1, nodes: [
  { id: "ea", data: { ficheId: "entree-audio", parametres: { Chemin: "D:/s/voix.wav" }, audioNom: "voix.wav" } },
  { id: "noeud-1", data: { ficheId: "meta-salle", parametres: {} } },
], edges: [], metas: [{ id: "meta-salle", nom: "Salle", sousNoeuds: salle().sousNoeuds.map(({ id }) => ({ id })) }] }, null, 2)}\n`;

const ecrireLeTemoin = () => ecrirePaquet({
  projet: PROJET, application: "5.1.3", cache: new Map(),
  noeuds: [{ id: "ea", data: { ficheId: "entree-audio", audioFichier: voix() } }, { id: "noeud-1", data: { ficheId: "meta-salle" } }],
  outils: [salle()],
});

async function decompresse(octets: Uint8Array): Promise<[string, number[]][]> {
  const sortie: [string, number[]][] = [];
  for (const [nom, e] of lireRepertoire(octets)) sortie.push([nom, Array.from(await extraire(octets, e, 1e8))]);
  return sortie;
}
const texteDe = async (octets: Uint8Array, nom: string) =>
  new TextDecoder().decode(new Uint8Array((await decompresse(octets)).find(([n]) => n === nom)![1]));
const decrit = async (f: Blob | undefined) => f && [(f as File).name, f.type, (f as File).lastModified, Array.from(new Uint8Array(await f.arrayBuffer()))];

describe("le format 2 du paquet est figé", () => {
  if (process.env.ECRIRE_TEMOIN_PAQUET_V2 && !existsSync(TEMOIN)) {
    it("ÉCRIT LE TÉMOIN, UNE FOIS", async () => { writeFileSync(TEMOIN, (await ecrireLeTemoin()).octets); });
  }

  it("LE TÉMOIN EST CELUI DU 2026-12-13, et le format qu'il porte est le format 2", async () => {
    const temoin = new Uint8Array(readFileSync(TEMOIN));
    expect(await sha256(temoin), "le témoin a été réécrit : il ne se réécrit pas").toBe(EMPREINTE_DU_TEMOIN);
    const manifeste = JSON.parse(await texteDe(temoin, "paquet.json"));
    expect([manifeste.format, manifeste.version, manifeste.application]).toEqual(["attic-paquet", 2, "5.1.3"]);
    expect(Object.keys(JSON.parse(await texteDe(temoin, "donnees.json")))).toEqual(["cache", "medias", "outils", "partages"]);
  });

  it("TOUTE VERSION D'ATTIC LE RELIT : chaque fichier d'outil, avec son nom, son type et ses octets, et le modèle non", async () => {
    const lu = await lirePaquet(new Uint8Array(readFileSync(TEMOIN)), { application: VERSION_APPLICATION });
    expect(lu.projet).toBe(PROJET);
    expect([lu.application, lu.illisibles, lu.ignorees]).toEqual(["5.1.3", { cache: 0, medias: 0 }, []]);
    expect(await decrit(lu.medias.get("ea")?.audioFichier)).toEqual(await decrit(voix()));
    const sousNoeuds = lu.outils.get("meta-salle")!;
    expect([...lu.outils.keys(), ...sousNoeuds.keys()]).toEqual(["meta-salle", "rv", "doc"]);
    expect(await decrit(sousNoeuds.get("rv")!.irFichier)).toEqual(await decrit(ir()));
    expect(await decrit(sousNoeuds.get("doc")!.pdfFichier)).toEqual(await decrit(pdf()));
  });

  it("L'ÉCRITURE LE REFAIT ENTRÉE POUR ENTRÉE, tant que le format est le 2", async () => {
    expect(VERSION_PAQUET, "le format a changé de version : garder la relecture du témoin, et écrire celui du suivant").toBe(2);
    const refait = await decompresse((await ecrireLeTemoin()).octets);
    const temoin = await decompresse(new Uint8Array(readFileSync(TEMOIN)));
    expect(refait.map(([n]) => n)).toEqual(temoin.map(([n]) => n));
    for (let i = 0; i < temoin.length; i++) expect(refait[i][1], temoin[i][0]).toEqual(temoin[i][1]);
  });
});

describe("ce qu'un paquet emporte d'un outil", () => {
  it("LE MODÈLE D'UN SOUS-NŒUD NE PART PAS, ET L'ÉCART LE DIT, nommé par l'outil puis le sous-nœud", async () => {
    const ecrit = await ecrireLeTemoin();
    expect(ecrit.ecartes).toEqual([{ id: "Salle › mdl", champ: "modeleFichier", code: "horsPaquet", detail: "genre.onnx" }]);
    expect(ecrit.medias, "le son du canevas, l'IR et le PDF de l'outil").toBe(3);
  });

  it("SANS FICHIER D'OUTIL, LE PAQUET RESTE AU FORMAT 1, au caractère près", async () => {
    const sans = await ecrirePaquet({
      projet: PROJET, application: "5.1.3", cache: new Map(),
      noeuds: [{ id: "ea", data: { ficheId: "entree-audio", audioFichier: voix() } }],
      outils: [{ id: "meta-gain", nom: "Gain", sousNoeuds: [{ id: "g", data: { ficheId: "gain", parametres: { Gain: 2 } } }] }],
    });
    const sansOutil = await ecrirePaquet({
      projet: PROJET, application: "5.1.3", cache: new Map(), noeuds: [{ id: "ea", data: { ficheId: "entree-audio", audioFichier: voix() } }],
    });
    expect(JSON.parse(await texteDe(sans.octets, "paquet.json")).version).toBe(1);
    expect(await decompresse(sans.octets)).toEqual(await decompresse(sansOutil.octets));
  });
});
