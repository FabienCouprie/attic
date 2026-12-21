// audio/apercu-de-sorties.test.ts — L'aperçu des sorties d'un même calcul dit-il vrai ?
//
// CE QUI DOIT ÊTRE TENU, dans l'ordre où l'aperçu pourrait mentir :
//   - L'ÉCHELLE EST COMMUNE : un résidu à −50 dB ne paraît pas plein, une piste faible mais réelle se
//     voit encore, et deux sorties se comparent par leur hauteur ;
//   - une sortie que le calcul ne remplit pas (`null`) ne se confond pas avec une sortie muette ;
//   - une pointe d'un seul échantillon, sur un seul canal, ne se perd pas dans une colonne ;
//   - un calcul long rend la main, sans quoi la fenêtre se fige.
import { describe, expect, it } from "vitest";

import { Respiration } from "../core/respirer";
import { apercusDeSorties, COLONNES_APERCU, hauteurDApercu } from "./apercu-de-sorties";

/** Un son minimal, sans passer par le Web Audio : seules les données comptent ici. */
const son = (...canaux: Float32Array[]) => ({
  length: canaux[0].length, numberOfChannels: canaux.length, getChannelData: (c: number) => canaux[c],
});
/** Une sinusoïde de cette crête, dont chaque colonne d'aperçu tient plusieurs périodes. */
const sinus = (crete: number, n = COLONNES_APERCU * 200) =>
  Float32Array.from({ length: n }, (_, i) => crete * Math.sin((2 * Math.PI * i) / 40));
const db = (d: number) => 10 ** (d / 20);
const plusHaute = (h: Float32Array) => h.reduce((m, v) => Math.max(m, v), 0);

describe("l'échelle commune aux sorties d'un calcul", () => {
  it("UN RÉSIDU À −50 dB NE PARAÎT PAS PLEIN, et une piste à −30 dB se voit encore", async () => {
    const [pleine, faible, residu] = await apercusDeSorties(son(sinus(1)), [son(sinus(1)), son(sinus(db(-30))), son(sinus(db(-50)))]);
    expect(plusHaute(pleine!.hauteurs)).toBeCloseTo(1, 2);
    // Sur les dix-huit pixels d'une bande, −30 dB en prend plus de trois, −50 dB un seul.
    expect(plusHaute(faible!.hauteurs)).toBeGreaterThan(0.17);
    expect(plusHaute(faible!.hauteurs)).toBeLessThan(0.2);
    expect(plusHaute(residu!.hauteurs)).toBeLessThan(0.06);
    expect(plusHaute(residu!.hauteurs)).toBeGreaterThan(0);
  });

  it("LA HAUTEUR CROÎT AVEC LE NIVEAU : à 6 dB d'écart, deux sorties ne se confondent pas", () => {
    expect(hauteurDApercu(1, 1)).toBe(1);
    expect(hauteurDApercu(0, 1)).toBe(0);
    for (const d of [0, -6, -12, -20, -30, -40]) expect(hauteurDApercu(db(d), 1)).toBeGreaterThan(1.3 * hauteurDApercu(db(d - 6), 1));
  });

  it("LA RÉFÉRENCE EST LA PLUS FORTE CRÊTE, DE L'ENTRÉE OU D'UNE SORTIE : une séparation qui ne rend que des miettes reste basse", async () => {
    const [miette] = await apercusDeSorties(son(sinus(0.8)), [son(sinus(0.008))]);
    expect(plusHaute(miette!.hauteurs)).toBeCloseTo(0.1, 2);
    // Une sortie peut dépasser l'entrée, les phases ne s'y compensant plus : rien ne sort du cadre.
    const [forte, autre] = await apercusDeSorties(son(sinus(0.5)), [son(sinus(1.5)), son(sinus(0.5))]);
    expect(plusHaute(forte!.hauteurs)).toBeCloseTo(1, 2);
    expect(plusHaute(autre!.hauteurs)).toBeCloseTo(Math.sqrt(1 / 3), 2);
  });

  it("UN MORCEAU ENREGISTRÉ BAS SE LIT COMME LES AUTRES, et du silence à peine sali ne passe pas pour un son", async () => {
    const bas = await apercusDeSorties(son(sinus(0.02)), [son(sinus(0.02))]);
    expect(plusHaute(bas[0]!.hauteurs)).toBeCloseTo(1, 2);
    // Entrée muette, sortie à −120 dB : le bruit d'arrondi du modèle, que rien ne doit grossir.
    const sali = await apercusDeSorties(son(new Float32Array(9600)), [son(sinus(1e-6))]);
    expect(plusHaute(sali[0]!.hauteurs)).toBeLessThan(0.04);
  });
});

describe("ce que chaque sortie est", () => {
  it("UNE SORTIE QUE LE CALCUL NE REMPLIT PAS EST `null`, une sortie muette est un aperçu plat, et chacune garde son rang", async () => {
    const r = await apercusDeSorties(son(sinus(1)), [null, son(new Float32Array(9600)), son(sinus(0.25)), null]);
    expect(r.map((a) => a === null)).toEqual([true, false, false, true]);
    expect(r[1]!.crete).toBe(0);
    expect(r[1]!.hauteurs.every((v) => v === 0)).toBe(true);
    expect(r[2]!.crete).toBeCloseTo(0.25, 4);
  });

  it("UNE POINTE D'UN SEUL ÉCHANTILLON SUR LE SEUL CANAL DROIT SE VOIT, à sa place", async () => {
    const n = COLONNES_APERCU * 1000;
    const droite = new Float32Array(n);
    droite[Math.floor(n * 0.75) + 7] = -0.9;
    const [a] = await apercusDeSorties(son(new Float32Array(n).fill(0)), [son(new Float32Array(n), droite)]);
    expect(a!.crete).toBeCloseTo(0.9, 5);
    const allumees = [...a!.hauteurs.keys()].filter((i) => a!.hauteurs[i] > 0);
    expect(allumees).toEqual([COLONNES_APERCU * 0.75]);
  });

  it("UN SON PLUS COURT QUE LE TRACÉ LE REMPLIT QUAND MÊME, sans colonne vide, et un son vide est plat", async () => {
    const [court, vide] = await apercusDeSorties(son(sinus(1, 3)), [son(Float32Array.of(0.5, -1, 0.25)), son(new Float32Array(0))]);
    const tiers = COLONNES_APERCU / 3;
    expect([0, tiers - 1, tiers, 2 * tiers, COLONNES_APERCU - 1].map((k) => Number(court!.hauteurs[k].toFixed(3)))).toEqual([0.707, 0.707, 1, 0.5, 0.5]);
    expect(vide!.crete).toBe(0);
  });

  it("LE POIDS NE DÉPEND PAS DE LA DURÉE : le même nombre de colonnes pour une seconde ou une minute", async () => {
    const [courte] = await apercusDeSorties(son(sinus(1, 44100)), [son(sinus(1, 44100))]);
    const [longue] = await apercusDeSorties(son(sinus(1, 44100 * 60)), [son(sinus(1, 44100 * 60))]);
    expect(courte!.hauteurs.length).toBe(COLONNES_APERCU);
    expect(longue!.hauteurs.length).toBe(COLONNES_APERCU);
  });
});

describe("la fenêtre pendant le calcul", () => {
  it("LE CALCUL REND LA MAIN À L'INTÉRIEUR D'UNE MÊME SORTIE, et non entre deux seulement", async () => {
    let images = 0, enCours = true;
    const compter = () => { if (enCours) { images++; setTimeout(compter, 0); } };
    setTimeout(compter, 0);
    const long = son(sinus(1, COLONNES_APERCU * 50));
    // Un délai nul : la respiration cède à chaque tour, et l'on compte ce que la page a pu faire.
    await apercusDeSorties(long, [long], new Respiration(0));
    enCours = false;
    expect(images).toBeGreaterThan(COLONNES_APERCU);
  });
});
