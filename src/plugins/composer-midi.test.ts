// plugins/composer-midi.test.ts — « Composer un MIDI », par son exécuteur, sur un faux pont de bureau.
//
// LE MODÈLE EST REMPLACÉ PAR UN FAUX PONT qui rend le vocabulaire du paquet, un tokeniseur fait main et
// des logits qui écrivent la grammaire REMI. Ce qui est éprouvé ici est ce que le nœud ajoute à la
// boucle : la lecture des réglages, le chemin par le pont, le tempo exact dans le fichier, la mémoire
// rendue quoi qu'il arrive, l'arrêt entre deux pas, et les échecs dits plutôt que levés.
import { afterEach, describe, expect, it } from "vitest";
import { parseMidi } from "midi-file";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { VOCABULAIRE_TEXT2MIDI_ESSAI as NOMS } from "../audio/text2midi-essai";
import { ErreurAnnulation, estAnnulation } from "../core/annulation";
import { styleDEssai } from "../audio/valeurs-essai";
import { fiches, lireChamps } from "./composer-midi";

const fiche = fiches[0] as unknown as FicheLancable;
const famille = (n: string) => n.slice(0, n.indexOf("_"));

/* ---------- Un tokeniseur SentencePiece minimal, en protobuf écrit à la main ---------- */
const varint = (n: number): number[] => {
  const r: number[] = [];
  for (; n >= 128; n = Math.floor(n / 128)) r.push((n % 128) | 128);
  return [...r, n];
};
const champOctets = (numero: number, o: number[]): number[] => [...varint(numero * 8 + 2), ...varint(o.length), ...o];
const champNombre = (numero: number, n: number): number[] => [...varint(numero * 8), ...varint(n)];
const champFlottant = (numero: number, x: number): number[] => {
  const o = new Uint8Array(4);
  new DataView(o.buffer).setFloat32(0, x, true);
  return [...varint(numero * 8 + 5), ...o];
};
const piece = (texte: string, score: number, type = 1): number[] =>
  champOctets(1, [...champOctets(1, [...new TextEncoder().encode(texte)]), ...champFlottant(2, score), ...champNombre(3, type)]);
/** `<pad>` 0, `</s>` 1, `<unk>` 2, `▁` 3, `▁a` 4. */
const SPIECE = Uint8Array.from([
  ...piece("<pad>", 0, 3), ...piece("</s>", 0, 3), ...piece("<unk>", 0, 2), ...piece("▁", -2), ...piece("▁a", -1),
  ...champOctets(2, champNombre(3, 1)), ...champOctets(3, []),
]);

/** Un modèle qui écrit la grammaire REMI : instrument, hauteur, vélocité, durée, puis une attaque plus loin. */
function logitsDe(jetons: readonly number[]): Float32Array {
  const dernier = NOMS[jetons[jetons.length - 1]];
  const f = famille(dernier);
  const penchants: Record<string, number> = f === "Program" ? { Pitch_60: 8, Pitch_61: 9 }
    : f === "Pitch" ? { Velocity_63: 9 }
      : f === "Velocity" ? { "Duration_1.0.4": 9 }
        : { Program_0: 6, Program_40: 8, Position_12: 4, Position_24: 4, Bar_None: 3 };
  const l = new Float32Array(NOMS.length);
  for (const [n, v] of Object.entries(penchants)) l[NOMS.indexOf(n)] = v;
  return l;
}

interface Journal { ouvert: unknown[]; ids: number[][]; pas: number; liberes: number[] }

function poserPont(o: { refusOuvrir?: string; refusPas?: number; surPas?: (n: number) => void } = {}): Journal {
  const journal: Journal = { ouvert: [], ids: [], pas: 0, liberes: [] };
  (globalThis as any).window = {
    api: {
      text2midiOuvrir: async (options: unknown) => {
        journal.ouvert.push(options);
        return o.refusOuvrir
          ? { ok: false, erreur: o.refusOuvrir }
          : { ok: true, jetons: NOMS, spiece: SPIECE, fournisseur: "dml", paquet: "text2midi-v2" };
      },
      text2midiEncoder: async (options: { ids: number[] }) => { journal.ids.push(options.ids); return { ok: true, numero: 7 }; },
      text2midiPas: async (options: { numero: number; jetons: number[] }) => {
        journal.pas++;
        o.surPas?.(journal.pas);
        if (o.refusPas === journal.pas) return { ok: false, erreur: "la carte a refusé" };
        expect(options.numero).toBe(7);
        return { ok: true, logits: logitsDe(options.jetons) };
      },
      text2midiLiberer: async (options: { numero: number }) => { journal.liberes.push(options.numero); return { ok: true }; },
    },
  };
  return journal;
}
afterEach(() => { delete (globalThis as any).window; });

const IMPOSE = { Prompt: "a", Tempo: 90, Mesure: "3/4", "Instrument 1": "0", Gamme: "majeur", Tonique: "0", Longueur: 200, Graine: 5 };

async function evenementsDe(fichier: File) {
  const midi = parseMidi(new Uint8Array(await fichier.arrayBuffer()));
  return midi.tracks.map((t) => t);
}

describe("Composer un MIDI", () => {
  it("demande l'application de bureau, sans lever", async () => {
    const r = await lancerFiche(fiche, IMPOSE, { entrees: [null] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("application de bureau");
  });

  it("compose sous les champs, écrit le tempo demandé et rend la mémoire de l'encodeur", async () => {
    const journal = poserPont();
    const r = await lancerFiche(fiche, IMPOSE, { entrees: [null] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(false);
    expect(journal.ouvert).toEqual([{ precision: "fp32", calcul: "auto" }]);
    expect(journal.ids).toEqual([[4, 1]]);
    expect(journal.liberes).toEqual([7]);
    // Le début imposé ne coûte aucun pas : Bar, TimeSig, Position_0 et Tempo sont écrits sans le modèle.
    expect(journal.pas).toBe(196);

    const fichier = r.valeurs[0] as File;
    expect(fichier.type).toBe("audio/midi");
    const [conducteur, ...pistes] = await evenementsDe(fichier);
    expect(conducteur.filter((e) => e.type === "setTempo").map((e) => "microsecondsPerBeat" in e && e.microsecondsPerBeat)).toEqual([666667]);
    expect(conducteur.filter((e) => e.type === "timeSignature").map((e) => "numerator" in e && [e.numerator, e.denominator])).toEqual([[3, 4]]);
    // Le piano seul, et le do majeur seul : `Program_40` et `Pitch_61`, que le modèle préfère, sont refusés.
    expect(pistes).toHaveLength(1);
    expect(pistes[0].filter((e) => e.type === "programChange").map((e) => "programNumber" in e && e.programNumber)).toEqual([0]);
    const hauteurs = pistes[0].flatMap((e) => (e.type === "noteOn" && "noteNumber" in e ? [e.noteNumber] : []));
    expect(hauteurs.length).toBeGreaterThan(10);
    expect(hauteurs.every((h) => [0, 2, 4, 5, 7, 9, 11].includes(h % 12))).toBe(true);
    expect(r.message).toMatch(/^text2midi-v2 · dml · 200 jetons · \d+ notes · 1 pistes · 90 BPM · 3\/4 · graine 5 · \d+ s$/);
  });

  it("suit le style branché sur l'entrée « Style », au poids réglé, et le dit", async () => {
    // Le faux modèle préfère le do, que la polyphonie lui refuse dans une même attaque : il jette alors
    // ses notes sur tout le clavier. Le style des chorals d'essai, octave comprise, les tient dans leur
    // registre. À poids nul, ou sur une entrée qui n'est pas un style, rien ne change, à l'octet.
    poserPont();
    const hauteursDe = async (r: Awaited<ReturnType<typeof lancerFiche>>) => {
      const [, ...pistes] = await evenementsDe(r.valeurs[0] as File);
      return pistes.flatMap((p) => p.flatMap((e) => (e.type === "noteOn" && "noteNumber" in e ? [e.noteNumber] : [])));
    };
    const octets = async (r: Awaited<ReturnType<typeof lancerFiche>>) => [...new Uint8Array(await (r.valeurs[0] as File).arrayBuffer())];
    const style = styleDEssai();
    const seul = await lancerFiche(fiche, IMPOSE, { entrees: [null] });
    const suivi = await lancerFiche(fiche, { ...IMPOSE, "Poids du style": 2 }, { entrees: [null, style] });
    expect(suivi.erreurRendue).toBe(false);
    expect(suivi.message).toMatch(/ · graine 5 · style 2 · \d+ s$/);
    const etendue = (hs: number[]) => Math.max(...hs) - Math.min(...hs);
    // Relevé à la graine 5 : de 21 à 101 seul, de 50 à 81 sous le style, le registre des chorals.
    expect(etendue(await hauteursDe(seul))).toBeGreaterThan(60);
    expect(etendue(await hauteursDe(suivi))).toBeLessThan(40);
    const nul = await lancerFiche(fiche, { ...IMPOSE, "Poids du style": 0 }, { entrees: [null, style] });
    const pasUnStyle = await lancerFiche(fiche, { ...IMPOSE, "Poids du style": 2 }, { entrees: [null, "a"] });
    for (const r of [nul, pasUnStyle]) {
      expect(r.message).not.toContain("style");
      expect(await octets(r)).toEqual(await octets(seul));
    }
  });

  it("prend le prompt de l'entrée quand elle est branchée", async () => {
    const journal = poserPont();
    await lancerFiche(fiche, { ...IMPOSE, Prompt: "zzz" }, { entrees: ["a"] });
    expect(journal.ids).toEqual([[4, 1]]);
  });

  it("ouvre le paquet de la précision choisie, avec le calcul réglé", async () => {
    const journal = poserPont();
    await lancerFiche(fiche, { ...IMPOSE, Précision: "fp16", Calcul: "carte", Longueur: 100 }, { entrees: [null] });
    expect(journal.ouvert).toEqual([{ precision: "fp16", calcul: "carte" }]);
  });

  it("dit le refus du pont, sans lever", async () => {
    poserPont({ refusOuvrir: "La précision float16 ne se calcule que sur la carte graphique." });
    const r = await lancerFiche(fiche, IMPOSE, { entrees: [null] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("float16");
  });

  it("rend la mémoire de l'encodeur même quand un pas échoue", async () => {
    const journal = poserPont({ refusPas: 20 });
    const r = await lancerFiche(fiche, IMPOSE, { entrees: [null] });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toBe("la carte a refusé");
    expect(journal.liberes).toEqual([7]);
  });

  /** Un contexte à la main, pour poser le signal et le canal de progression du moteur. */
  const contexte = (signal: AbortSignal, onProgress: (texte: string) => void) => ({
    entree: () => null,
    paramTexte: (nom: string, defaut: string) => String((IMPOSE as Record<string, unknown>)[nom] ?? defaut),
    paramNombre: (nom: string, defaut: number) => Number((IMPOSE as Record<string, unknown>)[nom] ?? defaut),
    onProgress,
    signal,
  });
  const executer = fiche.executer as (c: unknown) => Promise<unknown>;

  it("s'arrête entre deux pas quand l'exécution est annulée, et l'annulation remonte au moteur", async () => {
    const arret = new AbortController();
    const journal = poserPont({ surPas: (n) => { if (n === 5) arret.abort(); } });
    const levee = await executer(contexte(arret.signal, () => {})).then(() => null, (e: unknown) => e);
    expect(estAnnulation(levee)).toBe(true);
    expect(journal.pas).toBe(5);
    expect(journal.liberes).toEqual([7]);
  });

  it("laisse remonter l'annulation qu'`onProgress` lève, sans la changer en erreur de nœud", async () => {
    // Le moteur lève dans `onProgress` une fois le run annulé : ici, dès la première progression de
    // la boucle, donc sous le `try` du nœud.
    const journal = poserPont();
    const annulerALaBoucle = (texte: string) => { if (texte.startsWith("Composition")) throw new ErreurAnnulation(); };
    const levee = await executer(contexte(new AbortController().signal, annulerALaBoucle)).then(() => null, (e: unknown) => e);
    expect(estAnnulation(levee)).toBe(true);
    expect(journal.pas).toBeGreaterThan(0);
    expect(journal.pas).toBeLessThan(20);
    expect(journal.liberes).toEqual([7]);
  });
});

describe("les champs lus des réglages", () => {
  // Les deux lectures seules : `lireChamps` ne touche à rien d'autre du contexte.
  const lecteur = (r: Record<string, string | number>) => ({
    paramTexte: (nom: string, defaut: string) => String(r[nom] ?? defaut),
    paramNombre: (nom: string, defaut: number) => Number(r[nom] ?? defaut),
  }) as never;

  it("laisse tout au modèle par défaut, la batterie permise et la polyphonie bornée à quatre", () => {
    expect(lireChamps(lecteur({}))).toEqual({
      instruments: null, batterie: true, mesure: null, tempo: 0, classes: null, polyphonie: 4, finPermise: false,
    });
  });

  it("garde chaque instrument une fois, et pose la gamme sur la tonique", () => {
    const c = lireChamps(lecteur({ "Instrument 1": "33", "Instrument 3": "33", "Instrument 4": "0", Gamme: "majeur", Tonique: "2" }));
    expect(c.instruments).toEqual([33, 0]);
    expect([...(c.classes ?? [])].sort((a, b) => a - b)).toEqual([1, 2, 4, 6, 7, 9, 11]);
  });

  it("ignore une mesure que le modèle ne sait pas écrire", () => {
    expect(lireChamps(lecteur({ Mesure: "7/8" })).mesure).toBe(null);
    expect(lireChamps(lecteur({ Mesure: "6/8" })).mesure).toBe("6/8");
  });
});

describe("la tonique", () => {
  const tonique = fiche.parametres.find((p) => p.nom === "Tonique")!;
  it("est inerte quand la gamme est laissée au modèle, en toute langue enregistrée", () => {
    expect(tonique.inerte?.({ parametres: {} })).toBe(true);
    expect(tonique.inerte?.({ parametres: { Gamme: "modele" } })).toBe(true);
    expect(tonique.inerte?.({ parametres: { Gamme: "Model's choice" } })).toBe(true);
    expect(tonique.inerte?.({ parametres: { Gamme: "majeur" } })).toBe(false);
  });
});
