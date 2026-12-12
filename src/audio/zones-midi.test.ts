// audio/zones-midi.test.ts — `extraireZonesMidi` garde les passages désignés en secondes.
//
// CE QUE CE FICHIER GARDE (décisions D2 à D8 de Fabien, 2026-12-12) :
// - les secondes passent en ticks par la carte des tempos du fichier, tempo changé compris ;
// - chaque règle des notes à cheval, à chaque bord ;
// - le rappel de l'état au début d'une zone : banque avant programme, dernière valeur d'un
//   contrôleur, pitch bend, paramètre RPN de l'étendue, tempo ; et rien de ce qui suit la zone ;
// - la pédale relâchée à la fin d'une zone, avant le rappel de la suivante au même tick ;
// - deux zones de tempos différents mises bout à bout, relues par `analyserMidi` ;
// - un réglage touché par une zone, remis à son défaut dans la suivante qui ne l'a pas ;
// - le mode inversé, « À leur place », la zone k, une zone hors du fichier, aucune zone ;
// - deux notes de même hauteur qui se recouvrent sous « Entières », écourtées et non perdues ;
// - le format, la division et les pistes du fichier reçu.
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { extraireZonesMidi, type OptionsZonesMidi } from "./zones-midi";
import { analyserMidi } from "./midi";

type Evt = { deltaTime: number; type: string; channel?: number; [k: string]: unknown };
type Abs = Omit<Evt, "deltaTime"> & { tick: number };
const TPM = 480;
const NOIRE_120 = 500_000;
const NOIRE_60 = 1_000_000;

/** Une piste écrite en ticks absolus, rendue en délais ; l'ordre donné est gardé à tick égal. */
function piste(evts: Abs[], fin?: number): Evt[] {
  const tries = [...evts].sort((a, b) => a.tick - b.tick);
  let avant = 0;
  const out = tries.map(({ tick, ...e }) => { const d = tick - avant; avant = tick; return { ...e, deltaTime: d } as Evt; });
  return [...out, { deltaTime: Math.max(0, (fin ?? avant) - avant), meta: true, type: "endOfTrack" }];
}
const ecrire = (format: number, tracks: Evt[][]) =>
  new Uint8Array(writeMidi({ header: { format, numTracks: tracks.length, ticksPerBeat: TPM }, tracks } as never));

const tempo = (tick: number, us: number): Abs => ({ tick, type: "setTempo", meta: true, microsecondsPerBeat: us });
const on = (tick: number, h: number, canal = 0, v = 90): Abs => ({ tick, type: "noteOn", channel: canal, noteNumber: h, velocity: v });
const off = (tick: number, h: number, canal = 0): Abs => ({ tick, type: "noteOff", channel: canal, noteNumber: h, velocity: 0 });
const cc = (tick: number, n: number, v: number, canal = 0): Abs => ({ tick, type: "controller", channel: canal, controllerType: n, value: v });
const jouer = (s: number, e: number, h: number, canal = 0) => [on(s, h, canal), off(e, h, canal)];

/** Chaque événement du fichier avec son tick absolu, piste par piste. */
function enTicks(bytes: Uint8Array): { piste: number; tick: number; e: Evt }[] {
  const out: { piste: number; tick: number; e: Evt }[] = [];
  (parseMidi(bytes).tracks as unknown as Evt[][]).forEach((p, i) => {
    let tick = 0;
    for (const e of p) { tick += e.deltaTime; out.push({ piste: i, tick, e }); }
  });
  return out;
}

/** Les notes du fichier, appariées premier entré premier sorti : `hauteur@debut-fin` en ticks. */
function notesDe(bytes: Uint8Array): string[] {
  const ouvertes = new Map<string, number[]>();
  const out: string[] = [];
  for (const { piste: p, tick, e } of enTicks(bytes)) {
    const cle = `${p}/${e.channel}/${e.noteNumber}`;
    if (e.type === "noteOn" && Number(e.velocity) > 0) ouvertes.set(cle, [...(ouvertes.get(cle) ?? []), tick]);
    else if (e.type === "noteOff" || e.type === "noteOn") {
      const s = ouvertes.get(cle)?.shift();
      if (s !== undefined) out.push(`${e.noteNumber}@${s}-${tick}`);
    }
  }
  return out.sort();
}

/** Les réglages du fichier, hors notes et fin de piste, lisibles. */
function reglagesDe(bytes: Uint8Array): string[] {
  return enTicks(bytes).filter(({ e }) => !["noteOn", "noteOff", "endOfTrack"].includes(e.type)).map(({ tick, e }) =>
    `${tick} ${e.type}${e.channel !== undefined ? ` c${e.channel}` : ""} ${String(e.controllerType !== undefined ? `${e.controllerType}=${e.value}` : e.programNumber ?? e.value ?? e.microsecondsPerBeat ?? e.text ?? "")}`.trim());
}

const OPTIONS: OptionsZonesMidi = { mode: "selected", notesACheval: "raccourcies", placement: "bout-a-bout", zone: 0 };
function extraire(bytes: Uint8Array, zones: { debut: number; duree: number }[], o: Partial<OptionsZonesMidi> = {}) {
  const r = extraireZonesMidi(bytes, zones, { ...OPTIONS, ...o });
  if (!r.ok) throw new Error(`échec : ${r.raison}`);
  return r;
}

// À 120 à la noire et 480 ticks la noire, une seconde fait 960 ticks. La zone d'une seconde à deux
// secondes est [960, 1920[. Cinq notes autour d'elle : une qui finit sur son début, une à cheval sur
// son début, une dedans, une à cheval sur sa fin, une qui commence sur sa fin.
const A_CHEVAL = ecrire(1, [
  piste([tempo(0, NOIRE_120)]),
  piste([...jouer(0, 960, 60), ...jouer(720, 1440, 62), ...jouer(1200, 1680, 64), ...jouer(1680, 2880, 67), ...jouer(1920, 2400, 65)]),
]);
const ZONE = [{ debut: 1, duree: 1 }];

describe("extraireZonesMidi : les notes à cheval sur un bord", () => {
  it("raccourcies : la zone de l'attaque, la fin coupée au bord", () => {
    expect(notesDe(extraire(A_CHEVAL, ZONE).octets)).toEqual(["64@240-720", "67@720-960"]);
  });
  it("entières : la zone de l'attaque, la longueur d'origine", () => {
    expect(notesDe(extraire(A_CHEVAL, ZONE, { notesACheval: "entieres" }).octets)).toEqual(["64@240-720", "67@720-1920"]);
  });
  it("coupées aux bords : tout ce qui sonne dans la zone, rattaqué à son début", () => {
    expect(notesDe(extraire(A_CHEVAL, ZONE, { notesACheval: "coupees" }).octets)).toEqual(["62@0-480", "64@240-720", "67@720-960"]);
  });
  it("contenues : les notes entièrement dans la zone", () => {
    expect(notesDe(extraire(A_CHEVAL, ZONE, { notesACheval: "contenues" }).octets)).toEqual(["64@240-720"]);
  });
  it("à leur place : chaque note garde son tick, et les zones leurs secondes", () => {
    const r = extraire(A_CHEVAL, ZONE, { placement: "a-leur-place" });
    expect(notesDe(r.octets)).toEqual(["64@1200-1680", "67@1680-1920"]);
    expect(r.zones).toEqual([{ debut: 1, duree: 1 }]);
    expect(r.duree).toBe(2);
  });
  it("le format, la division et le nombre de pistes sont ceux du fichier reçu", () => {
    const { header } = parseMidi(extraire(A_CHEVAL, ZONE).octets);
    expect(header).toMatchObject({ format: 1, numTracks: 2, ticksPerBeat: TPM });
  });
});

describe("extraireZonesMidi : le temps", () => {
  // 120 à la noire jusqu'au tick 960 (une seconde), puis 60 : une seconde fait alors 480 ticks.
  const DEUX_TEMPOS = ecrire(1, [
    piste([tempo(0, NOIRE_120), tempo(960, NOIRE_60)]),
    piste([...jouer(480, 720, 60), ...jouer(1200, 1440, 62), ...jouer(1440, 1680, 64)]),
  ]);

  it("passe les secondes en ticks par la carte des tempos, et rappelle le tempo en vigueur", () => {
    // 1,5 s tombe au tick 960 + 0,5 × 480 = 1200 ; 2,5 s au tick 1680.
    const r = extraire(DEUX_TEMPOS, [{ debut: 1.5, duree: 1 }]);
    expect(notesDe(r.octets)).toEqual(["62@0-240", "64@240-480"]);
    expect(reglagesDe(r.octets)).toEqual([`0 setTempo ${NOIRE_60}`]);
    expect(r.zones).toEqual([{ debut: 0, duree: 1 }]);
  });

  it("met bout à bout deux zones de tempos différents, et chacune garde sa durée", () => {
    const r = extraire(DEUX_TEMPOS, [{ debut: 0.5, duree: 0.5 }, { debut: 1.5, duree: 1 }]);
    expect(r.zones).toEqual([{ debut: 0, duree: 0.5 }, { debut: 0.5, duree: 1 }]);
    expect(r.duree).toBe(1.5);
    const relu = analyserMidi(parseMidi(r.octets));
    expect(relu.notes.map((n) => [n.note, n.debut, n.fin])).toEqual([[60, 0, 0.25], [62, 0.5, 1], [64, 1, 1.5]]);
  });

  it("à leur place, le changement de tempo entre deux zones est gardé, et chaque zone sa seconde", () => {
    const r = extraire(DEUX_TEMPOS, [{ debut: 0.5, duree: 0.25 }, { debut: 1.5, duree: 0.5 }], { placement: "a-leur-place" });
    expect(r.zones).toEqual([{ debut: 0.5, duree: 0.25 }, { debut: 1.5, duree: 0.5 }]);
    expect(notesDe(r.octets)).toEqual(["60@480-720", "62@1200-1440"]);
  });

  it("dans le désordre, le tempo touché par une zone est remis à son défaut dans la suivante", () => {
    // Sans tempo au tick 0 : la première zone n'a que le défaut, que rien ne réécrit sinon.
    const sansTempoInitial = ecrire(1, [piste([tempo(960, NOIRE_60)]), piste([...jouer(480, 720, 60), ...jouer(1200, 1440, 62)], 1920)]);
    const r = extraire(sansTempoInitial, [{ debut: 1.5, duree: 1 }, { debut: 0.5, duree: 0.5 }]);
    expect(reglagesDe(r.octets)).toEqual([`0 setTempo ${NOIRE_60}`, `480 setTempo ${NOIRE_120}`]);
    expect(r.zones).toEqual([{ debut: 0, duree: 1 }, { debut: 1, duree: 0.5 }]);
  });
});

describe("extraireZonesMidi : le rappel de l'état", () => {
  const REGLE = ecrire(0, [piste([
    tempo(0, NOIRE_120), cc(0, 0, 1), { tick: 0, type: "programChange", channel: 0, programNumber: 40 },
    // L'étendue du pitch bend à douze demi-tons, puis la sélection rendue nulle, comme il se doit.
    cc(10, 101, 0), cc(11, 100, 0), cc(12, 6, 12), cc(13, 101, 127), cc(14, 100, 127),
    cc(100, 7, 50), { tick: 500, type: "pitchBend", channel: 0, value: 1000 },
    cc(1000, 7, 80), cc(2000, 10, 20),
    ...jouer(1200, 1400, 60),
  ], 2400)]);

  it("banque avant programme, dernière valeur, pitch bend, RPN ; ce qui tombe dedans à son instant ; rien d'après", () => {
    expect(reglagesDe(extraire(REGLE, ZONE).octets)).toEqual([
      `0 setTempo ${NOIRE_120}`, "0 controller c0 0=1", "0 programChange c0 40", "0 controller c0 7=50",
      "0 controller c0 101=0", "0 controller c0 100=0", "0 controller c0 6=12",
      "0 controller c0 101=127", "0 controller c0 100=127", "0 pitchBend c0 1000",
      "40 controller c0 7=80",
    ]);
  });

  it("la pédale enfoncée à la fin d'une zone y est relâchée, avant le rappel de la suivante", () => {
    const pedale = ecrire(0, [piste([cc(900, 64, 127), cc(2500, 64, 0), ...jouer(1000, 1100, 60)], 2880)]);
    const r = extraire(pedale, [ZONE[0], ZONE[0]]);
    expect(reglagesDe(r.octets)).toEqual(["0 controller c0 64=127", "960 controller c0 64=0", "960 controller c0 64=127", "1920 controller c0 64=0"]);
  });

  it("le nom de la piste est rappelé au début de la première zone seulement", () => {
    const nommee = ecrire(0, [piste([{ tick: 0, type: "trackName", meta: true, text: "Basse" }, ...jouer(1000, 1100, 40)], 2880)]);
    expect(reglagesDe(extraire(nommee, [ZONE[0], ZONE[0]]).octets)).toEqual(["0 trackName Basse"]);
  });

  it("un pitch bend touché dans une zone est remis au centre dans la suivante, prise plus tôt", () => {
    const bend = ecrire(0, [piste([{ tick: 1500, type: "pitchBend", channel: 0, value: 2000 }, ...jouer(100, 200, 60), ...jouer(1600, 1700, 62)], 2880)]);
    const r = extraire(bend, [{ debut: 1.5, duree: 0.5 }, { debut: 0, duree: 0.5 }]);
    expect(reglagesDe(r.octets)).toEqual(["60 pitchBend c0 2000", "480 pitchBend c0 0"]);
  });
});

describe("extraireZonesMidi : les zones", () => {
  it("le mode inversé garde ce qui est entre les zones, jusqu'à la fin du fichier", () => {
    const r = extraire(A_CHEVAL, ZONE, { mode: "unselected" });
    // Le fichier finit au tick 2880 : il reste [0, 960[ et [1920, 2880[, une seconde chacune.
    expect(r.zones).toEqual([{ debut: 0, duree: 1 }, { debut: 1, duree: 1 }]);
    expect(notesDe(r.octets)).toEqual(["60@0-960", "62@720-960", "65@960-1440"]);
  });

  it("à leur place, deux zones qui se recouvrent sont réunies", () => {
    const r = extraire(A_CHEVAL, [{ debut: 0, duree: 1 }, { debut: 0.5, duree: 1 }], { placement: "a-leur-place" });
    expect(r.zones).toEqual([{ debut: 0, duree: 1.5 }]);
  });

  it("la zone k seule, et le compte quand elle n'existe pas", () => {
    const deux = [{ debut: 0, duree: 0.5 }, ZONE[0]];
    expect(notesDe(extraire(A_CHEVAL, deux, { zone: 2 }).octets)).toEqual(["64@240-720", "67@720-960"]);
    expect(extraireZonesMidi(A_CHEVAL, deux, { ...OPTIONS, zone: 3 })).toEqual({ ok: false, raison: "zone-absente", nombre: 2 });
  });

  it("une zone hors du fichier ne donne rien, une zone qui en déborde s'arrête à sa fin", () => {
    expect(extraireZonesMidi(A_CHEVAL, [{ debut: 100, duree: 1 }], OPTIONS)).toEqual({ ok: false, raison: "aucune-zone" });
    expect(extraireZonesMidi(A_CHEVAL, [], OPTIONS)).toEqual({ ok: false, raison: "aucune-zone" });
    expect(extraire(A_CHEVAL, [{ debut: 2.5, duree: 100 }]).zones).toEqual([{ debut: 0, duree: 0.5 }]);
  });

  it("une zone sans note rend un fichier valide, avec ses réglages", () => {
    const r = extraire(A_CHEVAL, [{ debut: 2.6, duree: 0.2 }]);
    expect(r.notes).toBe(0);
    expect(reglagesDe(r.octets)).toEqual([`0 setTempo ${NOIRE_120}`]);
  });

  it("sous « Entières », un passage répété écourte la note qui déborde sur sa reprise, sans la perdre", () => {
    const tenue = ecrire(0, [piste([...jouer(1200, 2400, 60)], 2880)]);
    expect(notesDe(extraire(tenue, [ZONE[0], ZONE[0]], { notesACheval: "entieres" }).octets)).toEqual(["60@1200-2400", "60@240-1200"]);
  });

  it("UNE ZONE BORNÉE EN HAUTEUR (D6 C) trie les notes par leur numéro, et garde les réglages de son temps", () => {
    const melange = ecrire(0, [piste([cc(1100, 7, 90), ...jouer(1200, 1680, 64), ...jouer(1200, 1680, 67), ...jouer(1300, 1500, 62)], 2880)]);
    const r = extraire(melange, [{ debut: 1, duree: 1, basse: 62, haute: 64 } as never]);
    expect(notesDe(r.octets)).toEqual(["62@340-540", "64@240-720"]);
    expect(reglagesDe(r.octets), "le contrôleur tombé dans le temps de la zone reste").toContain("140 controller c0 7=90");
  });

  it("format 0 : tous les canaux sont gardés, une note jamais refermée finit avec la piste", () => {
    const f0 = ecrire(0, [piste([on(1000, 60, 0), on(1100, 48, 3), off(1300, 48, 3)], 1800)]);
    const r = extraire(f0, ZONE);
    expect(parseMidi(r.octets).header).toMatchObject({ format: 0, numTracks: 1 });
    expect(notesDe(r.octets)).toEqual(["48@140-340", "60@40-840"]);
  });
});
