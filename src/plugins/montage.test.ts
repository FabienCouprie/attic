// plugins/montage.test.ts — Tests rapides des nœuds de montage.
import "node-web-audio-api/polyfill.js";
import { describe, it, expect } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";
import { lancerFiche } from "../audio/lancer-fiche";
import { valeursParametre } from "../audio/courbe";
import { pertesDesNoeuds, traduireNomsHerites } from "../ui/pertes-chargement";

function ctx(audio: AudioBuffer, zones: any[], action: string) {
  return ctxDEssai([audio, zones], { Action: action, "Fondu d'entrée": 0, "Fondu de sortie": 0 });
}

const SR = 3000;

function makeBuffer(len: number, sampleRate = SR) {
  const b = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate });
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = 1;
  return b;
}

function ctxExtraire(audio: AudioBuffer, zones: any[], mode: string, fondu = 0) {
  return ctxDEssai([audio, zones], { Mode: mode, Fondu: fondu });
}

describe("montage plugin", () => {
  it("Masque de zones : Supprimer les zones coupe l'intérieur des zones", async () => {
    const f = registre.trouverDef("masque-zones")!;
    const audio = makeBuffer(SR);
    const zones = [{ debut: 0.2, duree: 0.1 }]; // samples 600..899
    const res = await f.executer(ctx(audio, zones, "mute") as any);
    expect(res.valeurs.length).toBe(1);
    expect(res.valeurs[0]).toBeInstanceOf(AudioBuffer);
    const out = res.valeurs[0] as AudioBuffer;
    const d = out.getChannelData(0);
    for (let i = 0; i < SR; i++) {
      if (i >= 600 && i < 900) expect(d[i]).toBe(0);
      else expect(d[i]).toBe(1);
    }
  });

  it("Masque de zones : Conserver les zones coupe l'extérieur des zones", async () => {
    const f = registre.trouverDef("masque-zones")!;
    const audio = makeBuffer(SR);
    const zones = [{ debut: 0.2, duree: 0.1 }];
    const res = await f.executer(ctx(audio, zones, "keep") as any);
    expect(res.valeurs.length).toBe(1);
    expect(res.valeurs[0]).toBeInstanceOf(AudioBuffer);
    const out = res.valeurs[0] as AudioBuffer;
    const d = out.getChannelData(0);
    for (let i = 0; i < SR; i++) {
      if (i >= 600 && i < 900) expect(d[i]).toBe(1);
      else expect(d[i]).toBe(0);
    }
  });

  it("Masque de zones : le fondu reste à l'extérieur des zones courtes", async () => {
    const f = registre.trouverDef("masque-zones")!;
    const SR_FADE = 10000;
    const audio = makeBuffer(SR_FADE, SR_FADE);
    const zones = [{ debut: 3000 / SR_FADE, duree: 15 / SR_FADE }];
    const ctxFade = (action: string) => ctxDEssai([audio, zones], { Action: action, "Fondu d'entrée": 10, "Fondu de sortie": 10 });

    const resSupprimer = await f.executer(ctxFade("mute") as any);
    const outSupprimer = resSupprimer.valeurs[0] as AudioBuffer;
    const dSupprimer = outSupprimer.getChannelData(0);
    for (let i = 3000; i < 3015; i++) expect(dSupprimer[i]).toBe(0);
    for (let i = 0; i < 2900; i++) expect(dSupprimer[i]).toBe(1);
    for (let i = 3115; i < SR_FADE; i++) expect(dSupprimer[i]).toBe(1);

    const resConserver = await f.executer(ctxFade("keep") as any);
    const outConserver = resConserver.valeurs[0] as AudioBuffer;
    const dConserver = outConserver.getChannelData(0);
    for (let i = 3000; i < 3015; i++) expect(dConserver[i]).toBe(1);
    for (let i = 0; i < 2900; i++) expect(dConserver[i]).toBe(0);
    for (let i = 3115; i < SR_FADE; i++) expect(dConserver[i]).toBe(0);
  });

  it("Extraire zones : concatène les zones sélectionnées", async () => {
    const f = registre.trouverDef("extraire-zones-selecteur")!;
    const audio = makeBuffer(SR);
    const zones = [{ debut: 0.1, duree: 0.1 }, { debut: 0.5, duree: 0.1 }]; // 300..599, 1500..1799
    const res = await f.executer(ctxExtraire(audio, zones, "selected") as any);
    expect(res.valeurs[0]).toBeInstanceOf(AudioBuffer);
    expect(res.valeurs[1]).toHaveLength(2);
    const out = res.valeurs[0] as AudioBuffer;
    expect(out.duration).toBeCloseTo(0.2, 2);
    const d = out.getChannelData(0);
    for (let i = 0; i < d.length; i++) expect(d[i]).toBe(1);
  });

  it("Extraire zones : mode inverse ne conserve que les zones non sélectionnées", async () => {
    const f = registre.trouverDef("extraire-zones-selecteur")!;
    const audio = makeBuffer(SR);
    const zones = [{ debut: 0.2, duree: 0.1 }]; // 600..899
    const res = await f.executer(ctxExtraire(audio, zones, "unselected") as any);
    const out = res.valeurs[0] as AudioBuffer;
    expect(out.duration).toBeCloseTo(1 - 0.1, 2); // 0.9s
    const d = out.getChannelData(0);
    expect(d.length).toBe(2700);
    expect(d[0]).toBe(1);
    expect(d[599]).toBe(1);
    expect(d[600]).toBe(1);
    expect(d[d.length - 1]).toBe(1);
  });

  // Une sélection traînée jusqu'au bord droit, ou des zones gardées d'un son plus long : la zone commence où le son finit.
  it("Extraire zones : DES ZONES HORS DU SON SE DISENT, au lieu de faire tomber le nœud", async () => {
    const f = registre.trouverDef("extraire-zones-selecteur")!;
    const audio = makeBuffer(SR);
    const dehors = await f.executer(ctxExtraire(audio, [{ debut: 1, duree: 0.5 }, { debut: 4, duree: 1 }], "selected") as any);
    expect(dehors.valeurs).toEqual([null, null]);
    expect(dehors.message).toBe("Aucune zone dans le son : elles commencent toutes après sa fin, à 1.00s.");
    // CELLE QUI DÉPASSE EST COUPÉE À LA FIN DU SON, et celle du dedans reste entière.
    const res = await f.executer(ctxExtraire(audio, [{ debut: 0.1, duree: 0.1 }, { debut: 0.9, duree: 5 }, { debut: 2, duree: 1 }], "selected") as any);
    expect((res.valeurs[0] as AudioBuffer).length).toBe(600);
    expect(res.valeurs[1]).toHaveLength(2);
  });

  it("Extraire zones : retourne une erreur si aucune zone n'est connectée", async () => {
    const f = registre.trouverDef("extraire-zones-selecteur")!;
    const audio = makeBuffer(SR);
    const res = await f.executer(ctxExtraire(audio, [], "selected") as any);
    expect(res.valeurs[0]).toBeNull();
    expect(res.message).toContain("Aucune zone");
  });
});

// L'ANCIEN FONDU UNIQUE DU MASQUE, PAR LE CHEMIN D'UN PROJET OUVERT : la traduction du chargement,
// puis le contexte du moteur. `lancerFiche` prête au composant celui de `core/contexte-de-passe.ts`,
// où un réglage absent prend son défaut DÉCLARÉ, 10 ms pour chacun des deux fondus. `ctxDEssai`
// prend au contraire le littéral de l'appel, et c'est ce qui a caché le défaut du 2026-10-11 : la
// moitié de l'ancien « Fondu » passait en littéral, et le moteur rendait 10 ms à un projet
// enregistré à « Fondu: 40 », qui en promet 20. Vu rouge avant la réparation : 10 et 10, puis 5 et
// 10 au deuxième cas.
describe("Masque de zones : l'ancien réglage « Fondu », chargé puis lancé par le moteur", () => {
  const SR_M = 10000;
  // Une zone de 0,5 s à 0,6 s, échantillons 5000 à 5999, sur un son constant d'une seconde.
  const zones = [{ debut: 0.5, duree: 0.1 }];
  const trouver = (id: string) => registre.trouverDef(id);
  const noeud = (reglages: Record<string, string | number>) =>
    ({ id: "masque", data: { ficheId: "masque-zones", parametres: { Action: "Supprimer les zones", ...reglages } } });

  /** La durée en millisecondes des rampes avant et après la zone, lues sur le son masqué. */
  async function rampes(reglages: Record<string, string | number>) {
    const f = registre.trouverDef("masque-zones")!;
    const n = noeud(reglages);
    traduireNomsHerites([n], trouver);
    const r = await lancerFiche(f, n.data.parametres, { entrees: [makeBuffer(SR_M, SR_M), zones] });
    expect(r.levee, "le composant ne lève pas").toBeNull();
    const d = (r.valeurs[0] as AudioBuffer).getChannelData(0);
    // Une rampe de n échantillons en porte n - 1 strictement entre zéro et un : le bord qui vaut un
    // est hors de la zone, celui qui vaut zéro est dedans.
    const entre = (de: number, a: number) => { let k = 0; for (let i = de; i < a; i++) if (d[i] > 0 && d[i] < 1) k++; return k; };
    const ms = (k: number) => ((k + 1) * 1000) / SR_M;
    return { entree: ms(entre(0, 5000)), sortie: ms(entre(6000, SR_M)) };
  }

  it("un projet enregistré à « Fondu: 40 » rend une rampe de 20 ms de chaque côté", async () => {
    expect(await rampes({ Fondu: 40 })).toEqual({ entree: 20, sortie: 20 });
  });

  it("un fondu nommé, posé après la réouverture, l'emporte de son seul côté", async () => {
    expect(await rampes({ Fondu: 40, "Fondu d'entrée": 5 })).toEqual({ entree: 5, sortie: 20 });
  });

  it("un projet sans l'ancien réglage garde les défauts déclarés, 10 ms", async () => {
    expect(await rampes({})).toEqual({ entree: 10, sortie: 10 });
  });

  it("l'ancienne clé disparaît, l'inspecteur lit les deux moitiés, et le rapport ne dit rien de perdu", () => {
    const n = noeud({ Fondu: 40 });
    expect(traduireNomsHerites([n], trouver), "deux valeurs écrites").toBe(2);
    expect(n.data.parametres).toEqual({ Action: "Supprimer les zones", "Fondu d'entrée": 20, "Fondu de sortie": 20 });
    expect(pertesDesNoeuds([n], trouver, new Set()).reglages).toEqual([]);
  });
});

// Les trois fins de boucle reçoivent EXACTEMENT la même chose — une arête par tour, dans
// l'ordre des tours, le dépliage ne les distinguant pas (core/boucle-graphe.ts). Ce qui les
// sépare est ce qu'elles en font, et c'est donc cela, et seulement cela, qu'on éprouve ici,
// sur les mêmes entrées pour les trois.
describe("fins de boucle A, B et C", () => {
  const SR_B = 8000;

  /** Un tour : une valeur constante reconnaissable, et sa propre durée. */
  function tour(valeur: number, duree: number) {
    const b = new AudioBuffer({ numberOfChannels: 1, length: Math.round(duree * SR_B), sampleRate: SR_B });
    b.getChannelData(0).fill(valeur);
    return b;
  }

  const ctxBoucle = (tours: AudioBuffer[], params: Record<string, number> = {}) => ctxDEssai(tours, params);

  const trois = () => [tour(1, 0.5), tour(0.5, 0.5), tour(0.25, 0.25)];

  it("A met les tours bout à bout : la durée est leur somme", async () => {
    const f = registre.trouverDef("boucle-graphe-fin")!;
    const res = await f.executer(ctxBoucle(trois()) as any);
    const out = res.valeurs[0] as AudioBuffer;
    expect(out.duration).toBeCloseTo(0.5 + 0.5 + 0.25, 2);
    // Et les tours sont dans l'ordre : on retrouve chaque valeur à sa place.
    const d = out.getChannelData(0);
    expect(d[10]).toBeCloseTo(1, 2);
    expect(d[Math.round(0.6 * SR_B)]).toBeCloseTo(0.5, 2);
    expect(d[Math.round(1.1 * SR_B)]).toBeCloseTo(0.25, 2);
    expect(res.message).toContain("3");
  });

  it("B ne garde que le dernier tour — le même objet, sans le retoucher", async () => {
    const f = registre.trouverDef("boucle-graphe-fin-b")!;
    const tours = trois();
    const res = await f.executer(ctxBoucle(tours) as any);
    expect(res.valeurs[0]).toBe(tours[2]);
    const out = res.valeurs[0] as AudioBuffer;
    expect(out.duration).toBeCloseTo(0.25, 2);
    expect(out.getChannelData(0)[0]).toBeCloseTo(0.25, 5);
    expect(res.message).toContain("3");
  });

  it("C empile les tours : la durée est celle du plus long, et les tours s'additionnent", async () => {
    const f = registre.trouverDef("boucle-graphe-fin-c")!;
    const res = await f.executer(ctxBoucle(trois()) as any);
    const out = res.valeurs[0] as AudioBuffer;
    // Le plus long tour fait 0,5 s : la somme ne s'allonge pas, contrairement à A.
    expect(out.duration).toBeCloseTo(0.5, 2);
    const d = out.getChannelData(0);
    expect(d[10]).toBeCloseTo(1 + 0.5 + 0.25, 2);      // les trois sonnent ensemble
    expect(d[Math.round(0.4 * SR_B)]).toBeCloseTo(1 + 0.5, 2); // le troisième est fini
  });

  it("C annonce la crête, parce qu'empiler des tours dépasse 1 sans le dire", async () => {
    const f = registre.trouverDef("boucle-graphe-fin-c")!;
    const res = await f.executer(ctxBoucle([tour(1, 0.2), tour(1, 0.2)]) as any);
    expect(res.message).toContain("2.00");
  });

  it("C baisse la somme quand on le lui demande", async () => {
    const f = registre.trouverDef("boucle-graphe-fin-c")!;
    const res = await f.executer(ctxBoucle([tour(1, 0.2), tour(1, 0.2)], { Niveau: -6 }) as any);
    const out = res.valeurs[0] as AudioBuffer;
    expect(out.getChannelData(0)[10]).toBeCloseTo(2 * Math.pow(10, -6 / 20), 2);
  });

  for (const id of ["boucle-graphe-fin", "boucle-graphe-fin-b", "boucle-graphe-fin-c"]) {
    it(`${id} : le dit plutôt que de rendre du vide quand rien n'arrive`, async () => {
      const f = registre.trouverDef(id)!;
      const res = await f.executer(ctxBoucle([]) as any);
      expect(res.valeurs[0]).toBeNull();
      expect(res.message).toBeTruthy();
    });
  }

  it("l'identifiant historique de A reste résolu, pour les graphes déjà enregistrés", () => {
    expect(registre.trouverDef("boucle-graphe-fin-a")?.id).toBe("boucle-graphe-fin");
  });
});

// L'« AMPLIFICATEUR » GELAIT 1,96 S sur 3 min 56, relevé le 2026-12-21 dans Electron : la conversion de ses gains par
// `Float32Array.from`. Le témoin est son ancien calcul recopié, et la sortie doit en rendre les octets.
describe("Amplificateur", () => {
  const SR = 8000;
  const son = () => {
    const b = new AudioBuffer({ numberOfChannels: 2, length: SR, sampleRate: SR });
    for (let c = 0; c < 2; c++) b.copyToChannel(Float32Array.from({ length: SR }, (_, i) => Math.sin(i / (5 + 3 * c)) * 0.7), c);
    return b;
  };
  /** L'ancien calcul, tel quel. */
  const temoin = (a: AudioBuffer, courbe: unknown, gain: number, min: number, max: number) => {
    const decibels = valeursParametre(courbe, a.length, gain, { min, max });
    const gains = Float32Array.from(decibels, (db) => Math.pow(10, db / 20));
    return [0, 1].map((ch) => Float32Array.from(a.getChannelData(ch), (v, i) => v * gains[i]));
  };

  it("REND LE SON D'AVANT, AU BIT PRÈS, réglage fixe ou courbe branchée", async () => {
    const courbe = { valeurs: Float32Array.from({ length: 40 }, (_, i) => (i % 8) / 7), cadence: 40 };
    const cas: [unknown, Record<string, number>][] = [
      [null, { Gain: -6 }], [null, { Gain: 12.5 }], [null, { Gain: 0 }],
      [courbe, { Gain: 0, "Modulation min": -24, "Modulation max": 6 }],
    ];
    for (const [modulation, reglages] of cas) {
      const a = son();
      const res = await registre.trouverDef("amplificateur")!.executer(ctxDEssai([a, modulation], reglages) as any);
      const out = res.valeurs[0] as AudioBuffer;
      const attendu = temoin(a, modulation, reglages.Gain, reglages["Modulation min"] ?? -24, reglages["Modulation max"] ?? 0);
      for (const ch of [0, 1]) {
        const x = out.getChannelData(ch), y = attendu[ch];
        let differents = 0;
        for (let i = 0; i < x.length; i++) if (!Object.is(x[i], y[i])) differents++;
        expect(differents, `${JSON.stringify(reglages)}, voie ${ch}`).toBe(0);
      }
    }
  });
});
