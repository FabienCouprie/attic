// plugins/compositeur-soundhelix.test.ts — Le nœud « Composer à la SoundHelix » : le style vient de
// l'entrée, sinon du réglage ; chaque réglage agit ; la Lecture, le message et la demande au moteur
// partent ensemble ; une voix absente grise ses réglages ; l'anglais parle anglais.
//
// LOT L2 DU 2026-11-29 : le nœud ne lit plus de phrase, et se règle par ses quarante-trois réglages. Le
// graphe et la Lecture sont éprouvés dans `audio/compositeur-*.test.ts` ; la pose de la demande sur le
// canevas, dans `ui/pose-graphe-compose.test.ts`. Ici, le CÂBLAGE du nœud.

import { describe, expect, it } from "vitest";
import type { GrapheACreer, ParametreDef } from "../core/types";
import { fiches } from "./compositeur-soundhelix";
import { nomsDeVoix } from "./compositeur-reglages";
import { STYLES } from "../audio/compositeur-styles";
import { GAMMES } from "../audio/gammes";
// LE NŒUD LIT LE REGISTRE PAR UN `import()` de l'adaptateur, au run : le registre doit être rempli,
// ce que l'import de l'adaptateur ne fait plus depuis que le catalogue se charge par catégories.
import "./catalogue-pret";

const fiche = fiches.find((f) => f.id === "composer-soundhelix")!;

interface Rendu { valeurs: unknown[]; message: string; erreur?: boolean; moteur?: { grapheACreer?: GrapheACreer } }

/** Lance le nœud comme le moteur : l'entrée « Style » et les sons, puis les réglages, leur défaut sinon. */
async function lancer(reglages: Record<string, string> = {}, style?: string, sons: Record<number, unknown> = {}): Promise<Rendu> {
  const tous = { Graine: "7", ...reglages };
  const ctx = {
    entree: (i: number) => (i === 0 ? style : sons[i]),
    paramTexte: (nom: string, defaut: string) => tous[nom as keyof typeof tous] ?? defaut,
    paramNombre: (nom: string, defaut: number) => (tous[nom as keyof typeof tous] !== undefined ? Number(tous[nom as keyof typeof tous]) : defaut),
  };
  return (await fiche.executer(ctx as never)) as Rendu;
}
/** Les réglages qu'un nœud de la demande porte, par sa clé. */
const noeud = (r: Rendu, label: string) => ({ parametres: r.moteur!.grapheACreer!.nodes.find((n) => n.label === label)?.parametres ?? {} });

async function avecLangue<T>(langue: string, f: () => Promise<T>): Promise<T> {
  const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (c: string) => (c === "attic-lang" ? langue : null), setItem: () => {} },
    configurable: true, writable: true,
  });
  try { return await f(); } finally {
    if (avant) Object.defineProperty(globalThis, "localStorage", avant);
    else delete (globalThis as unknown as Record<string, unknown>).localStorage;
  }
}

describe("la fiche", () => {
  it("garde « Son 1 » à « Son 3 » aux rangs 1 à 3, derrière l'entrée « Style »", () => {
    expect(fiche.entrees.map((e) => e.nom)).toEqual(["Style", "Son 1", "Son 2", "Son 3"]);
  });
  it("déclare douze réglages globaux, quatre par voix et trois pièces de batterie, chaque style dans la liste « Style »", () => {
    expect(fiche.parametres).toHaveLength(47);
    // LA GAMME DE LA MÉLODIE suit le « Mode », et offre « Du mode » puis la table entière des gammes.
    const k0 = fiche.parametres.findIndex((p) => p.nom === "Mode");
    expect(fiche.parametres[k0 + 1].nom).toBe("Gamme de la mélodie");
    expect(fiche.parametres[k0 + 1].optionIds).toEqual(["mode", ...GAMMES.map((g) => g.id)]);
    // LES 128 PROGRAMMES DU GENERAL MIDI, puis les cinq préréglages du synthé (décision 7 du plan du synthé,
    // 2026-12-02), puis les trois sons (demande de Fabien du 2026-11-29).
    const instruments = fiche.parametres.find((p) => p.nom === nomsDeVoix("melodie").instrument)?.optionIds ?? [];
    expect(instruments).toHaveLength(1 + 128 + 5 + 3);
    expect(instruments.slice(129)).toEqual(["synthe-lead", "synthe-basse", "synthe-nappe", "synthe-arpege", "synthe-supersaw", "son1", "son2", "son3"]);
    // LES TROIS PIÈCES suivent l'octave de la batterie, et offrent « Du style » puis les treize percussions jouables.
    const k = fiche.parametres.findIndex((p) => p.nom === nomsDeVoix("batterie").octave);
    expect(fiche.parametres.slice(k + 1, k + 4).map((p) => p.nom)).toEqual(["Grosse caisse", "Caisse claire", "Charleston"]);
    expect(fiche.parametres[k + 1].optionIds).toHaveLength(1 + 13);
    expect(fiche.parametres.find((p) => p.nom === "Style")?.optionIds).toEqual(STYLES.map((s) => s.id));
    expect(fiche.parametres.find((p) => p.nom === "Graine")).toMatchObject({ graine: true, defaut: 0 });
  });
  it("UNE VOIX ABSENTE GRISE SES RÉGLAGES, qu'elle le soit par son réglage ou par son style ; l'octave d'une batterie est toujours grise", () => {
    const p = (nom: string) => fiche.parametres.find((x) => x.nom === nom) as ParametreDef;
    const m = nomsDeVoix("melodie"), a = nomsDeVoix("percussions");
    expect(p(m.instrument).inerte!({ parametres: {} })).toBe(false);
    expect(p(m.instrument).inerte!({ parametres: { [m.presence]: "absente" } })).toBe(true);
    // LE TANGO TAIT LES PERCUSSIONS (son arpège joue, discret, depuis la décision F3) : leurs réglages se
    // grisent tant qu'on ne les pose pas.
    expect(p(a.rythme).inerte!({ parametres: { Style: "tango" } })).toBe(true);
    expect(p(a.rythme).inerte!({ parametres: { Style: "tango", [a.presence]: "presente" } })).toBe(false);
    expect(p(nomsDeVoix("batterie").octave).inerte!({ parametres: {} })).toBe(true);
    // LES PIÈCES SE GRISENT AVEC LA BATTERIE : le tango la tait, la techno la pose.
    expect(p("Caisse claire").inerte!({ parametres: { Style: "tango" } })).toBe(true);
    expect(p("Caisse claire").inerte!({ parametres: { Style: "techno" } })).toBe(false);
  });

  it("LES PIÈCES DE LA BATTERIE REJOUENT LEURS LIGNES SUR LE SON CHOISI, en une passe, et les roulements suivent la caisse claire", async () => {
    // Demande de Fabien du 2026-11-29 : choisir le son de chaque pièce, et non le seul kit.
    const { rejouerLesPieces } = await import("../audio/compositeur-dimensions");
    const lignes = "36  v  (0/4)*4\n39  v  -/4,0/4\n42  v  (0/2)*8\n46  v  (-/2,0/2)*4";
    expect(rejouerLesPieces(lignes, { grosseCaisse: 41, caisseClaire: 42, charleston: 56 }))
      .toBe("41  v  (0/4)*4\n42  v  -/4,0/4\n56  v  (0/2)*8\n46  v  (-/2,0/2)*4");
    expect(rejouerLesPieces(lignes, {})).toBe(lignes);
    // LA CLOCHE ET NON LA 38 : les roulements visent la 38 par défaut, et un suivi manquant ne se verrait pas.
    const r = await lancer({ Style: "techno", "Caisse claire": "56" }, "");
    expect(r.valeurs[0]).toMatch(/^batterie\.roulement\.Percussions visées = 56$/m);
    // LE CLAP DE LA TECHNO, sa caisse claire, est rejoué sur la cloche, la 56 ; aucune ligne ne garde la 39.
    expect(r.valeurs[0]).toMatch(/^ {2}56 {2}\S/m);
    expect(r.valeurs[0]).not.toMatch(/^ {2}39 {2}\S/m);
  });
});

describe("le nœud Composer à la SoundHelix", () => {
  it("compose le style par défaut, rend la Lecture et demande le graphe, signé", async () => {
    const r = await lancer();
    expect(r.erreur).toBeUndefined();
    const demande = r.moteur!.grapheACreer!;
    expect(demande.signature).toMatch(/^compose-[0-9a-f]{8}$/);
    expect(demande.nodes[0].nom).toContain("Tango · graine 7");
    expect(r.valeurs[0]).toMatch(/^melodie\.Instrument = 23$/m);
    expect(r.message).toBe(`Tango · graine 7 · 6 voix · ${demande.nodes.length} nœuds, ${demande.edges.length} câbles demandés`);
  });

  it("L'ENTRÉE « STYLE » PASSE AVANT LE RÉGLAGE ; vide, elle laisse lire le réglage ; inconnue, elle est refusée", async () => {
    expect((await lancer({ Style: "tango" }, "techno")).message).toMatch(/^Techno · /);
    expect((await lancer({ Style: "techno" }, "  ")).message).toMatch(/^Techno · /);
    expect((await lancer({}, "TANGO")).message).toMatch(/^Tango · /);
    const inconnu = await lancer({ Style: "techno" }, "zouk");
    expect(inconnu).toMatchObject({ erreur: true, valeurs: [null], message: "« Style » attend le nom d'un style : Tango, Valse, Bossa nova, Marche, Techno, Ballade, Rock, Reggae, Jazz swing, Blues, Funk, Samba, Salsa, Country, Valse musette, Rumba flamenca, Électro-pop, House, Trance, Ambient" });
    expect(inconnu.moteur, "un refus ne demande aucun graphe").toBeUndefined();
  });

  it("CHAQUE RÉGLAGE AGIT sur le graphe demandé", async () => {
    expect(noeud(await lancer({ Tempo: "rapide" }), "harmonie")!.parametres["Tempo"]).toBe(138);
    expect((await lancer({ [nomsDeVoix("melodie").presence]: "absente" })).message).toContain(" · 5 voix · ");
    expect(noeud(await lancer({ [nomsDeVoix("melodie").octave]: "1" }), "melodie")!.parametres["Transposition"]).toBe(24);
    expect(noeud(await lancer({ [nomsDeVoix("basse").instrument]: "33" }), "basse")!.parametres["Instrument"]).toBe(33);
    // LA GAMME DE LA MÉLODIE, posée sur le centre du mode : la, sous le mineur du tango.
    expect(noeud(await lancer({ "Gamme de la mélodie": "blues" }), "melodie")!.parametres).toMatchObject({ Gamme: "blues", Tonique: "9" });
    // LE KIT DE LA BATTERIE, posé sur « Batterie à motifs ».
    expect(noeud(await lancer({ Style: "techno", [nomsDeVoix("batterie").instrument]: "8" }), "batterie")!.parametres["Kit"]).toBe("8");
    expect((await lancer({ Graine: "8" })).moteur!.grapheACreer!.signature).not.toBe((await lancer()).moteur!.grapheACreer!.signature);
  });

  it("UN SON BRANCHÉ JOUE SA VOIX : la demande reprend le câble de « Son k » vers la banque de la voix", async () => {
    const son = new AudioBuffer({ numberOfChannels: 1, length: 4800, sampleRate: 48000 });
    const r = await lancer({ [nomsDeVoix("melodie").instrument]: "son2" }, undefined, { 2: son });
    const d = r.moteur!.grapheACreer!;
    expect(d.reprises).toHaveLength(1);
    expect(d.reprises![0]).toMatchObject({ entreeDuDemandeur: 2, entree: 0 });
    expect(d.nodes[d.reprises![0].target].ficheId).toBe("banque-clavier");
    expect(r.valeurs[0]).toMatch(/^# melodie +melodie-fragments +melodie-harmonie +son 2 +0$/m);
  });

  it("UN SON DEMANDÉ ET NON BRANCHÉ : la voix garde son instrument, et le message le dit", async () => {
    const r = await lancer({ [nomsDeVoix("melodie").instrument]: "son2" });
    expect(r.moteur!.grapheACreer!.reprises).toBeUndefined();
    expect(r.message).toMatch(/ · 1 écart · Son 2 non branché · \d+ nœuds, \d+ câbles demandés$/);
    const en = await avecLangue("en", () => lancer({ [nomsDeVoix("melodie").instrument]: "son2" }));
    expect(en.message).toMatch(/ · 1 deviation · Sound 2 not connected · \d+ nodes, \d+ cables requested$/);
  });

  it("en anglais : le message et la Lecture sont anglais", async () => {
    const r = await avecLangue("en", () => lancer());
    expect(r.moteur!.grapheACreer!.nodes[0].nomEn).toContain("Tango · seed 7");
    expect(r.message).toMatch(/^Tango · seed 7 · 6 voices · \d+ nodes, \d+ cables requested$/);
    expect(r.valeurs[0]).toContain("# ─── Settings set ───");
  });
});
