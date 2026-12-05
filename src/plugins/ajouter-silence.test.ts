// plugins/ajouter-silence.test.ts — « Ajouter silence » se règle en millisecondes, et un graphe
// enregistré en secondes ajoute toujours le même silence.
//
// ═══ CE QUE LE PASSAGE AUX MILLISECONDES POUVAIT CASSER ═══
//
// Les deux réglages s'appelaient « Avant » et « Après » et se comptaient en secondes, au pas de 0,1.
// Ils sont devenus « Silence avant » et « Silence après », en millisecondes, au pas de 1, sur la même
// étendue de 0 à 240 s. Un projet n'enregistre que le nombre : un graphe écrit avant porte
// « Avant: 1 », et c'est le chargement qui le fait arriver en « Silence avant: 1000 » (`facteurHerite`
// de la fiche, `ui/pertes-chargement.ts`).
//
// UN CAS À UNE SECONDE NE PROUVE PAS LA CONVERSION À LUI SEUL : le défaut neuf vaut aussi mille
// millisecondes, et une conversion manquée retomberait sur lui en rendant le même son. Les cas
// lisent donc la valeur traduite elle-même, et en éprouvent une qui n'est pas le défaut.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";

import { toutesLesFiches } from "./catalogue-pret";
import { registre } from "../audio/adaptateur";
import "../composition";
import { ctxDEssai } from "../core/contexte-essai";
import { noeudsRelus } from "../ui/en-cours-a-relire";
import { traduireNomsHerites } from "../ui/pertes-chargement";
import { configurerRegistreUI, type RegistreUI } from "../ui/registre-actif";

type Param = { nom: string; plage?: [number, number]; pas?: number; defaut: unknown; unite?: string;
  nomsHerites?: string[]; facteurHerite?: number };
type Rendu = { valeurs: unknown[]; message?: string };
const fiche = () => toutesLesFiches.find((f) => f.id === "ajouter-silence") as unknown as {
  parametres: Param[]; executer: (ctx: unknown) => Promise<Rendu>;
};

/** Une piste de `longueur` échantillons à 0,5 sur deux canaux, pour voir où elle est posée. */
function piste(longueur: number, sampleRate: number): AudioBuffer {
  const b = new AudioBuffer({ length: longueur, numberOfChannels: 2, sampleRate });
  for (let c = 0; c < 2; c++) b.getChannelData(c).fill(0.5);
  return b;
}

async function rendre(entree: AudioBuffer, reglages: Record<string, unknown>): Promise<{ sortie: AudioBuffer; message: string }> {
  const r = await fiche().executer(ctxDEssai([entree], reglages as Record<string, number>));
  return { sortie: r.valeurs[0] as AudioBuffer, message: String(r.message ?? "") };
}

/** Où commence et finit la piste dans la sortie, et combien d'échantillons non nuls hors d'elle. */
function placement(sortie: AudioBuffer): { premier: number; dernier: number; horsPiste: number } {
  const d = sortie.getChannelData(1);
  const premier = d.findIndex((v) => v !== 0);
  const dernier = d.findLastIndex((v) => v !== 0);
  let horsPiste = 0;
  for (let i = 0; i < d.length; i++) if ((i < premier || i > dernier) && d[i] !== 0) horsPiste += 1;
  return { premier, dernier, horsPiste };
}

describe("« Ajouter silence » se règle en millisecondes", () => {
  it("ses deux réglages vont de 0 à 240 000 ms au pas de 1, et valent 1000 ms par défaut", () => {
    expect(fiche().parametres.map(({ nom, plage, pas, defaut, unite }) => ({ nom, plage, pas, defaut, unite }))).toEqual([
      { nom: "Silence avant", plage: [0, 240000], pas: 1, defaut: 1000, unite: "ms" },
      { nom: "Silence après", plage: [0, 240000], pas: 1, defaut: 1000, unite: "ms" },
    ]);
  });

  for (const sampleRate of [44100, 48000]) {
    it(`1500 ms ajoutent exactement 1,5 s × ${sampleRate} échantillons de chaque côté`, async () => {
      const attendu = 1.5 * sampleRate;
      const { sortie, message } = await rendre(piste(1000, sampleRate), { "Silence avant": 1500, "Silence après": 1500 });
      expect(sortie.length).toBe(1000 + 2 * attendu);
      expect(sortie.sampleRate).toBe(sampleRate);
      expect(sortie.numberOfChannels).toBe(2);
      expect(placement(sortie)).toEqual({ premier: attendu, dernier: attendu + 999, horsPiste: 0 });
      expect(message).toContain("1500 ms");
    });
  }

  it("chaque côté se règle seul : 1500 ms avant et 0 après", async () => {
    const { sortie } = await rendre(piste(1000, 44100), { "Silence avant": 1500, "Silence après": 0 });
    expect(sortie.length).toBe(1000 + 66150);
    expect(placement(sortie)).toEqual({ premier: 66150, dernier: 66150 + 999, horsPiste: 0 });
  });

  it("une milliseconde vaut 44,1 échantillons, arrondis au plus proche", async () => {
    const { sortie } = await rendre(piste(10, 44100), { "Silence avant": 1, "Silence après": 3 });
    expect(sortie.length).toBe(10 + 44 + 132);
  });

  it("les deux à 0 rendent la piste telle quelle, et le disent", async () => {
    const entree = piste(1000, 44100);
    const { sortie, message } = await rendre(entree, { "Silence avant": 0, "Silence après": 0 });
    expect(sortie).toBe(entree);
    expect(message).not.toContain("ms");
  });
});

describe("un graphe enregistré en secondes ajoute toujours le même silence", () => {
  const ancien = (parametres: Record<string, unknown>) => [{ id: "s", position: { x: 0, y: 0 },
    data: { ficheId: "ajouter-silence", parametres } }];

  it("le réglage déclare son ancien nom et son facteur", () => {
    expect(fiche().parametres.map(({ nom, nomsHerites, facteurHerite }) => ({ nom, nomsHerites, facteurHerite }))).toEqual([
      { nom: "Silence avant", nomsHerites: ["Avant"], facteurHerite: 1000 },
      { nom: "Silence après", nomsHerites: ["Après"], facteurHerite: 1000 },
    ]);
  });

  it("« Avant: 1 » et « Après: 1 », rouverts d'une séance, ajoutent une seconde de chaque côté", async () => {
    configurerRegistreUI(registre as unknown as RegistreUI);
    const [relu] = noeudsRelus(ancien({ "Avant": 1, "Après": 1 }));
    expect(relu.data.parametres, "la valeur arrive convertie, et non par le défaut").toEqual({ "Silence avant": 1000, "Silence après": 1000 });
    const { sortie } = await rendre(piste(1000, 44100), relu.data.parametres);
    expect(sortie.length).toBe(1000 + 2 * 44100);
    expect(placement(sortie).premier).toBe(44100);
  });

  it("et par l'import d'un fichier, une valeur qui n'est pas le défaut : 2,5 s avant, 0,2 s après", async () => {
    const noeuds = ancien({ "Avant": 2.5, "Après": 0.2 }).map((n) => ({ ...n, data: { ...n.data, parametres: { ...n.data.parametres } } }));
    expect(traduireNomsHerites(noeuds, (id) => toutesLesFiches.find((f) => f.id === id) as never)).toBe(2);
    expect(noeuds[0].data.parametres).toEqual({ "Silence avant": 2500, "Silence après": 200 });
    const { sortie } = await rendre(piste(1000, 44100), noeuds[0].data.parametres);
    // Ce que rendait l'ancien exécuteur, `Math.round(secondes × sr)` de chaque côté.
    expect(sortie.length).toBe(1000 + Math.round(2.5 * 44100) + Math.round(0.2 * 44100));
    expect(placement(sortie).premier).toBe(110250);
  });
});
