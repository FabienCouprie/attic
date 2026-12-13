// audio/csound-reprise.test.ts — Ce que `rendreCsd` rapporte d'un rendu repris.
//
// Relevé le 2026-12-08, en réparant la fin de rendu : une tentative perdue gardait ses messages, et
// la reprise imprimait tout une seconde fois. Le rapport du nœud « Csound » et la sortie « Messages »
// de « Particules » montraient alors chaque ligne en double, de part et d'autre de la trace
// « (tentative 1 perdue : …) », et c'est ce qui faisait lire chaque note deux fois à l'épreuve des
// p-fields de `tests-e2e/csound-relit.spec.ts`, une passe sur trois. Le rapport s'arrêtant à quarante
// lignes (`messagesUtiles`), la tentative perdue pouvait même en chasser celle qui a été retenue.
//
// LE MOTEUR EST REMPLACÉ par un faux qui perd les tentatives qu'on lui dit de perdre : une sortie de
// quatre-vingts octets pour quatre cents attendus, ce que `rendreCsd` reconnaît au compte. Le vrai
// moteur ne perd plus assez souvent pour qu'une épreuve l'attende (aucune perte sur six cents rendus,
// le 2026-12-08). L'ordre des messages, lui, a été mesuré dans le vrai moteur le 2026-12-13 : sur cent
// cinquante rendus, aucun message n'est arrivé après le `reset()` de sa tentative, et c'est ce qui
// permet de couper entre deux tentatives à cet endroit-là.
import { beforeEach, describe, expect, it, vi } from "vitest";

const TRAMES = 100;
const etat = {
  /** Ce que fait chaque tentative, dans l'ordre : `true` la perd. */
  pertes: [] as boolean[],
  tentative: 0,
  ecouteurs: [] as ((m: string) => void)[],
};
const dire = (m: string) => { for (const f of etat.ecouteurs) f(m); };

vi.mock("@csound/browser", () => ({
  Csound: async () => ({
    on: (evenement: string, f: (m: string) => void) => { if (evenement === "message") etat.ecouteurs.push(f); },
    removeListener: (_: string, f: (m: string) => void) => { etat.ecouteurs = etat.ecouteurs.filter((g) => g !== f); },
    fs: {
      writeFile: async () => undefined,
      readFile: async () => (etat.pertes[etat.tentative - 1]
        ? new Uint8Array(80)
        : new Uint8Array(Float32Array.from({ length: TRAMES }, () => 0.5).buffer)),
    },
    compileCsdText: async () => { etat.tentative++; dire(`orchestre compilé, tentative ${etat.tentative}`); return 0; },
    start: async () => 0,
    // Un tampon calculé, une note imprimée, puis la fin de la partition.
    performBuffer: (() => {
      let appel = 0;
      return async () => {
        appel++;
        if (appel % 2 === 1) { dire(`NOTE lue à la tentative ${etat.tentative}`); return 0; }
        return 1;
      };
    })(),
    getSr: async () => (await import("./csound")).FREQUENCE_ECH(),
    getNchnls: async () => 1,
    getCurrentTimeSamples: async () => BigInt(TRAMES),
    cleanup: async () => undefined,
    reset: async () => undefined,
  }),
}));
// `obtenirCsound` en crée un pour l'instance, que le faux moteur n'utilise pas.
vi.stubGlobal("AudioContext", class {});

const { construireCsd, rendreCsd } = await import("./csound");
const CSD = construireCsd({ orchestre: 'instr 1\n  prints "NOTE"\n  out oscili:a(0.5, 440)\nendin', partition: "i1 0 0.1\ne" });

/** Rend le CSD d'essai, les tentatives perdues désignées par leur numéro. */
async function rendre(...perdues: number[]) {
  etat.tentative = 0;
  etat.pertes = Array.from({ length: 5 }, (_, i) => perdues.includes(i + 1));
  return rendreCsd(CSD);
}

beforeEach(() => {
  // La trace d'une perte part aussi dans la console : elle n'a rien à faire dans la sortie des cas.
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("un rendu repris", () => {
  it("SANS PERTE, les messages sont ceux de l'unique tentative", async () => {
    const r = await rendre();
    expect(r.erreur).toBeNull();
    expect(r.messages).toEqual(["orchestre compilé, tentative 1", "NOTE lue à la tentative 1"]);
  });

  it("NE RAPPORTE QUE LA TENTATIVE RETENUE, précédée de la trace de celle qui s'est perdue", async () => {
    const r = await rendre(1);
    expect(r.erreur).toBeNull();
    expect(r.audio?.length).toBe(TRAMES);
    expect(r.messages).toEqual([
      "(tentative 1 perdue : 80 octets écrits sur 400)",
      "orchestre compilé, tentative 2",
      "NOTE lue à la tentative 2",
    ]);
  });

  it("garde la trace de CHAQUE perte, dans l'ordre, et rien de leurs messages", async () => {
    const r = await rendre(1, 2);
    expect(r.erreur).toBeNull();
    expect(r.messages).toEqual([
      "(tentative 1 perdue : 80 octets écrits sur 400)",
      "(tentative 2 perdue : 80 octets écrits sur 400)",
      "orchestre compilé, tentative 3",
      "NOTE lue à la tentative 3",
    ]);
  });

  it("CINQ PERTES : l'échec dit la dernière tentative, et les cinq traces", async () => {
    const r = await rendre(1, 2, 3, 4, 5);
    expect(r.audio).toBeNull();
    expect(r.erreur).toBe("la sortie est incomplète : 80 octets lus pour 400 calculés");
    expect(r.messages.filter((m) => m.startsWith("(tentative "))).toHaveLength(5);
    expect(r.messages.filter((m) => m.startsWith("NOTE"))).toEqual(["NOTE lue à la tentative 5"]);
  });
});
