// audio/onnx-morceaux.test.ts — Un modèle coupé en morceaux fait le calcul du modèle entier.
//
// LE MODÈLE D'ESSAI EST ÉCRIT ICI, octet par octet, et calculé par onnxruntime-node : `y = (x + a) × b`,
// `z = y + x`. Le modèle de la voix, 92 Mo, n'est pas dans le dépôt ; sa coupe y a été comparée à la main.
import { describe, expect, it } from "vitest";
import * as ort from "onnxruntime-node";
import { couperOnnx, type EntreeDeMorceau } from "./onnx-morceaux";

type Octets = number[];
const utf8 = (s: string): Octets => [...new TextEncoder().encode(s)];
const entier = (v: number): Octets => (v < 128 ? [v] : [(v % 128) + 128, ...entier(Math.floor(v / 128))]);
const champ = (n: number, contenu: Octets): Octets => [...entier(n * 8 + 2), ...entier(contenu.length), ...contenu];
const nombre = (n: number, v: number): Octets => [...entier(n * 8), ...entier(v)];

const noeud = (op: string, entrees: string[], sortie: string, plus: Octets = []): Octets => champ(1, [
  ...entrees.flatMap((e) => champ(1, utf8(e))), ...champ(2, utf8(sortie)), ...champ(3, utf8(`n-${sortie}`)), ...champ(4, utf8(op)), ...plus,
]);
const poids = (nom: string, v: number): Octets => champ(5, [
  ...nombre(1, 1), ...nombre(2, 1), ...champ(8, utf8(nom)), ...champ(9, [...new Uint8Array(Float32Array.of(v).buffer)]),
]);
const port = (n: number, nom: string): Octets => champ(n, [
  ...champ(1, utf8(nom)), ...champ(2, champ(1, [...nombre(1, 1), ...champ(2, champ(1, nombre(1, 1)))])),
]);
const modele = (...graphe: Octets[]): Uint8Array => Uint8Array.from([
  ...nombre(1, 8), ...champ(7, graphe.flat()), ...champ(8, nombre(2, 17)),
]);
const ENTIER = modele(
  noeud("Add", ["x", "a"], "s"), noeud("Mul", ["s", "b"], "y"), noeud("Add", ["y", "x"], "z"),
  champ(2, utf8("essai")), poids("a", 3), poids("b", 5), port(11, "x"), port(12, "z"),
);

const reel = (nom: string): EntreeDeMorceau => ({ nom, type: 1 });
const calculer = async (m: Uint8Array, entrees: Record<string, number>) => {
  const s = await ort.InferenceSession.create(m);
  const r = await s.run(Object.fromEntries(Object.entries(entrees).map(([k, v]) => [k, new ort.Tensor("float32", Float32Array.of(v), [1])])));
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v.data as Float32Array)[0]]));
};
const contient = (m: Uint8Array, nom: string) => new TextDecoder("latin1").decode(m).includes(nom);

describe("couper un modèle", () => {
  it("LES MORCEAUX ENCHAÎNÉS RENDENT CE QUE REND LE MODÈLE ENTIER", async () => {
    const [un, deux] = couperOnnx(ENTIER, [
      { entrees: [reel("x")], sorties: ["y"] }, { entrees: [reel("x"), reel("y")], sorties: ["z"] },
    ]);
    const { z } = await calculer(ENTIER, { x: 2 });
    const { y } = await calculer(un, { x: 2 });
    expect([z, y]).toEqual([27, 25]);
    expect(await calculer(deux, { x: 2, y })).toEqual({ z });
    // Et ce qui passe de l'un à l'autre se change, ce qui est toute la raison de couper.
    expect(await calculer(deux, { x: 2, y: 100 })).toEqual({ z: 102 });
  });

  it("chaque morceau n'emporte que ses nœuds et ses poids", () => {
    const [un, deux] = couperOnnx(ENTIER, [
      { entrees: [reel("x")], sorties: ["s"] }, { entrees: [reel("s")], sorties: ["y"] },
    ]);
    expect([contient(un, "n-s"), contient(un, "n-y"), contient(un, "n-z")]).toEqual([true, false, false]);
    expect([contient(deux, "n-s"), contient(deux, "n-y"), contient(deux, "n-z")]).toEqual([false, true, false]);
    expect(un.length + deux.length).toBeLessThan(2 * ENTIER.length);
  });

  it("UN TENSEUR ABSENT SE DIT, au lieu d'un son faux avec une autre version du modèle", () => {
    expect(() => couperOnnx(ENTIER, [{ entrees: [reel("x")], sorties: ["inconnu"] }])).toThrow(/« inconnu » manque/);
    expect(() => couperOnnx(ENTIER, [{ entrees: [], sorties: ["y"] }])).toThrow(/« x » manque/);
  });

  it("refuse un sous-graphe, dont les lectures ne sont pas déclarées", () => {
    const attribut = champ(5, [...champ(1, utf8("body")), ...champ(6, champ(2, utf8("corps")))]);
    const boucle = modele(noeud("Loop", ["x"], "y", attribut), port(11, "x"), port(12, "y"));
    expect(() => couperOnnx(boucle, [{ entrees: [reel("x")], sorties: ["y"] }])).toThrow(/sous-graphe/);
  });

  it("refuse un fichier qui n'est pas un modèle", () => {
    expect(() => couperOnnx(new TextEncoder().encode("<!doctype html><html></html>"), [])).toThrow(/ONNX/);
    expect(() => couperOnnx(ENTIER.slice(0, ENTIER.length - 20), [])).toThrow(/ONNX/);
  });
});
