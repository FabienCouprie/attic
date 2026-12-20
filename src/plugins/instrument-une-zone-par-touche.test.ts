// plugins/instrument-une-zone-par-touche.test.ts — Une touche d'un instrument n'a qu'une zone.
//
// LE DÉFAUT. « Fin d'instrument » ramène sa dernière racine à « Note haute », plus près de
// l'avant-dernière que ne le veut la grille, et bornait pourtant chaque zone à sa racine ± la largeur.
// De 48 à 72 avec une largeur de 6, les racines sont 54, 67 et 72 : les touches 66 à 72 étaient dans
// deux zones. Attic prenait la première, si bien que le rendu calculé à 72 ne s'entendait jamais, et
// le SFZ exporté écrivait les deux régions, qu'un échantillonneur fait sonner ensemble.
//
// CE QUE CES CAS TIENNENT. Toutes les bornes que le composant offre, sous chacune de ses largeurs :
// une zone par touche, celle de la racine la plus proche, et les bornes d'avant là où rien ne se
// recouvrait. Puis le chemin réel, de la note au fichier SFZ, par les exécuteurs.
import { describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { NOTE_MAX, NOTE_MIN, racinesInstrument } from "../audio/instrument-depliage";
import { banqueDepuisRendus, choisirZone, rendreNotes, type Banque } from "../audio/clavier-banque";
import { fiches as fichesExport } from "./export-sfz";
import { fiches as fichesInstrument } from "./instrument-graphe";

const noteInstrument = fichesInstrument.find((f) => f.id === "frontiere-note")!;
const finInstrument = fichesInstrument.find((f) => f.id === "instrument-fin")!;
const exportSfz = fichesExport.find((f) => f.id === "export-sfz")!;

const reglages = (largeur: number, basse: number, haute: number) => ({
  "Largeur de zone": largeur, "Note basse": basse, "Note haute": haute,
  "Boucle de maintien": "non", "Début de boucle": 50,
});
const racinesDe = (largeur: number, basse: number, haute: number): number[] =>
  racinesInstrument({ id: "fin", data: { ficheId: "instrument-fin", parametres: reglages(largeur, basse, haute) } });

const court = new AudioBuffer({ numberOfChannels: 1, length: 8, sampleRate: 8000 });
const banqueDe = (racines: number[], largeur: number, noteBasse: number, noteHaute: number): Banque =>
  banqueDepuisRendus(racines, racines.map(() => court), { largeur, noteBasse, noteHaute });

/** Chaque réglage que les curseurs du composant permettent, bornes dans l'ordre. */
function* tousLesReglages(): Generator<[largeur: number, basse: number, haute: number]> {
  for (let l = 1; l <= 12; l++)
    for (let b = NOTE_MIN; b <= NOTE_MAX; b++)
      for (let h = b; h <= NOTE_MAX; h++) yield [l, b, h];
}

/** Les bornes d'une zone telles que la largeur seule les donne, la première et la dernière étendues. */
const bornesSeules = (racines: number[], i: number, l: number, b: number, h: number): [number, number] => [
  i === 0 ? b : Math.max(b, racines[i] - l),
  i === racines.length - 1 ? h : Math.min(h, racines[i] + l),
];

describe("sur toutes les bornes et toutes les largeurs", () => {
  it("CHAQUE TOUCHE EST DANS UNE SEULE ZONE, celle de la racine la plus proche", () => {
    const fautes: string[] = [];
    let eprouves = 0, seRecouvraient = 0;
    for (const [l, b, h] of tousLesReglages()) {
      eprouves++;
      const racines = racinesDe(l, b, h);
      const { zones } = banqueDe(racines, l, b, h);
      if (racines.some((_, i) => i > 0
        && bornesSeules(racines, i, l, b, h)[0] <= bornesSeules(racines, i - 1, l, b, h)[1])) seRecouvraient++;
      for (let k = b; k <= h; k++) {
        const laSienne = zones.filter((z) => k >= z.basse && k <= z.haute).map((z) => z.racine);
        // La plus grave en cas d'égalité : la comparaison est stricte et les racines montent.
        const proche = racines.reduce((m, r) => (Math.abs(r - k) < Math.abs(m - k) ? r : m));
        if (laSienne.length !== 1 || laSienne[0] !== proche) {
          fautes.push(`largeur ${l}, ${b} à ${h}, touche ${k} : zones ${laSienne.join(", ")}, attendu ${proche}`);
        }
      }
    }
    expect(fautes.slice(0, 10)).toEqual([]);
    // La passe a bien visité les cas où le défaut se voyait, sans quoi elle serait verte pour rien.
    expect([eprouves, seRecouvraient]).toEqual([46992, 35469]);
  });

  it("RIEN NE CHANGE LÀ OÙ RIEN NE SE RECOUVRAIT : les bornes restent la racine ± la largeur", () => {
    const fautes: string[] = [];
    let intacts = 0;
    for (const [l, b, h] of tousLesReglages()) {
      const racines = racinesDe(l, b, h);
      const seules = racines.map((_, i) => bornesSeules(racines, i, l, b, h));
      if (seules.some((z, i) => i > 0 && z[0] <= seules[i - 1][1])) continue;
      intacts++;
      const rendues = banqueDe(racines, l, b, h).zones.map((z) => [z.basse, z.haute]);
      if (JSON.stringify(rendues) !== JSON.stringify(seules)) fautes.push(`largeur ${l}, ${b} à ${h}`);
    }
    expect(fautes.slice(0, 10)).toEqual([]);
    expect(intacts).toBe(46992 - 35469);
  });
});

describe("les bornes, écrites à la main", () => {
  const bornes = (b: Banque) => b.zones.map((z) => [z.racine, z.basse, z.haute]);

  it("coupe au milieu de 67 et 72, et laisse la première zone telle quelle", () => {
    const racines = racinesDe(6, 48, 72);
    expect(racines).toEqual([54, 67, 72]);
    expect(bornes(banqueDe(racines, 6, 48, 72))).toEqual([[54, 48, 60], [67, 61, 69], [72, 70, 72]]);
  });

  it("donne à la racine la plus grave la touche à égale distance des deux", () => {
    expect(bornes(banqueDe([54, 60], 6, 48, 60))).toEqual([[54, 48, 57], [60, 58, 60]]);
  });

  it("NE COMBLE PAS le trou d'un rendu manquant : deux zones disjointes gardent leurs bornes", () => {
    expect(bornes(banqueDe([23, 33], 2, 21, 35))).toEqual([[23, 21, 25], [33, 31, 35]]);
  });
});

describe("de la note au fichier SFZ, par les exécuteurs", () => {
  /** Joue la recette à chaque racine, comme le dépliage, et referme l'instrument. */
  async function instrument(largeur: number, basse: number, haute: number) {
    const p = reglages(largeur, basse, haute);
    const rendus: AudioBuffer[] = [];
    for (const racine of racinesDe(largeur, basse, haute)) {
      const r = await noteInstrument.executer(ctxDEssai([],
        { Note: racine, Forme: "sine", "Durée": 0.3, Volume: 60, "Vélocité": 100 }, { ficheId: "frontiere-note" }) as any);
      rendus.push(r.valeurs[0] as unknown as AudioBuffer);
    }
    const r = await finInstrument.executer(ctxDEssai(rendus, p, { id: "fin", ficheId: "instrument-fin" }) as any);
    return { banque: r.valeurs[0] as unknown as Banque, apercu: r.valeurs[1] as unknown as AudioBuffer, rendus };
  }

  it("LA TOUCHE DU HAUT JOUE LE RENDU CALCULÉ POUR ELLE, et l'aperçu le fait entendre", async () => {
    const { banque, apercu, rendus } = await instrument(6, 48, 72);
    expect(choisirZone(banque, 72)!.audio).toBe(rendus[2]);
    // La troisième note de l'aperçu est le troisième rendu, relu sans rééchantillonnage.
    const seule = rendreNotes([{ note: 72, velocite: 100, debut: 0.7, fin: 1.03 }],
      { ...banque, zones: [banque.zones[2]] }, { volume: 0.8, relachement: 0.02 });
    const depart = Math.round(0.75 * apercu.sampleRate), fin = Math.round(0.95 * apercu.sampleRate);
    expect(apercu.getChannelData(0).slice(depart, fin)).toEqual(seule.getChannelData(0).slice(depart, fin));
  });

  it("LE SFZ COUVRE CHAQUE TOUCHE UNE SEULE FOIS, ce que sa notice promet", async () => {
    for (const [l, b, h] of [[6, 48, 72], [2, 48, 72], [6, 21, 108], [2, 21, 108]]) {
      const { banque } = await instrument(l, b, h);
      const ecrits = new Map<string, Uint8Array>();
      (globalThis as any).window = {
        api: { ecrireFichier: async (c: string, o: Uint8Array) => { ecrits.set(c, o); return c; } },
      };
      const r = await exportSfz.executer(ctxDEssai([banque], { Nom: "x.sfz" },
        { ficheId: "export-sfz", repertoireTravail: "D:/t" }) as any);
      const texte = new TextDecoder().decode(ecrits.get(r.valeurs[0] as unknown as string)!);
      const regions = [...texte.matchAll(/lokey=(\d+) hikey=(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      expect(regions.length).toBe(racinesDe(l, b, h).length);
      const fois = Array.from({ length: h - b + 1 }, (_, i) =>
        regions.filter(([x, y]) => b + i >= x && b + i <= y).length);
      expect(fois, `largeur ${l}, ${b} à ${h}`).toEqual(fois.map(() => 1));
    }
  });
});
