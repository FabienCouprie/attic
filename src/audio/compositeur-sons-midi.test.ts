// audio/compositeur-sons-midi.test.ts — Le graphe bâti pour deux voix jouées par deux sons, joué nœud par
// nœud jusqu'au répartiteur : les parties et le reste rendent toutes les notes du fichier mêlé, aux mêmes
// instants, chaque voix sur un son dans sa partie et rien d'autre, la batterie dans le reste.
//
// LE RISQUE ÉCRIT AU PLAN : `filtrerCanauxMidi` ne gardait pas le délai des événements qu'il écartait,
// ce qui n'était sûr qu'avec une piste par canal, ce que le mélangeur MIDI fait. Il le garde depuis le
// 2026-12-04 (`filtrer-canaux-midi.test.ts`) ; ce cas tient les instants de bout en bout.

import { parseMidi } from "midi-file";
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { lancerFiche } from "./lancer-fiche";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { CHAINE_DE_FIN } from "./compositeur-roles";

type Fiche = { id: string; parametres: ParametreDef[]; entrees?: unknown[] };
const fiches = new Map((toutesLesFiches as unknown as Fiche[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };
// LA TECHNO EN SOL, sa mélodie sur le son 1 et sa nappe sur le son 2 : sa batterie doit aller au reste. ELLE
// JOUE ICI SON KIT TR-808 DU SOUNDFONT : sous « Du style », elle jouerait sur la batterie synthétisée, hors
// du mélangeur MIDI (décision 7 du plan de la batterie), et le reste n'aurait plus de canal 10 à rendre.
const COMPOSITION = composer(retoucher(reglagesDuStyle("techno", 7), { tonalite: 7 },
  { melodie: { presence: "presente", instrument: "son1" }, nappe: { presence: "presente", instrument: "son2" }, batterie: { instrument: 25 } }));

/** Joue le graphe bâti jusqu'au répartiteur, chaque nœud quand ses entrées sont là. */
async function jusquAuRepartiteur(g: GrapheBati): Promise<Map<string, unknown[]>> {
  // LA CHAÎNE DE FIN (décision S4, 2026-11-30) traite l'audio qui suit le mélangeur : elle n'est pas jouée.
  const horsJeu = ["note", "ecoute", "mix", "sortie", ...CHAINE_DE_FIN.map((c) => c.cle)];
  const actifs = g.noeuds.filter((n) => !horsJeu.includes(n.cle) && n.sous !== "banque" && n.sous !== "sampler");
  const cles = new Set(actifs.map((n) => n.cle));
  const resultats = new Map<string, unknown[]>();
  const restants = [...actifs];
  while (restants.length > 0) {
    const i = restants.findIndex((n) => g.aretes.filter((a) => a.vers === n.cle && cles.has(a.de)).every((a) => resultats.has(a.de)));
    const [n] = restants.splice(i, 1);
    const fiche = fiches.get(n.ficheId)!;
    const entrees = (fiche.entrees ?? []).map((_, k) => {
      const a = g.aretes.find((x) => x.vers === n.cle && x.entree === k);
      return a ? resultats.get(a.de)?.[a.sortie] ?? null : null;
    });
    const r = await lancerFiche(fiche as never, n.parametres, { entrees });
    expect(r.levee, `${n.cle} a levé`).toBeNull();
    expect(r.erreurRendue, `${n.cle} : ${r.message}`).toBe(false);
    resultats.set(n.cle, r.valeurs);
  }
  return resultats;
}

/** Les notes d'un fichier MIDI : l'instant en ticks, le canal compté depuis 1, la hauteur. */
async function notes(f: unknown): Promise<string[]> {
  if (!(f instanceof File)) return [];
  const m = parseMidi(new Uint8Array(await f.arrayBuffer()));
  const out: string[] = [];
  for (const piste of m.tracks) {
    let t = 0;
    for (const e of piste) {
      t += e.deltaTime;
      if (e.type === "noteOn" && e.velocity > 0) out.push(`${t}:${e.channel + 1}:${e.noteNumber}`);
    }
  }
  return out.sort();
}
const canal = (n: string) => Number(n.split(":")[1]);

describe("deux voix sur deux sons, jouées jusqu'au répartiteur", () => {
  it("LES PARTIES ET LE RESTE RENDENT TOUTES LES NOTES DU FICHIER MÊLÉ, aux mêmes instants", async () => {
    const g = batirGraphe(COMPOSITION.lecture, CATALOGUE, COMPOSITION.titre.fr, [1, 2], { graineDe: COMPOSITION.graineDe });
    expect(g.ecarts).toEqual([]);
    const r = await jusquAuRepartiteur(g);
    const mele = await notes(r.get("groove")![0]);
    const [p1, p2, p3, batterie, reste] = await Promise.all(r.get("repartition")!.map(notes));
    expect(mele.length).toBeGreaterThan(500);
    expect([...p1, ...p2, ...reste].sort()).toEqual(mele);
    // Chaque voix sur un son dans sa partie, et rien d'autre ; la troisième partie et la batterie vides.
    expect(new Set(p1.map(canal))).toEqual(new Set([11]));
    expect(new Set(p2.map(canal))).toEqual(new Set([12]));
    expect([p3, batterie]).toEqual([[], []]);
    // LA BATTERIE EST RENDUE AVEC LE RESTE, par le SoundFont, et aucune note des sons n'y reste.
    expect(reste.some((n) => canal(n) === 10)).toBe(true);
    expect(reste.filter((n) => [11, 12].includes(canal(n)))).toEqual([]);
  }, 120_000);
});
