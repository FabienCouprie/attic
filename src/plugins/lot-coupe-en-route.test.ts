// plugins/lot-coupe-en-route.test.ts — Un lot que la personne règle, quitte ou arrête pendant qu'il tourne.
//
// RELEVÉ PAR LA REVUE DU 2026-12-24, sur un lot mené par le vrai moteur :
//   - RÉGLER UN NŒUD PENDANT LE LOT SAUTAIT UN FICHIER. La remise à zéro abat la passe, et le pilote passait
//     au fichier suivant : il manquait un résultat, sans une ligne au journal. Une boucle par voix comptait de
//     même la passe coupée comme faite, et rendait un ensemble auquel une voix manquait ;
//   - OUVRIR UN AUTRE PROJET N'ARRÊTAIT PAS LE LOT. Les passes restantes exécutaient le projet ouvert.
//
// CE QUI DOIT ÊTRE TENU : une remise à zéro arrête la passe et non le lot (P6). Le fichier coupé se rejoue, une
// fois les gestes finis, et chaque fin n'écrit qu'un résultat par fichier. Un graphe abandonné arrête le lot.
//
// LE MOTEUR ET LE CATALOGUE SONT CEUX DE L'APPLICATION, le disque est celui de `disque-essai.ts`. Les gestes se
// jouent à l'instant d'un événement du moteur, qui les dit de façon synchrone : le cas ne dépend d'aucune horloge.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { registre } from "../audio/adaptateur";
import { sequenceDepuisMidiParPiste } from "../audio/corpus-midi";
import { bufferVersWavBlob } from "../audio/io";
import { lireMidi } from "../audio/midi";
import { descendants } from "../core/graphe";
import type { AreteG, NoeudG } from "../core/meta";
import type { EvenementDuMoteur } from "../core/protocole-moteur";
import { valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { toutesLesFiches } from "./catalogue-pret";
import { disque, ENTREE, SORTIE, type Disque } from "./disque-essai";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

/** Un fichier MIDI : une piste par voix, des noires à 120. */
function midi(...voix: number[][]): Uint8Array {
  const pistes = voix.map((notes, canal) => [
    ...notes.flatMap((noteNumber) => [
      { deltaTime: 0, type: "noteOn", channel: canal, noteNumber, velocity: 100 },
      { deltaTime: 480, type: "noteOff", channel: canal, noteNumber, velocity: 0 },
    ]),
    { deltaTime: 0, type: "endOfTrack" },
  ]);
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: pistes.length, ticksPerBeat: 480 }, tracks: pistes } as never));
}
/** Un son de cette durée, en secondes. */
async function son(duree: number): Promise<Uint8Array> {
  const b = new AudioBuffer({ numberOfChannels: 1, length: Math.round(duree * 44100), sampleRate: 44100 });
  b.getChannelData(0).fill(0.25);
  return new Uint8Array(await bufferVersWavBlob(b).arrayBuffer());
}
const hauteurs = async (octets: Uint8Array) => {
  const { notes } = await lireMidi(new File([octets as BlobPart], "x.mid"));
  return notes.sort((a, b) => a.debut - b.debut || a.note - b.note).map((n) => n.note);
};
const parVoix = (octets: Uint8Array) => {
  const { notes } = sequenceDepuisMidiParPiste(octets).sequence;
  return [...new Set(notes.map((n) => n.voix ?? 0))].sort((a, b) => a - b).map((v) => notes.filter((n) => (n.voix ?? 0) === v).map((n) => n.note));
};
const dureeWav = (o: Uint8Array) => {
  const vue = new DataView(o.buffer, o.byteOffset, o.byteLength);
  let p = 12;
  while (String.fromCharCode(...o.slice(p, p + 4)) !== "data") p += 8 + vue.getUint32(p + 4, true);
  return vue.getUint32(p + 4, true) / vue.getUint32(28, true);
};

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
const relier = (noeuds: NoeudG[], cables: string[]): AreteG[] => cables.map((c) => {
  const [source, target] = c.split(" > ");
  const ports = (id: string, sens: "entrees" | "sorties") =>
    (toutesLesFiches.find((f) => f.id === noeuds.find((x) => x.id === id)!.data.ficheId)![sens] as { type: string }[]).map((p) => p.type);
  const [s, e] = [ports(source, "sorties"), ports(target, "entrees")];
  const type = s.find((t) => e.includes(t));
  expect(type, `aucun type commun : ${c}`).toBeTruthy();
  return { id: c, source, target, sourceHandle: `out:${s.indexOf(type!)}`, targetHandle: `in:${e.indexOf(type!)}` };
});
const deMidi = () => n("d", "boucle-collection-midi-debut", { Dossier: ENTREE });
const monter = (demiTons: number) => n("t", "transposeur-quantiseur-midi", { Transposition: demiTons });
const fin = (id: string, r = {}) => n(id, "boucle-collection-midi-fin", { "Dossier sortie": SORTIE, ...r });
const TROIS = { [`${ENTREE}\\a.mid`]: midi([60]), [`${ENTREE}\\b.mid`]: midi([64]), [`${ENTREE}\\c.mid`]: midi([67]) };

type Evenement = EvenementDuMoteur<unknown>;
/** Les gestes de la personne, tels que l'interface les envoie au moteur. */
interface Gestes {
  /** Changer un réglage : l'aval remis à zéro, puis le nœud (`hooks/useRelanceApresReglage.ts`). */
  regler: (id: string, nom: string, valeur: unknown) => void;
  supprimer: (id: string) => void;
  /** Ouvrir un autre projet à la place de celui-ci. */
  ouvrir: (noeuds: NoeudG[], cables: string[]) => void;
  arreter: () => void;
  lancer: (cible?: string) => Promise<void>;
}

/** Mène un graphe, et joue `geste` à chaque événement du moteur, avec le numéro de la passe en cours. `avant` reçoit les gestes avant le départ. */
async function mener(noeuds: NoeudG[], cables: string[], d: Disque, geste: (e: Evenement, passe: number, g: Gestes) => void, avant: (g: Gestes) => void = () => {}) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  (window as { api?: unknown }).api = d.api;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  const graphe = { noeuds: structuredClone(noeuds), aretes: relier(noeuds, cables), metas: [] };
  const passes: { ordre: readonly string[]; raison?: string }[] = [];
  const rendus = new Map<string, { valeurs?: readonly unknown[]; message?: string }>();
  const suite: Evenement[] = [];
  const horsLigne = new OfflineAudioContext(1, 1, 44100);
  const m = creerMoteur({
    questions: {
      graphe: () => structuredClone(graphe) as never, priorite: () => null,
      noeudVisible: (id) => graphe.noeuds.find((x) => x.id === id) as never, noeudsVisibles: () => graphe.noeuds as never,
      economieMemoire: () => true, demande: () => ({ t: (c: string) => c, repertoire: "" }),
    },
    recepteur: (e) => {
      suite.push(e);
      if (e.genre === "passeCommencee") passes.push({ ordre: e.ordre });
      if (e.genre === "passeTerminee" && passes.length > 0) passes[passes.length - 1].raison = e.raison;
      if (e.genre === "bilan") for (const [id, r] of e.rendus) rendus.set(id, r);
      geste(e, passes.length, gestes);
    },
    audio: async () => horsLigne as never, canoniser: valeurCanoniqueChoix,
  });
  const gestes: Gestes = {
    regler: (id, nom, valeur) => {
      graphe.noeuds.find((x) => x.id === id)!.data.parametres![nom] = valeur as never;
      m.envoyer({ genre: "regler", id });
      m.envoyer({ genre: "remettreAZero", ids: [...descendants(id, graphe.aretes)] });
      m.envoyer({ genre: "remettreAZero", ids: [id] });
    },
    supprimer: (id) => {
      m.envoyer({ genre: "remettreAZero", ids: [id, ...descendants(id, graphe.aretes)] });
      graphe.noeuds = graphe.noeuds.filter((x) => x.id !== id);
      graphe.aretes = graphe.aretes.filter((a) => a.source !== id && a.target !== id);
    },
    ouvrir: (autres, leursCables) => {
      graphe.noeuds = structuredClone(autres);
      graphe.aretes = relier(autres, leursCables);
      m.envoyer({ genre: "oublier", ids: "tout", grapheAbandonne: true });
    },
    arreter: () => { m.envoyer({ genre: "arreter" }); },
    lancer: (cible) => m.envoyer({ genre: "lancer", ...(cible ? { cible } : {}) }),
  };
  avant(gestes);
  await gestes.lancer();
  return {
    passes, suite, gestes, journal: (id: string) => String(rendus.get(id)?.valeurs?.[0] ?? "").split("\n"),
    valeur: (id: string) => rendus.get(id)?.valeurs?.[0], message: (id: string) => rendus.get(id)?.message ?? "",
  };
}

/** Le nœud `id` commence à calculer dans la passe `passe`. */
const commence = (e: Evenement, id: string) => e.genre === "statut" && e.id === id && e.statut === "en_cours";

describe("régler un nœud pendant un lot", () => {
  it("LE FICHIER COUPÉ SE REJOUE AVEC LE NOUVEAU RÉGLAGE, et aucun ne manque", async () => {
    const d = disque(TROIS);
    let regle = false;
    const r = await mener([deMidi(), monter(1), fin("f")], ["d > t", "t > f"], d, (e, passe, g) => {
      if (passe === 2 && !regle && commence(e, "t")) { regle = true; g.regler("t", "Transposition", 5); }
    });
    expect(d.sortis(), "un fichier du lot a été sauté").toEqual(["a.mid", "b.mid", "c.mid"]);
    expect([await hauteurs(d.lire("a.mid")), await hauteurs(d.lire("b.mid")), await hauteurs(d.lire("c.mid"))]).toEqual([[61], [69], [72]]);
    expect(r.passes.map((p) => p.raison)).toEqual(["fin", "arret", "fin", "fin"]);
    expect(r.journal("f")).toHaveLength(3);
  });

  it("UN CURSEUR QU'ON TRAÎNE NE FAIT REJOUER LE FICHIER QU'UNE FOIS, à la fin du geste", async () => {
    const d = disque(TROIS);
    let regle = false;
    const r = await mener([deMidi(), monter(1), fin("f")], ["d > t", "t > f"], d, (e, passe, g) => {
      if (passe !== 2 || regle || !commence(e, "t")) return;
      regle = true;
      g.regler("t", "Transposition", 2);
      for (let k = 1; k <= 6; k++) setTimeout(() => g.regler("t", "Transposition", 2 + k), 60 * k);
    });
    expect(r.passes, "le lot est reparti pendant le geste").toHaveLength(4);
    expect([await hauteurs(d.lire("b.mid")), await hauteurs(d.lire("c.mid"))]).toEqual([[72], [75]]);
  });

  it("UN FICHIER DÉJÀ ÉCRIT QUAND SA PASSE EST COUPÉE EST RÉÉCRIT, et celui d'avant le lot reste en place", async () => {
    const d = disque({ ...TROIS, [`${SORTIE}\\c.mid`]: midi([1]) });
    const regles = new Set<number>();
    const r = await mener([deMidi(), monter(1), fin("f")], ["d > t", "t > f"], d, (e, passe, g) => {
      // LE BILAN SE DIT UNE FOIS TOUS LES NŒUDS FINIS : le fichier est sur le disque.
      if (e.genre === "bilan" && (passe === 2 || passe === 4) && !regles.has(passe)) { regles.add(passe); g.regler("t", "Transposition", passe + 1); }
    });
    expect(await hauteurs(d.lire("b.mid")), "le fichier garde le réglage d'avant").toEqual([67]);
    expect(await hauteurs(d.lire("c.mid"))).toEqual([1]);
    const journal = r.journal("f");
    expect(journal).toHaveLength(3);
    expect(journal[1]).toContain("b.mid");
    expect(journal[1]).not.toContain("—");
    expect(journal[2]).toContain("déjà dans le dossier de sortie : c.mid");
  });

  it("DEUX FINS QUI VISENT LE MÊME NOM se refusent encore l'une l'autre, la passe rejouée comprise", async () => {
    const d = disque(TROIS);
    let regle = false;
    const r = await mener([deMidi(), monter(1), fin("f"), fin("g")], ["d > t", "t > f", "t > g"], d, (e, passe, g) => {
      if (e.genre === "bilan" && passe === 2 && !regle) { regle = true; g.regler("t", "Transposition", 3); }
    });
    expect(await hauteurs(d.lire("b.mid"))).toEqual([67]);
    expect([r.journal("f").length, r.journal("g").length], "une passe rejouée garde une seule ligne").toEqual([3, 3]);
    const refus = [...r.journal("f"), ...r.journal("g")].filter((x) => x.includes("déjà écrit par ce lot"));
    expect(refus, "une des deux fins écrase l'autre sans un mot").toHaveLength(3);
  });

  it("UN SEUL FICHIER : coupée pendant son écriture, la passe y est une fois, et la suivante l'attend", async () => {
    const d = disque({ [`${ENTREE}\\a.wav`]: await son(0.1), [`${ENTREE}\\b.wav`]: await son(0.2), [`${ENTREE}\\c.wav`]: await son(0.4) });
    const gain = n("t", "amplificateur");
    let g: Gestes | null = null;
    let enVol = 0;
    let croisees = 0;
    const ajouter = d.api.ajouterAuFichier;
    d.api.ajouterAuFichier = async (c, o) => {
      if (enVol++ > 0) croisees++;
      // LA PASSE DE `b` EST COUPÉE PENDANT QUE SON SON S'ÉCRIT, et le disque est lent.
      if (g) { const geste = g; g = null; geste.regler("t", "Gain", -3); await new Promise((r) => setTimeout(r, 900)); }
      const rendu = await ajouter(c, o);
      enVol--;
      return rendu;
    };
    const r = await mener([n("d", "boucle-collection-debut", { Dossier: ENTREE }), gain, n("u", "boucle-collection-fin-un-fichier", { "Dossier sortie": SORTIE, Nom: "tout" })],
      ["d > t", "t > u"], d, (e, passe, gestes) => { if (passe === 2 && commence(e, "u")) g = gestes; });
    expect(croisees, "deux passes ont écrit le fichier en même temps").toBe(0);
    expect(dureeWav(d.lire("tout.wav"))).toBeCloseTo(0.7, 3);
    expect(r.journal("u").filter((x) => /\d\/3/.test(x)).map((x) => x.trim().split(/\s+/).slice(0, 2).join(" "))).toEqual(["1/3 a.wav", "2/3 b.wav", "3/3 c.wav"]);
    expect(d.dits.clotures).toEqual(["acheve"]);
  });

  it("UN SEUL FICHIER : coupée avant son écriture, la passe se rejoue et n'y manque pas", async () => {
    const d = disque(TROIS);
    let regle = false;
    const r = await mener([deMidi(), monter(1), n("u", "boucle-collection-midi-fin-un-fichier", { "Dossier sortie": SORTIE, Nom: "tout" })], ["d > t", "t > u"], d, (e, passe, g) => {
      if (passe === 2 && !regle && commence(e, "t")) { regle = true; g.regler("t", "Transposition", 5); }
    });
    expect(await hauteurs(d.lire("tout.mid")), "il manque un fichier au milieu").toEqual([61, 69, 72]);
    expect(r.journal("u").join("\n")).not.toContain("non joint");
  });

  it("UN SEUL FICHIER : une passe refusée y entre, une fois rejouée sous le réglage qui la corrige", async () => {
    const d = disque(TROIS);
    let regle = false;
    const r = await mener([deMidi(), monter(1), n("u", "boucle-collection-midi-fin-un-fichier", { "Dossier sortie": SORTIE, Nom: "" })], ["d > t", "t > u"], d, (e, passe, g) => {
      // Le nœud vient de dire « nom de fichier vide » : on le lui donne.
      if (e.genre === "bilan" && passe === 1 && !regle) { regle = true; g.regler("u", "Nom", "tout"); }
    });
    expect(await hauteurs(d.lire("tout.mid")), "la passe corrigée passait pour jointe").toEqual([61, 65, 68]);
    expect(r.journal("u").join("\n")).not.toContain("nom de fichier vide");
    expect(r.journal("u").filter((x) => /\d\/3/.test(x))).toHaveLength(3);
  });

  it("LE DÉBUT DU LOT SUPPRIMÉ, le lot s'arrête : il n'a plus rien à mener", async () => {
    const d = disque(TROIS);
    let fait = false;
    const r = await mener([deMidi(), monter(1), fin("f")], ["d > t", "t > f"], d, (e, passe, g) => {
      if (passe === 2 && !fait && commence(e, "t")) { fait = true; g.supprimer("d"); }
    });
    expect(r.passes).toHaveLength(2);
    expect(d.sortis()).toEqual(["a.mid"]);
  });

  it("ARRÊTER PENDANT QUE LE LOT ATTEND LA FIN DU GESTE L'ARRÊTE, et l'interface le voit en route jusque-là", async () => {
    const d = disque(TROIS);
    let regle = false;
    const r = await mener([deMidi(), monter(1), fin("f")], ["d > t", "t > f"], d, (e, passe, g) => {
      if (passe !== 2 || regle || !commence(e, "t")) return;
      regle = true;
      g.regler("t", "Transposition", 5);
      setTimeout(() => g.arreter(), 60);
    });
    expect(r.passes).toHaveLength(2);
    // LA PASSE FINIE, LE LOT DIT QU'IL TOURNE ENCORE : le bouton « Arrêter » redevenait « Lancer », et le cliquer
    // mettait un second lot en file.
    expect(r.suite.filter((e) => e.genre === "passeTerminee" || e.genre === "lotEnCours").slice(-3))
      .toMatchObject([{ genre: "passeTerminee", raison: "arret" }, { genre: "lotEnCours", enCours: true }, { genre: "lotEnCours", enCours: false }]);
  });
});

describe("une boucle à passes coupée par un réglage", () => {
  const VOIX = { [`${ENTREE}\\a.mid`]: midi([60], [48], [36]), [`${ENTREE}\\b.mid`]: midi([62], [50], [38]) };
  const boucle = [n("vd", "boucle-voix-debut"), n("t", "transposition-sequence", { Transposition: 1 }), n("vf", "boucle-voix-fin")];

  it("DANS UN LOT, SON FICHIER REPREND À LA PREMIÈRE VOIX : toutes y sont, sous le même réglage", async () => {
    const d = disque(VOIX);
    let regle = false;
    const r = await mener([n("d", "boucle-collection-sequence-debut", { Dossier: ENTREE }), ...boucle, n("f", "boucle-collection-sequence-fin", { "Dossier sortie": SORTIE })],
      ["d > vd", "vd > t", "t > vf", "vf > f"], d, (e, passe, g) => {
        // La deuxième voix du premier fichier.
        if (passe === 2 && !regle && commence(e, "t")) { regle = true; g.regler("t", "Transposition", 4); }
      });
    expect(parVoix(d.lire("a.mid")), "une voix manque, ou garde le réglage d'avant").toEqual([[64], [52], [40]]);
    expect(parVoix(d.lire("b.mid"))).toEqual([[66], [54], [42]]);
    expect(r.passes, "deux passes du premier essai, trois par fichier").toHaveLength(2 + 3 + 3);
  });

  it("SEULE, ELLE S'ARRÊTE COMME UNE PASSE SIMPLE, sans rendre un ensemble troué", async () => {
    const d = disque();
    let regle = false;
    const r = await mener([n("cd", "boucle-creneau-debut", { Créneaux: 4 }), n("t", "transposition-sequence", { Transposition: 1 }), n("cf", "boucle-creneau-fin")],
      ["cd > t", "t > cf"], d, (e, passe, g) => {
        if (passe === 2 && !regle && commence(e, "t")) { regle = true; g.regler("t", "Transposition", 4); }
      });
    expect(r.passes.map((p) => p.raison)).toEqual(["fin", "arret"]);
    expect(r.message("cf")).not.toContain("sans résultat");
  });
});

describe("quitter le graphe pendant un lot", () => {
  /** Le projet ouvert à la place : un lot à lui, dont rien ne doit partir. */
  const AUTRE = [n("x", "boucle-collection-midi-debut", { Dossier: ENTREE }), n("y", "boucle-collection-midi-fin", { "Dossier sortie": SORTIE, Suffixe: "-autre" })];

  it("OUVRIR UN AUTRE PROJET ARRÊTE LE LOT, ferme son fichier unique, et vide la file", async () => {
    const d = disque(TROIS);
    let enFile: Promise<unknown> | null = null;
    const r = await mener([deMidi(), monter(1), fin("f"), n("u", "boucle-collection-midi-fin-un-fichier", { "Dossier sortie": SORTIE })], ["d > t", "t > f", "t > u"], d, (e, passe, g) => {
      if (passe === 2 && !enFile && commence(e, "t")) { enFile = g.lancer("f"); g.ouvrir(AUTRE, ["x > y"]); }
    });
    await enFile;
    expect(r.passes.map((p) => p.ordre.includes("x")), "le projet ouvert a tourné sans qu'on le demande").toEqual([false, false]);
    // LA PASSE EN COURS VA À SON TERME : l'arrêter reste la décision 5 du plan de l'architecture par messages.
    expect(r.passes.map((p) => p.raison)).toEqual(["fin", "fin"]);
    expect(d.sortis()).toEqual(["a.mid", "b.mid", "compilation.attic-lot.mid"]);
    expect(d.dits.clotures).toEqual(["arrete"]);
    await r.gestes.lancer();
    expect(d.sortis(), "le projet ouvert se lance ensuite").toContain("c-autre.mid");
  });

  it("OUVRIR UN AUTRE PROJET ARRÊTE AUSSI UNE BOUCLE À PASSES", async () => {
    const d = disque();
    let fait = false;
    const r = await mener([n("cd", "boucle-creneau-debut", { Créneaux: 4 }), n("t", "transposition-sequence"), n("cf", "boucle-creneau-fin")], ["cd > t", "t > cf"], d, (e, passe, g) => {
      if (passe === 2 && !fait && commence(e, "t")) { fait = true; g.ouvrir(AUTRE, ["x > y"]); }
    });
    expect(r.passes.map((p) => p.ordre.includes("x"))).toEqual([false, false]);
  });

  it("OUVRIR UN AUTRE PROJET PENDANT QUE LE LOT LIT SON DOSSIER : rien ne part", async () => {
    const d = disque(TROIS);
    let ouvrir: (() => void) | null = null;
    const lire = d.api.lireDossier;
    d.api.lireDossier = async (c, o) => {
      const rendu = await lire(c, o);
      ouvrir?.();
      return rendu;
    };
    const r = await mener([deMidi(), fin("f")], ["d > f"], d, () => {}, (g) => { ouvrir = () => g.ouvrir(AUTRE, ["x > y"]); });
    expect(r.passes).toEqual([]);
    expect(d.sortis()).toEqual([]);
  });
});
