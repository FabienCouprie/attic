// @vitest-environment jsdom
// plugins/verovio-rien-de-lu.test.ts — Un texte dont Verovio n'a rien lu est refusé ; une partition faite
// seulement de silences se grave.
//
// LE DÉFAUT, relevé le 2026-12-09 par le croisement des graveurs : sous un « Format » imposé qui n'est
// pas celui du texte, les trois graveurs gravaient en vert une page sans une note. Un ABC lu comme du
// MusicXML rendait une portée sans mesure, lu comme du Humdrum la portée muette que pose le lecteur, et
// chaque réglage de notes y était sans effet.
//
// LA RÈGLE, décision de Fabien du même jour : refuser quand rien n'a été lu sous le format imposé, et
// non quand il n'y a aucune note. Une partition faite seulement de silences est légitime, dans chacun
// des quatre formats, et une règle « aucune note » l'aurait refusée.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { rienDeLu } from "../audio/verovio";

const F = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const GRAVEURS = ["partition-verovio", "partition-piano", "partition-guitare"];
const AIR = "X:1\nT:Un\nM:4/4\nL:1/4\nK:G\nG, A, B, C | D E F G |]";

const MXL_SILENCES = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
<note><rest measure="yes"/><duration>4</duration></note></measure>
<measure number="2"><note><rest/><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`;
const MEI_SILENCES = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>S</title></titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score><scoreDef meter.count="4" meter.unit="4"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1"><staff n="1"><layer n="1"><mRest/></layer></staff></measure><measure n="2"><staff n="1"><layer n="1"><rest dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;

/**
 * Des partitions sans une note, chacune lue : elles se gravent. Un ABC de silences invisibles seuls
 * (`x4 |`) n'en est pas : le lecteur ABC d'Attic n'y trouve aucun air, et le refuse avant Verovio.
 */
const SILENCES: [string, string][] = [
  ["un ABC de silences", "X:1\nT:Silence\nM:4/4\nL:1/4\nK:C\nz4 | z4 |]"],
  ["un MusicXML de silences", MXL_SILENCES],
  ["un MEI de silences", MEI_SILENCES],
  ["un Humdrum de silences", "**kern\n*clefG2\n*M4/4\n=1\n1r\n=2\n1r\n==\n*-"],
];

/** Des textes dont rien n'est lu, sous le format imposé ou reconnu : ils sont refusés. */
const RIEN: [string, string, string][] = [
  ["un ABC lu comme du MusicXML", AIR, "musicxml"],
  ["un ABC lu comme du Humdrum", AIR, "humdrum"],
  ["un Humdrum sans colonne gravée", "**text\nbonjour\n*-", "auto"],
];

const lancer = (id: string, notation: string, format = "auto") =>
  lancerFiche(F(id), { Notation: notation, Format: format }, { entrees: [null] });

describe.each(GRAVEURS)("%s", (id) => {
  it.each(RIEN)("refuse %s, et le message nomme le format", async (_, notation, format) => {
    const r = await lancer(id, notation, format);
    expect(r.erreurRendue, `rendu vert : « ${r.message} »`).toBe(true);
    expect(r.message).toMatch(/^(Rien n'a été lu en|Nothing was read as) (MusicXML|HUMDRUM) /);
  });

  it.each(SILENCES)("grave %s", async (_, notation) => {
    const r = await lancer(id, notation);
    expect(r.erreurRendue, r.message).toBeFalsy();
    expect(String(r.valeurs[0] ?? "")).toContain('class="staff"');
  });
});

describe("rienDeLu, sur le MEI que rend Verovio", () => {
  const mei = (staffDef: string, couches: string) =>
    `<scoreDef><staffGrp>${staffDef}</staffGrp></scoreDef><section><measure><staff n="1">${couches}</staff></measure></section>`;
  const PORTEE = '<staffDef n="1" lines="5"><clef shape="G" line="2" /></staffDef>';

  it("rien dans aucune couche, ou aucune couche : rien de lu", () => {
    expect(rienDeLu('<scoreDef><staffGrp><staffDef n="1" lines="5" /></staffGrp></scoreDef><section><expansion /></section>')).toBe(true);
    expect(rienDeLu(mei(PORTEE, '<layer n="1" />'))).toBe(true);
  });

  it("la portée muette du lecteur Humdrum : rien de lu", () => {
    const muette = '<staffDef n="1" lines="1"><clef shape="perc" visible="false" /></staffDef>';
    expect(rienDeLu(mei(muette, '<layer n="1"><space dur="1" /></layer>'))).toBe(true);
  });

  it("des espaces sur une portée qui a sa clé, une mesure vide, du mensural sans mesure : lus", () => {
    expect(rienDeLu(mei(PORTEE, '<layer n="1"><space dur="1" /></layer>'))).toBe(false);
    expect(rienDeLu(mei(PORTEE, '<layer n="1"><mSpace /></layer>'))).toBe(false);
    expect(rienDeLu(`<scoreDef><staffGrp>${PORTEE}</staffGrp></scoreDef><section><staff n="1"><layer n="1"><mensur sign="C" /><note dur="semibrevis" /></layer></staff></section>`)).toBe(false);
  });
});
