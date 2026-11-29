// plugins/compositeur-soundhelix.test.ts — Le nœud « Composer à la SoundHelix » : la phrase vient de
// l'entrée, sinon du réglage ; la Lecture, le message et la demande au moteur partent ensemble ; une
// faute de grille arrête tout et dit sa ligne ; l'anglais parle anglais.
//
// La lecture, le graphe et la Lecture écrite sont éprouvés dans `audio/compositeur-*.test.ts` ; la pose
// de la demande sur le canevas, dans `ui/pose-graphe-compose.test.ts`. Ici, le CÂBLAGE du nœud.

import { describe, expect, it } from "vitest";
import type { GrapheACreer } from "../core/types";
import { PHRASE_PAR_DEFAUT, PHRASE_PAR_DEFAUT_EN, fiches } from "./compositeur-soundhelix";
// LE NŒUD LIT LE REGISTRE PAR UN `import()` de l'adaptateur, au run : le registre doit être rempli,
// ce que l'import de l'adaptateur ne fait plus depuis que le catalogue se charge par catégories.
import "./catalogue-pret";

const fiche = fiches.find((f) => f.id === "composer-soundhelix")!;

interface Rendu { valeurs: unknown[]; message: string; erreur?: boolean; moteur?: { grapheACreer?: GrapheACreer } }

/** Lance le nœud comme le moteur : l'entrée 0 et les sons, puis les réglages, leur défaut sinon. */
async function lancer(reglages: Record<string, string> = {}, entree?: string, sons: Record<number, unknown> = {}): Promise<Rendu> {
  const ctx = {
    entree: (i: number) => (i === 0 ? entree : sons[i]),
    paramTexte: (nom: string, defaut: string) => reglages[nom] ?? defaut,
  };
  return (await fiche.executer(ctx as never)) as Rendu;
}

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

describe("le nœud Composer à la SoundHelix", () => {
  it("lit sa phrase par défaut, rend la Lecture et demande le graphe, signé", async () => {
    const r = await lancer();
    expect(r.erreur).toBeUndefined();
    const demande = r.moteur!.grapheACreer!;
    expect(demande.signature).toMatch(/^grille-[0-9a-f]{8}$/);
    expect(demande.nodes[0].nom).toContain(PHRASE_PAR_DEFAUT);
    expect(r.valeurs[0]).toMatch(/^en sol mineur => tonalite=7 ; mode=mineur$/m);
    expect(r.valeurs[0]).toMatch(/^violon => melodie\.Instrument=40$/m);
    expect(r.message).toMatch(new RegExp(`^\\d+ mots lus · \\d+ remplacés · ${demande.nodes.length} nœuds, ${demande.edges.length} câbles demandés$`));
  });

  it("L'ENTRÉE PASSE AVANT LE RÉGLAGE, et un texte vide sur l'entrée laisse lire le réglage", async () => {
    const branchee = await lancer({ Prompt: "une marche" }, "une valse");
    expect(branchee.moteur!.grapheACreer!.nodes[0].nom).toContain("« une valse »");
    const vide = await lancer({ Prompt: "une marche" }, "  ");
    expect(vide.moteur!.grapheACreer!.nodes[0].nom).toContain("« une marche »");
  });

  it("la même phrase redonne la même signature ; une autre grille, une autre", async () => {
    const a = (await lancer({}, "une valse")).moteur!.grapheACreer!.signature;
    expect((await lancer({}, "une valse")).moteur!.grapheACreer!.signature).toBe(a);
    const grille = "[voix]\nmelodie | la mélodie => voix=melodie\n[toujours]\n=> ensemble=melodie ; melodie.genre=melodie\nvalse => harmonie.Temps par mesure=3";
    expect((await lancer({ Grille: grille }, "une valse")).moteur!.grapheACreer!.signature).not.toBe(a);
  });

  it("UNE FAUTE DE GRILLE ARRÊTE LE NŒUD, dit sa ligne, et ne demande aucun graphe", async () => {
    const r = await lancer({ Grille: "[tempo]\nlent => harmonie.Tempo=72\nrapide harmonie.Tempo=150" });
    expect(r).toEqual({ valeurs: [null], erreur: true, message: "ligne 3 : il manque « => » entre les mots et les réglages" });
  });

  it("UN SON BRANCHÉ JOUE SA VOIX : la demande reprend le câble de « Son k » vers la banque de la voix", async () => {
    const son = new AudioBuffer({ numberOfChannels: 1, length: 4800, sampleRate: 48000 });
    const r = await lancer({}, "une valse, la mélodie au son 2", { 2: son });
    const d = r.moteur!.grapheACreer!;
    expect(d.reprises).toHaveLength(1);
    expect(d.reprises![0]).toMatchObject({ entreeDuDemandeur: 2, entree: 0 });
    expect(d.nodes[d.reprises![0].target].ficheId).toBe("banque-clavier");
    expect(r.message).not.toContain("non branché");
    expect(r.valeurs[0]).toMatch(/^# melodie +melodie +melodie-harmonie +son 2 +0$/m);
  });

  it("UN SON DEMANDÉ ET NON BRANCHÉ : la voix garde son instrument, et le message le dit", async () => {
    const r = await lancer({}, "une valse, la mélodie au son 2");
    expect(r.moteur!.grapheACreer!.reprises).toBeUndefined();
    expect(r.message).toMatch(/ · 1 écart · Son 2 non branché · \d+ nœuds, \d+ câbles demandés$/);
    const en = await avecLangue("en", () => lancer({}, "a waltz, the melody on sound 2"));
    expect(en.message).toMatch(/ · 1 deviation · Sound 2 not connected · \d+ nodes, \d+ cables requested$/);
  });

  it("en anglais : la phrase par défaut, le message et la Lecture sont anglais", async () => {
    const r = await avecLangue("en", () => lancer());
    expect(r.moteur!.grapheACreer!.nodes[0].nomEn).toContain(PHRASE_PAR_DEFAUT_EN);
    expect(r.message).toMatch(/^\d+ words read · \d+ replaced · \d+ nodes, \d+ cables requested$/);
    expect(r.valeurs[0]).toContain("# ─── Words read ───");
    const faute = await avecLangue("en", () => lancer({ Grille: "lent harmonie.Tempo=72" }));
    expect(faute.message).toBe("line 1: « => » is missing between the words and the settings");
  });
});
