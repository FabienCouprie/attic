// audio/skytnt/generation.test.ts — Le tirage, l'amorce de composition et la boucle sur un faux pont.
import { describe, expect, it } from "vitest";
import { SIGNATURES } from "../signatures";
import {
  ID_EVENEMENT, IDS_PARAMETRE, PAD_ID, TAILLE_VOCABULAIRE, BOS_ID, EOS_ID, TONALITES,
  type EvenementScore,
} from "./constantes";
import { jetonsVersEvenement, parametresDe } from "./tokeniseur";
import {
  amorceComposition, evenementsAutorises, genererSkyTnt, parametresAutorises, tirerJeton, type PontSkyTnt,
} from "./generation";

const jetonDe = (ev: EvenementScore): number[] => {
  const nom = ev[0] as keyof typeof ID_EVENEMENT;
  const params = parametresDe(nom);
  const j = [ID_EVENEMENT[nom], ...params.map((p, i) => IDS_PARAMETRE[p][Number(ev[1 + i])])];
  while (j.length < 8) j.push(PAD_ID);
  return j;
};

function logitsUniques(jeton: number): Float32Array {
  const l = new Float32Array(TAILLE_VOCABULAIRE);
  l[jeton] = 100;
  return l;
}

describe("le tirage des jetons", () => {
  it("prend le plus probable à top-k 1, quel que soit le tirage", () => {
    const l = new Float32Array([0, 3, 2, 1]);
    expect(tirerJeton(l, [1, 2, 3], 1, 1, 1, () => 0.99)).toBe(1);
  });

  it("n'emploie que les jetons autorisés et suit l'uniforme", () => {
    const l = new Float32Array([100, 4, 3, 2]);
    expect(tirerJeton(l, [1, 2], 1, 2, 1, () => 0)).toBe(1);
    expect(tirerJeton(l, [1, 2], 1, 2, 1, () => 0.99)).toBe(2);
    expect(tirerJeton(l, [2], 1, 2, 1, () => 0.5)).toBe(2);
  });

  it("borne le tirage aux jetons dont la probabilité cumulée tient dans top-p", () => {
    const l = new Float32Array([0, 3, 2, 1]);
    // Sans température, exp(3), exp(2), exp(1) : les deux premiers réunissent 90,8 %.
    expect(tirerJeton(l, [1, 2, 3], 1, 3, 0.9, () => 0.99)).toBe(2);
    expect(tirerJeton(l, [1, 2, 3], 1, 3, 0.9, () => 0)).toBe(1);
  });

  it("liste les événements et paramètres permis", () => {
    expect(evenementsAutorises(false, false)).toEqual([...Object.values(ID_EVENEMENT), EOS_ID]);
    expect(evenementsAutorises(true, true)).not.toContain(ID_EVENEMENT.patch_change);
    expect(evenementsAutorises(true, true)).not.toContain(ID_EVENEMENT.control_change);
    expect(parametresAutorises("note", 3, [0])).toEqual(IDS_PARAMETRE.channel.slice(1));
    expect(parametresAutorises("note", 3, [])).toEqual(IDS_PARAMETRE.channel);
  });
});

describe("l'amorce de composition", () => {
  it("part de BOS, écrit mesure, tonalité, tempo et chaque instrument sur son canal", () => {
    const a = amorceComposition({ instruments: ["0", "32", "48"], batterie: "0", tempo: 120, mesure: "3/4", tonalite: "0:0" });
    expect(a.x[0]).toEqual([BOS_ID, ...new Array(7).fill(PAD_ID)]);
    expect(a.x.map((j) => jetonsVersEvenement(j))).toContainEqual(["time_signature", 0, 0, 0, 2, 1]);
    expect(a.x.map((j) => jetonsVersEvenement(j))).toContainEqual(["key_signature", 0, 0, 0, 7, 0]);
    expect(a.x.map((j) => jetonsVersEvenement(j))).toContainEqual(["set_tempo", 0, 0, 0, 120]);
    expect(a.x.map((j) => jetonsVersEvenement(j))).toEqual(expect.arrayContaining([
      ["patch_change", 0, 0, 1, 0, 0],
      ["patch_change", 0, 0, 2, 1, 32],
      ["patch_change", 0, 0, 3, 2, 48],
      ["patch_change", 0, 0, 4, 9, 0],
    ]));
    expect(a.disablePatchChange).toBe(true);
    expect(a.disableChannels).toEqual([3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]);
  });

  it("saute le canal 10 (index 9) pour les instruments et déduplique les doublons", () => {
    const quinze = Array.from({ length: 15 }, (_, i) => String(i));
    const a = amorceComposition({ instruments: ["40", "40", ...quinze] });
    const patch = a.x.map((j) => jetonsVersEvenement(j)).filter((ev) => ev?.[0] === "patch_change") as number[][];
    expect(patch.map((ev) => ev[4])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]);
    expect(patch[0][5]).toBe(40);
    expect(a.disableChannels).toEqual([9]);
  });

  it("ne contraint rien quand aucun instrument ni kit n'est imposé", () => {
    const a = amorceComposition({ instruments: [], batterie: "-1", tempo: 0, mesure: "auto", tonalite: "auto" });
    expect(a.x).toHaveLength(1);
    expect(a.disablePatchChange).toBe(false);
    expect(a.disableChannels).toEqual([]);
  });

  it("offre les trente armures du modèle, de -7 à +7, et les encode toutes", () => {
    const choix = TONALITES.filter((t) => t.id !== "auto");
    expect(choix).toHaveLength(30);
    expect(new Set(choix.map((t) => `${t.sf}:${t.mi}`)).size).toBe(30);
    for (const t of choix) {
      const a = amorceComposition({ tonalite: `${t.sf}:${t.mi}` });
      expect(a.x.map((j) => jetonsVersEvenement(j))).toContainEqual(["key_signature", 0, 0, 0, t.sf + 7, t.mi]);
    }
  });

  it("encode les trente signatures de la table commune", () => {
    expect(SIGNATURES).toHaveLength(30);
    for (const mesure of SIGNATURES) {
      const [nn, dd] = mesure.split("/").map(Number);
      const a = amorceComposition({ mesure });
      expect(a.x.map((j) => jetonsVersEvenement(j))).toContainEqual(
        ["time_signature", 0, 0, 0, nn - 1, Math.log2(dd) - 1],
      );
    }
  });
});

function pontFactice(jetons: number[]): { pont: PontSkyTnt; journal: { base: number[][][]; token: { hidden?: boolean; jeton?: number }[]; liberes: number[] } } {
  let file = [...jetons];
  const journal = { base: [] as number[][][], token: [] as { hidden?: boolean; jeton?: number }[], liberes: [] as number[] };
  const pont: PontSkyTnt = {
    skytntOuvrir: async () => ({ ok: true, fournisseur: "cpu", paquet: "skytnt-midi", dossier: "x" }),
    skytntDemarrer: async () => ({ ok: true, numero: 9 }),
    skytntBasePas: async (o) => { journal.base.push(o.x); return { ok: true, hidden: new Float32Array(1024) }; },
    skytntTokenPas: async (o) => {
      journal.token.push({ hidden: o.hidden !== undefined, jeton: o.jeton });
      const jeton = file.shift();
      if (jeton === undefined) throw new Error("file de jetons vide");
      return { ok: true, logits: logitsUniques(jeton) };
    },
    skytntLiberer: async (o) => { journal.liberes.push(o.numero); return { ok: true }; },
  };
  return { pont, journal };
}

describe("la boucle de génération SkyTNT", () => {
  it("écrit un événement note puis s'arrête sur EOS, en repassant l'événement au graphe de base", async () => {
    const note = jetonDe(["note", 0, 0, 1, 0, 60, 80, 16]);
    const { pont, journal } = pontFactice([...note, EOS_ID]);
    const amorce = [[BOS_ID, ...new Array(7).fill(PAD_ID)]];
    const r = await genererSkyTnt(pont, {
      amorce, maxEvenements: 4, temperature: 1, topK: 1, topP: 1, aleatoire: () => 0.5,
    });
    expect(r.generes).toBe(1);
    expect(r.termine).toBe(true);
    expect(r.sequence).toEqual([amorce[0], note]);
    expect(journal.base).toEqual([amorce, [note]]);
    expect(journal.token[0]).toEqual({ hidden: true, jeton: undefined });
    expect(journal.token[1]).toEqual({ hidden: false, jeton: ID_EVENEMENT.note });
    for (let i = 2; i <= 7; i++) expect(journal.token[i].jeton).toBe(note[i - 1]);
    expect(journal.token[8]).toEqual({ hidden: true, jeton: undefined });
    expect(journal.liberes).toEqual([9]);
  });

  it("s'arrête au nombre d'événements demandé sans avancer une dernière fois", async () => {
    const note = jetonDe(["note", 0, 0, 1, 0, 60, 80, 16]);
    const { pont, journal } = pontFactice([...note, ...note]);
    const r = await genererSkyTnt(pont, {
      amorce: [[BOS_ID, ...new Array(7).fill(PAD_ID)]], maxEvenements: 2,
      temperature: 1, topK: 1, topP: 1, aleatoire: () => 0.5,
    });
    expect(r.generes).toBe(2);
    expect(r.termine).toBe(false);
    expect(journal.base).toHaveLength(2);
    expect(journal.liberes).toEqual([9]);
  });
});
