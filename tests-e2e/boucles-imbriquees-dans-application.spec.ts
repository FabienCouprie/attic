// tests-e2e/boucles-imbriquees-dans-application.spec.ts — Des boucles de graphe MIDI et de séquences,
// seules et emboîtées avec des boucles d'un autre type, jouées dans l'application.
//
// DEMANDÉ PAR FABIEN LE 2026-12-19 : « Porte une attention soutenue aux boucles imbriquées de différents
// types. » `plugins/boucles-imbriquees.test.ts` tient le dépliage et les notes sans navigateur ; ce
// fichier-ci tient que le moteur de l'application mène ces graphes jusqu'au bout, convertisseurs réels
// compris : un son devient un MIDI par ses objets sonores et sa hauteur, un MIDI redevient un son par un
// synthétiseur.
//
// LES NOTES SE LISENT DANS LA PARTITION. Une séquence passe par « Point d'écoute séquence », qui en rend
// le MIDI ; chaque MIDI, par « MIDI → ABC », puis par « Sortie texte », dont le contenu est dans la page.
import { expect, test, type Page } from "@playwright/test";

import { etatDesNoeuds, relancerEtAttendre, semer, semerEtLancer, type EtatNoeud } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5290);

interface Noeud { id: string; ficheId: string; parametres?: Record<string, string | number> }
/** Un câble : « source.port > cible.port ». */
type Cable = `${string}.${number} > ${string}.${number}`;

function graphe(noeuds: Noeud[], cables: Cable[]): string {
  return JSON.stringify({
    nodes: noeuds.map((n, i) => ({
      id: n.id, position: { x: (i % 6) * 300, y: Math.floor(i / 6) * 420 }, data: { ficheId: n.ficheId, parametres: n.parametres ?? {} },
    })),
    edges: cables.map((c, i) => {
      const [, source, s, target, t] = /^(.+)\.(\d) > (.+)\.(\d)$/.exec(c)!;
      return { id: `e${i}`, source, target, sourceHandle: `out:${s}`, targetHandle: `in:${t}`, type: "arete-personnalisee" };
    }),
  });
}

const texteMidi = (id: string, notation: string): Noeud =>
  ({ id, ficheId: "texte-vers-midi", parametres: { Notation: notation, Tempo: 120, Synthèse: "FM/Oscillateurs" } });
const monter = (id: string, demiTons: number): Noeud => ({ id, ficheId: "transposeur-quantiseur-midi", parametres: { Transposition: demiTons } });
/** Un son devient un MIDI : une note par objet sonore, à la hauteur suivie. */
const sonVersMidi = (p: string): Noeud[] => [
  { id: `${p}hauteur`, ficheId: "suiveur-hauteur", parametres: { "Hauteur min": 55, "Hauteur max": 1760 } },
  { id: `${p}objets`, ficheId: "decoupage-objets", parametres: { Critère: "Silences", "Durée min": 100 } },
  { id: `${p}zones`, ficheId: "zones-vers-midi", parametres: { "Source de hauteur": "courbe", "Note min": 33, "Note max": 93 } },
];
const cablesSonVersMidi = (source: Cable extends `${infer S} > ${string}` ? S : never, p: string): Cable[] =>
  [`${source} > ${p}hauteur.0`, `${source} > ${p}objets.0`, `${p}objets.1 > ${p}zones.0`, `${p}hauteur.0 > ${p}zones.1`] as Cable[];
const lire = (p: string): Noeud[] => [
  { id: `${p}abc`, ficheId: "midi-vers-abc", parametres: { Tonalité: "C" } }, { id: `${p}texte`, ficheId: "sortie-texte" }];
const cablesLire = (source: string, p: string): Cable[] => [`${source}.0 > ${p}abc.0`, `${p}abc.0 > ${p}texte.0`] as Cable[];

/** Les hauteurs de la partition, en numéros MIDI, dans l'ordre où elles sont écrites ; un accord entre crochets. */
async function partition(page: Page, p: string): Promise<(number | number[])[]> {
  const abc = await page.evaluate((id) => {
    const zone = document.querySelector(`.react-flow__node[data-id="${id}"] .attic-node-sortie-texte`)!;
    const champ = zone.querySelector("textarea");
    return champ ? champ.value : (zone as HTMLElement).innerText;
  }, `${p}texte`);
  const DEGRES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const corps = abc.split("\n").filter((l) => !/^([A-Za-z]:|%)/.test(l)).join(" ");
  const alterations = new Map<string, number>();
  const hauteur = (note: string): number => {
    const [, signe, lettre, octave] = /^(\^+|_+|=)?([A-Ga-g])([,']*)/.exec(note)!;
    const cle = lettre + octave;
    if (signe) alterations.set(cle, signe === "=" ? 0 : signe[0] === "^" ? signe.length : -signe.length);
    const base = 60 + DEGRES[lettre.toUpperCase()] + (lettre === lettre.toLowerCase() ? 12 : 0);
    return base + 12 * ((octave.match(/'/g)?.length ?? 0) - (octave.match(/,/g)?.length ?? 0)) + (alterations.get(cle) ?? 0);
  };
  const UNE = /(?:\^+|_+|=)?[A-Ga-g][,']*/g;
  const sortie: (number | number[])[] = [];
  for (const m of corps.matchAll(/\||\[(?![|\]])[^\]]*\]|(?:\^+|_+|=)?[A-Ga-g][,']*/g)) {
    if (m[0] === "|") { alterations.clear(); continue; }
    if (m[0].startsWith("[")) sortie.push((m[0].match(UNE) ?? []).map(hauteur).sort((a, b) => a - b));
    else sortie.push(hauteur(m[0]));
  }
  return sortie;
}

const etats = async (page: Page): Promise<Record<string, EtatNoeud>> => Object.fromEntries((await etatDesNoeuds(page)).map((e) => [e.id, e]));
/** Aucun nœud en erreur, hors les débuts que le dépliage remplace, et les messages de fin dans la trace. */
async function toutAbouti(page: Page, fins: string[]): Promise<Record<string, EtatNoeud>> {
  const e = await etats(page);
  console.log(fins.map((f) => `${f} : ${e[f]?.message}`).join(" | "));
  expect(Object.values(e).filter((x) => x.statut === "erreur").map((x) => `${x.id} : ${x.cause} / ${x.message}`)).toEqual([]);
  for (const f of fins) expect(e[f]?.statut, f).toBe("termine");
  return e;
}
const mener = (page: Page, g: string) => semerEtLancer(page, devUrl, g, { admettreLesDebutsDeBoucle: true });

test.describe("les boucles de graphe MIDI dans l'application", () => {
  test.setTimeout(300_000);

  test("TROIS TOURS QUI MONTENT DE DEUX DEMI-TONS : A bout à bout, B le dernier, C empilés", async ({ page }) => {
    const boucle = (l: string, reglages: Record<string, string | number> = {}): Noeud[] => [
      { id: `d${l}`, ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 3 } }, monter(`t${l}`, 2),
      { id: `f${l}`, ficheId: `boucle-graphe-midi-fin-${l}`, parametres: reglages }, ...lire(l)];
    const cables = (l: string): Cable[] => [`s.1 > d${l}.0`, `d${l}.0 > t${l}.0`, `t${l}.0 > f${l}.0`, ...cablesLire(`f${l}`, l)] as Cable[];
    await mener(page, graphe([texteMidi("s", "C4 1\nE4 1"), ...boucle("a"), ...boucle("b"), ...boucle("c")], [...cables("a"), ...cables("b"), ...cables("c")]));
    const e = await toutAbouti(page, ["fa", "fb", "fc"]);
    expect(e.fa.message).toContain("3 tours · 6 notes · 3.00 s");
    expect(e.fc.message).toContain("6 notes · 1.00 s");
    expect(await partition(page, "a")).toEqual([62, 66, 64, 68, 66, 70]);
    expect(await partition(page, "b")).toEqual([66, 70]);
    expect((await partition(page, "c")).flat().sort((x, y) => x - y)).toEqual([62, 64, 66, 66, 68, 70]);
  });

  test("UNE BOUCLE MIDI DANS UNE BOUCLE DE SON : les deux s'accumulent, à travers les convertisseurs", async ({ page }) => {
    // [son ×2 → MIDI → [MIDI ×2 → +1 → fin B] → son → fin B]. Deux demi-tons par tour du dehors. UNE SEULE
    // NOTE, la queue du synthétiseur suffisant à réunir deux notes voisines en un seul objet sonore.
    await mener(page, graphe([
      texteMidi("s", "C4 1"), { id: "ds", ficheId: "boucle-graphe-debut", parametres: { Tours: 2 } }, ...sonVersMidi("x"),
      { id: "dm", ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 2 } }, monter("t", 1), { id: "fm", ficheId: "boucle-graphe-midi-fin-b" },
      { id: "syn", ficheId: "poly-synth" }, { id: "fs", ficheId: "boucle-graphe-fin-b" }, ...sonVersMidi("y"), ...lire("r"),
    ], ["s.0 > ds.0", ...cablesSonVersMidi("ds.0", "x"), "xzones.0 > dm.0", "dm.0 > t.0", "t.0 > fm.0", "fm.0 > syn.0", "syn.0 > fs.0",
      ...cablesSonVersMidi("fs.0", "y"), ...cablesLire("yzones", "r")]));
    await toutAbouti(page, ["fm", "fs"]);
    expect(await partition(page, "r")).toEqual([64]);
  });

  test("UNE BOUCLE DE SON DANS UNE BOUCLE MIDI, refermée bout à bout", async ({ page }) => {
    // [MIDI ×2 → +3 → son → [son ×2 → ampli → fin B] → MIDI → fin A].
    await mener(page, graphe([
      texteMidi("s", "C4 1"), { id: "dm", ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 2 } }, monter("t", 3), { id: "syn", ficheId: "poly-synth" },
      { id: "ds", ficheId: "boucle-graphe-debut", parametres: { Tours: 2 } }, { id: "g", ficheId: "amplificateur" }, { id: "fs", ficheId: "boucle-graphe-fin-b" },
      ...sonVersMidi("x"), { id: "fm", ficheId: "boucle-graphe-midi-fin-a" }, ...lire("r"),
    ], ["s.1 > dm.0", "dm.0 > t.0", "t.0 > syn.0", "syn.0 > ds.0", "ds.0 > g.0", "g.0 > fs.0", ...cablesSonVersMidi("fs.0", "x"), "xzones.0 > fm.0", ...cablesLire("fm", "r")]));
    await toutAbouti(page, ["fs", "fm"]);
    expect(await partition(page, "r")).toEqual([63, 66]);
  });

  test("UN PLAN AU DEHORS, UN MIDI AU DEDANS : chaque tour du dehors repart du texte", async ({ page }) => {
    await mener(page, graphe([
      { id: "s", ficheId: "source-texte", parametres: { Texte: "C4 1\nE4 1" } }, { id: "dp", ficheId: "boucle-plan-debut", parametres: { Tours: 2 } }, texteMidi("tm", ""),
      { id: "dm", ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 2 } }, monter("t", 1), { id: "fm", ficheId: "boucle-graphe-midi-fin-a" },
      { id: "fp", ficheId: "boucle-graphe-midi-fin-a", parametres: { "Fin de tour": "mesure" } }, ...lire("r"),
    ], ["s.0 > dp.0", "dp.0 > tm.0", "tm.1 > dm.0", "dm.0 > t.0", "t.0 > fm.0", "fm.0 > fp.0", ...cablesLire("fp", "r")]));
    const e = await toutAbouti(page, ["fm", "fp"]);
    expect(e.fp.message).toContain("2 tours · 8 notes · 4.00 s");
    expect(await partition(page, "r")).toEqual([61, 65, 62, 66, 61, 65, 62, 66]);
  });

  test("UNE BOUCLE PAR VOIX AU DEHORS MÈNE LA BOUCLE MIDI DU DEDANS, une fois par voix", async ({ page }) => {
    await mener(page, graphe([
      texteMidi("s1", "C4 1\nD4 1"), texteMidi("s2", "E4 2"), { id: "m1", ficheId: "midi-vers-sequence" }, { id: "m2", ficheId: "midi-vers-sequence" },
      { id: "v", ficheId: "reunir-voix" }, { id: "dv", ficheId: "boucle-voix-debut" }, { id: "rs", ficheId: "rendu-sequence" },
      { id: "dm", ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 2 } }, monter("t", 12), { id: "fm", ficheId: "boucle-graphe-midi-fin-b" },
      { id: "ms2", ficheId: "midi-vers-sequence" }, { id: "fv", ficheId: "boucle-voix-fin" }, { id: "rs2", ficheId: "rendu-sequence" },
      { id: "rabc", ficheId: "midi-vers-abc", parametres: { Tonalité: "C" } }, { id: "rtexte", ficheId: "sortie-texte" },
    ], ["s1.1 > m1.0", "s2.1 > m2.0", "m1.0 > v.0", "m2.0 > v.0", "v.0 > dv.0", "dv.0 > rs.0", "rs.1 > dm.0", "dm.0 > t.0", "t.0 > fm.0", "fm.0 > ms2.0", "ms2.0 > fv.0", "fv.0 > rs2.0", "rs2.1 > rabc.0", "rabc.0 > rtexte.0"]));
    const e = await toutAbouti(page, ["fm", "fv"]);
    expect(e.fv.message).toContain("2 voix réunies · 3 notes");
    expect((await partition(page, "r")).flat().sort((a, b) => a - b)).toEqual([84, 86, 88]);
  });

  test("UN DÉBUT MIDI REFERMÉ PAR UNE FIN DE SON LE DIT SUR LES DEUX NŒUDS, et se répare", async ({ page }) => {
    const noeuds: Noeud[] = [texteMidi("s", "C4 1"), { id: "dm", ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 2 } }, monter("t", 2),
      { id: "syn", ficheId: "poly-synth" }, { id: "fs", ficheId: "boucle-graphe-fin" }];
    await semer(page, devUrl, graphe(noeuds, ["s.1 > dm.0", "dm.0 > t.0", "t.0 > syn.0", "syn.0 > fs.0"]));
    await relancerEtAttendre(page, { attentesAdmises: ["dm", "fs"] });
    const e = await etats(page);
    for (const id of ["dm", "fs"]) {
      expect([e[id].statut, `${e[id].cause} ${e[id].message}`]).toEqual(["erreur", expect.stringContaining("ne portent pas le même type")]);
    }
    await mener(page, graphe([...noeuds.filter((n) => n.id !== "fs"), { id: "fm", ficheId: "boucle-graphe-midi-fin-a" }], ["s.1 > dm.0", "dm.0 > t.0", "t.0 > fm.0", "fm.0 > syn.0"]));
    expect((await toutAbouti(page, ["fm", "syn"])).fm.message).toContain("2 tours · 2 notes");
  });
});

test.describe("les boucles de graphe de séquences dans l'application", () => {
  test.setTimeout(300_000);
  const hausser = (id: string, demiTons: number): Noeud => ({ id, ficheId: "transposition-sequence", parametres: { Transposition: demiTons } });
  const debut = (id: string, tours = 2): Noeud => ({ id, ficheId: "boucle-graphe-sequence-debut", parametres: { Tours: tours } });
  const fin = (id: string, l: string): Noeud => ({ id, ficheId: `boucle-graphe-sequence-fin-${l}` });
  /** Une phrase écrite en texte, lue en séquence : la source de chaque graphe. */
  const phrase = (notation: string): Noeud[] => [texteMidi("s", notation), { id: "q", ficheId: "midi-vers-sequence" }];
  /** Le résultat d'un nœud à séquence, lu dans la partition. */
  const lireSequence = (p: string): Noeud[] => [{ id: `${p}rendu`, ficheId: "rendu-sequence" }, ...lire(p)];
  const cablesLireSequence = (source: string, p: string): Cable[] => [`${source}.0 > ${p}rendu.0`, `${p}rendu.1 > ${p}abc.0`, `${p}abc.0 > ${p}texte.0`] as Cable[];

  test("A, B, C ET LA RÉPÉTITION SIMPLE, et la sortie « Audio » de la fin A s'entend", async ({ page }) => {
    const boucle = (l: string): Noeud[] => [debut(`d${l}`, 3), hausser(`t${l}`, 2), fin(`f${l}`, l), ...lireSequence(l)];
    const cables = (l: string): Cable[] => [`q.0 > d${l}.0`, `d${l}.0 > t${l}.0`, `t${l}.0 > f${l}.0`, ...cablesLireSequence(`f${l}`, l)] as Cable[];
    await mener(page, graphe([...phrase("C4 1\nE4 1"), ...boucle("a"), ...boucle("b"), ...boucle("c"), { id: "son", ficheId: "simple-boucle", parametres: { Répétitions: 2 } },
      { id: "rep", ficheId: "boucle-sequence", parametres: { Répétitions: 2 } }, ...lireSequence("r")],
    ["s.1 > q.0", ...cables("a"), ...cables("b"), ...cables("c"), "fa.1 > son.0", "q.0 > rep.0", ...cablesLireSequence("rep", "r")]));
    const e = await toutAbouti(page, ["fa", "fb", "fc", "rep", "son"]);
    expect(e.fa.message).toContain("3 tours · 6 notes · 3.00 s");
    expect(e.fb.message).toContain("Dernier tour sur 3 · 1.00 s");
    expect(e.fc.message).toContain("3 tours empilés · 6 notes · 3 voix · 1.00 s");
    expect(e.son.message, "le son de la fin A, rejoué deux fois").toBe("2 × 3.00s = 6.00s");
    expect(e.rep.message).toContain("2 répétitions · 4 notes · 2.00 s");
    expect(await partition(page, "a")).toEqual([62, 66, 64, 68, 66, 70]);
    expect(await partition(page, "b")).toEqual([66, 70]);
    expect((await partition(page, "c")).flat().sort((x, y) => x - y)).toEqual([62, 64, 66, 66, 68, 70]);
    expect(await partition(page, "r")).toEqual([60, 64, 60, 64]);
  });

  test("UNE BOUCLE DE SÉQUENCES DANS UNE BOUCLE MIDI : les deux s'accumulent", async ({ page }) => {
    // [MIDI ×2 → séquence → [séquence ×2 → +1 → fin A] → MIDI → fin C]. Le second tour du dehors repart des deux notes du premier.
    await mener(page, graphe([texteMidi("s", "C4 1"), { id: "dm", ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 2 } }, { id: "ms", ficheId: "midi-vers-sequence" },
      debut("dq"), hausser("t", 1), fin("fq", "a"), { id: "rs", ficheId: "rendu-sequence" }, { id: "fm", ficheId: "boucle-graphe-midi-fin-c" }, ...lire("r")],
    ["s.1 > dm.0", "dm.0 > ms.0", "ms.0 > dq.0", "dq.0 > t.0", "t.0 > fq.0", "fq.0 > rs.0", "rs.1 > fm.0", ...cablesLire("fm", "r")]));
    const e = await toutAbouti(page, ["fq", "fm"]);
    expect(e.fm.message).toContain("2 tours empilés · 6 notes · 2.00 s");
    expect((await partition(page, "r")).flat().sort((x, y) => x - y)).toEqual([61, 62, 62, 63, 63, 64]);
  });

  test("UNE BOUCLE DE SON DANS UNE BOUCLE DE SÉQUENCES, refermée bout à bout", async ({ page }) => {
    // [séquence ×2 → +3 → son → [son ×2 → ampli → fin B] → MIDI → séquence → fin A].
    await mener(page, graphe([...phrase("C4 1"), debut("dq"), hausser("t", 3), { id: "rs", ficheId: "rendu-sequence" },
      { id: "ds", ficheId: "boucle-graphe-debut", parametres: { Tours: 2 } }, { id: "g", ficheId: "amplificateur" }, { id: "fs", ficheId: "boucle-graphe-fin-b" },
      ...sonVersMidi("x"), { id: "ms", ficheId: "midi-vers-sequence" }, fin("fq", "a"), ...lireSequence("r")],
    ["s.1 > q.0", "q.0 > dq.0", "dq.0 > t.0", "t.0 > rs.0", "rs.0 > ds.0", "ds.0 > g.0", "g.0 > fs.0", ...cablesSonVersMidi("fs.0", "x"), "xzones.0 > ms.0", "ms.0 > fq.0",
      ...cablesLireSequence("fq", "r")]));
    await toutAbouti(page, ["fs", "fq"]);
    expect(await partition(page, "r")).toEqual([63, 66]);
  });

  test("UNE BOUCLE PAR VOIX AUTOUR, du même type : chaque voix a ses tours, et les deux fins ne se confondent pas", async ({ page }) => {
    await mener(page, graphe([texteMidi("s1", "C4 1\nD4 1"), texteMidi("s2", "E4 2"), { id: "m1", ficheId: "midi-vers-sequence" }, { id: "m2", ficheId: "midi-vers-sequence" },
      { id: "v", ficheId: "reunir-voix" }, { id: "dv", ficheId: "boucle-voix-debut" }, debut("dq"), hausser("t", 12), fin("fq", "a"), { id: "fv", ficheId: "boucle-voix-fin" }, ...lireSequence("r")],
    ["s1.1 > m1.0", "s2.1 > m2.0", "m1.0 > v.0", "m2.0 > v.0", "v.0 > dv.0", "dv.0 > dq.0", "dq.0 > t.0", "t.0 > fq.0", "fq.0 > fv.0", ...cablesLireSequence("fv", "r")]));
    const e = await toutAbouti(page, ["fq", "fv"]);
    expect(e.fv.message).toContain("2 voix réunies · 6 notes · 2.00 s");
    expect((await partition(page, "r")).flat().sort((a, b) => a - b)).toEqual([72, 74, 76, 84, 86, 88]);
  });
});

test.describe("la boucle par canal et les fins par créneau dans l'application", () => {
  test.setTimeout(300_000);
  const creneaux = (id: string, combien: number, departs: string): Noeud => ({ id, ficheId: "boucle-creneau-debut", parametres: { Créneaux: combien, Départs: departs, Durées: "1" } });
  /** Deux voix sur les canaux 1 et 4 : la source de chaque boucle par canal. */
  const deuxCanaux: Noeud[] = [texteMidi("s1", "C4 1\nD4 1"), texteMidi("s2", "G4 2"), { id: "mix", ficheId: "melangeur-midi", parametres: { "Canal 1": "1", "Canal 2": "4" } }];
  const cablesDeuxCanaux: Cable[] = ["s1.1 > mix.0", "s2.1 > mix.1"];

  test("UNE PASSE PAR CANAL : chacun transposé, et réuni sur le sien", async ({ page }) => {
    await mener(page, graphe([...deuxCanaux, { id: "dc", ficheId: "boucle-canal-midi-debut" }, monter("t", 2), { id: "fc", ficheId: "boucle-canal-midi-fin" }, ...lire("r")],
      [...cablesDeuxCanaux, "mix.0 > dc.0", "dc.0 > t.0", "t.0 > fc.0", ...cablesLire("fc", "r")]));
    const e = await toutAbouti(page, ["dc", "fc"]);
    expect(e.dc.message).toContain("canal 4 (2/2)");
    expect(e.fc.message).toContain("2 canaux réunis · 3 notes · 1.00 s");
    expect((await partition(page, "r")).flat().sort((a, b) => a - b)).toEqual([62, 64, 69]);
  });

  test("UN DÉBUT, QUATRE FINS DE TROIS TYPES : chacune réunit ses trois créneaux", async ({ page }) => {
    await mener(page, graphe([creneaux("d", 3, "0:4"), { id: "j", ficheId: "rendu-sequence" }, { id: "fs", ficheId: "boucle-creneau-fin", parametres: { Plier: "non" } },
      { id: "fp", ficheId: "boucle-creneau-fin", parametres: { Plier: "non", "Contenu compté depuis": "automatique" } },
      { id: "fm", ficheId: "boucle-creneau-midi-fin" }, { id: "fa", ficheId: "boucle-creneau-audio-fin" }, ...sonVersMidi("x"), ...lire("m"), ...lire("a")],
    ["d.0 > j.0", "d.0 > fs.0", "d.0 > fp.0", "j.1 > fm.0", "j.0 > fa.0", ...cablesSonVersMidi("fa.0", "x"), ...cablesLire("fm", "m"), ...cablesLire("xzones", "a")]));
    const e = await toutAbouti(page, ["fs", "fp", "fm", "fa"]);
    for (const f of ["fs", "fp", "fm", "fa"]) expect(e[f].message, f).toContain("3 créneaux");
    // Le graphe posé sans le réglage garde l'ancien compte, de 0 à 9 s ; avec lui, la séquence finit avec les deux autres.
    expect(e.fs.message).toBe("3 créneaux remplis · 3 notes · 9.00 s");
    expect(e.fp.message).toBe("3 créneaux remplis · 3 notes · 5.00 s · comptés depuis le début de la pièce");
    expect(await partition(page, "m")).toEqual([60, 60, 60]);
    expect(await partition(page, "a"), "trois sons séparés, à la hauteur de la note").toEqual([60, 60, 60]);
  });

  test("LA DERNIÈRE PASSE ÉCHOUE POUR DE VRAI : la voix ou le créneau qui manque est nommé, les autres restent", async ({ page }) => {
    // Une première formule écarte toutes les notes de la dernière passe, et la seconde, qui ne reçoit rien, échoue.
    const formules = (condition: string): Noeud[] => [
      { id: "t", ficheId: "formule-sequence", parametres: { Condition: condition } }, { id: "u", ficheId: "formule-sequence", parametres: { Hauteur: "note + 1" } }];
    const lues: Noeud[] = [{ id: "j", ficheId: "rendu-sequence" }, ...lire("r")];
    const cables: Cable[] = ["d.0 > t.0", "t.0 > u.0", "u.0 > f.0", "f.0 > j.0", "j.1 > rabc.0", "rabc.0 > rtexte.0"];
    const jouer = async (noeuds: Noeud[], autres: Cable[]) => {
      await mener(page, graphe([...noeuds, ...lues], [...autres, ...cables]));
      const e = await etats(page);
      expect(Object.values(e).filter((x) => x.statut === "erreur").map((x) => x.id), "la formule seule échoue").toEqual(["u"]);
      return e.f.message;
    };

    const voix = ["C4 1", "E4 1", "C5 1"].flatMap((notation, i): Noeud[] => [texteMidi(`s${i}`, notation), { id: `m${i}`, ficheId: "midi-vers-sequence" }]);
    expect(await jouer([...voix, { id: "v", ficheId: "reunir-voix" }, { id: "d", ficheId: "boucle-voix-debut" }, ...formules("note < 70"), { id: "f", ficheId: "boucle-voix-fin" }],
      ["s0.1 > m0.0", "s1.1 > m1.0", "s2.1 > m2.0", "m0.0 > v.0", "m1.0 > v.0", "m2.0 > v.0", "v.0 > d.0"])).toBe("2/3 voix réunies · 2 notes · 0.50 s · sans résultat : voix 3");
    expect((await partition(page, "r")).flat().sort((a, b) => a - b)).toEqual([61, 65]);

    expect(await jouer([creneaux("d", 3, "0:4"), ...formules("debut < 3"), { id: "f", ficheId: "boucle-creneau-fin", parametres: { "Contenu compté depuis": "piece" } }], []))
      .toBe("2/3 créneaux remplis · 2 notes · 3.00 s · comptés depuis le début de la pièce · sans résultat : créneau 3");
    expect(await partition(page, "r")).toEqual([61, 61]);
  });

  test("DES CANAUX DANS DES CRÉNEAUX, MIDI et son à la fois : chaque créneau rend les deux canaux", async ({ page }) => {
    // [créneau ×2 → [canal ×2 → +12 → fin] → son → fin de son]. Les notes du dedans sont réunies, puis jouées, puis posées.
    await mener(page, graphe([...deuxCanaux, creneaux("d", 2, "0 4"), { id: "dc", ficheId: "boucle-canal-midi-debut" }, monter("t", 12), { id: "fc", ficheId: "boucle-canal-midi-fin" },
      { id: "syn", ficheId: "poly-synth" }, { id: "fa", ficheId: "boucle-creneau-audio-fin" }, { id: "fm", ficheId: "boucle-creneau-midi-fin" }, ...lire("r")],
    [...cablesDeuxCanaux, "mix.0 > dc.0", "dc.0 > t.0", "t.0 > fc.0", "fc.0 > syn.0", "syn.0 > fa.0", "fc.0 > fm.0", ...cablesLire("fm", "r")]));
    const e = await toutAbouti(page, ["fc", "fa", "fm"]);
    expect(e.fa.message).toContain("2 créneaux");
    expect((await partition(page, "r")).flat().sort((a, b) => a - b)).toEqual([72, 72, 74, 74, 79, 79]);
  });
});
