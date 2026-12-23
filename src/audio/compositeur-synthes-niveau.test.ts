// audio/compositeur-synthes-niveau.test.ts — Une voix au synthé sonne où la même voix sonnait au SoundFont.
//
// LOT 3 DU PLAN DU SYNTHÉ (2026-12-02). Chaque préréglage sonne à −27 LUFS sur sa phrase
// (`synthe-prereglages.test.ts`), quand les voix du SoundFont sonnent chacune au niveau de son instrument
// General MIDI et de la vélocité de son rôle. Relevé le 2026-12-02 sur la moitié centrale de cinq morceaux
// (graine 7, longueur courte), le préréglage seul, un écart moyen du SoundFont au synthé de −0,5 dB pour la
// mélodie, −4,8 pour le contrechant, −2,4 pour les accords, −5,4 pour l'arpège, −9,2 pour la nappe et
// −1,6 pour la basse ; d'un style à l'autre, il va de −15,2 à +9,0 dB, l'instrument du SoundFont changeant.
//
// LE DOSAGE SE FAIT PAR RÔLE, ET NON PAR STYLE : `dosageSynthe` de `communs.json` donne à chaque rôle un
// gain qui met sa voix au synthé, en moyenne sur les cinq styles électroniques, au niveau de la même voix
// au SoundFont. Recopier l'écart de chaque style recopierait celui de ses instruments, une nappe à −42 LUFS
// sous la techno, une mélodie à −18 sous la house. Le garde tient cette moyenne à 1 dB près par rôle. La
// mélodie de la trance jouant au supersaw, plus discret qu'un lead sur une ligne seule, la mélodie se dose
// à +0,5 dB et non à −0,5.
//
// ACCORDÉ DE NOUVEAU LE 2026-12-23, le SoundFont ayant changé de niveau deux fois : l'atténuation de ses zones
// ne se joue plus qu'à quarante pour cent (`soundfont.ts`), et son gain général est descendu de 4,5 dB
// (`GAIN_GENERAL_SF2`). Sous l'ancien dosage, les synthés sortaient de 1,3 à 3,5 dB trop bas à la mélodie, aux
// accords, à l'arpège et à la basse, et de 0,9 à 1,6 dB trop haut à la nappe et au contrechant.
//
// CE QUI EST MESURÉ : chaque voix telle que le compositeur la pose, au bout de sa place, sur la moitié
// centrale du morceau. Le synthé joue les réglages que le graphe lui donne, dosage compris ; le SoundFont
// joue le programme du style, au volume du point d'écoute, 80. Le contrechant et les accords, que nul style
// ne joue au synthé, s'y mesurent au lead et au supersaw ; un contrechant muet sous un style ne compte pas.
//
// IL NE TOURNE QUE LÀ OÙ LE SOUNDFONT EST : `public/sf2/FluidR3_GM.sf2` n'est pas versionné, et
// l'intégration continue ne le télécharge pas. Il s'y déclare SAUTÉ, et non vert.

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange } from "./compositeur-jeu";
import { lancerFiche } from "./lancer-fiche";
import { lireMidi } from "./midi";
import { notesVersFichierMidi } from "./midi-ecriture";
import { rendreAvecSF2 } from "./midi-soundfont";
import { sonieEtPlage } from "./sonie-bs1770";
import { analyserSF2 } from "./soundfont";

const FLUIDR3 = fileURLToPath(new URL("../../public/sf2/FluidR3_GM.sf2", import.meta.url));
const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};
const STYLES = ["techno", "electropop", "house", "trance", "ambient"];
const ROLES = ["melodie", "contre", "accomp", "arpege", "nappe", "basse"] as const;
/** Le préréglage d'un rôle qu'aucun style ne joue au synthé ; les autres jouent celui de leur style. */
const AU_DEFAUT = { contre: "synthe-lead", accomp: "synthe-supersaw" } as const;
const sonie = (b: AudioBuffer) => sonieEtPlage([b.getChannelData(0), b.getChannelData(1)], b.sampleRate).integree;

describe.skipIf(!existsSync(FLUIDR3))("le niveau des voix au synthé face au SoundFont", () => {
  it("CHAQUE RÔLE SONNE AU SYNTHÉ, EN MOYENNE SUR LES CINQ STYLES ÉLECTRONIQUES, À 1 dB DE CE QU'IL SONNE AU SOUNDFONT", async () => {
    const sf2 = analyserSF2(readFileSync(FLUIDR3).buffer as ArrayBuffer);
    const ecarts: Record<string, number[]> = {};
    const releve: string[] = [];
    for (const style of STYLES) {
      const voix = Object.fromEntries(ROLES.map((r) => [r, { presence: "presente", ...(r in AU_DEFAUT ? { instrument: AU_DEFAUT[r as keyof typeof AU_DEFAUT] } : {}) }]));
      const c = composer(retoucher(reglagesDuStyle(style, 7), { longueur: "courte" }, voix));
      const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
      // LES VOIX AU SYNTHÉ SOUSTRACTIF ; la batterie synthétisée a son propre dosage (`batterie-prereglages.test.ts`).
      expect(g.synthes.filter((v) => v.ficheId === "synthe-soustractif").map((v) => v.role), style).toEqual([...ROLES]);
      const jeu = await jouerJusquAuMelange(g, fiches);
      expect(jeu.fautes, style).toEqual([]);
      const tempo = Number(g.noeuds.find((n) => n.cle === "harmonie")!.parametres["Tempo"]);
      for (const role of ROLES) {
        const { notes } = await lireMidi(jeu.valeurs.get(`${role}.place`)![0] as File);
        const fin = Math.max(...notes.map((n) => n.fin));
        const milieu = notes.filter((n) => n.debut >= fin / 4 && n.debut < (3 * fin) / 4)
          .map((n) => ({ note: n.note, velocite: n.velocite, debut: n.debut - fin / 4, fin: n.fin - fin / 4 }));
        if (milieu.length === 0) continue;
        const programme = Number(g.noeuds.find((n) => n.cle === role)!.parametres["Instrument"]);
        const synthe = await lancerFiche(fiches.get("synthe-soustractif") as never, g.noeuds.find((n) => n.cle === `${role}.synthe`)!.parametres,
          { entrees: [notesVersFichierMidi(milieu, tempo, 0, 0, programme)] });
        expect(synthe.erreurRendue, `${style} ${role} : ${synthe.message}`).toBe(false);
        const ecart = sonie(synthe.valeurs[0] as AudioBuffer) - sonie(rendreAvecSF2(sf2, milieu, 80, programme, 0));
        (ecarts[role] ??= []).push(ecart);
        releve.push(`${style} ${role} ${ecart.toFixed(1)}`);
      }
    }
    const moyennes = Object.fromEntries(ROLES.map((r) => [r, Math.round((ecarts[r].reduce((s, x) => s + x, 0) / ecarts[r].length) * 10) / 10]));
    console.log(`[dosage] ${JSON.stringify(moyennes)}\n${releve.join("\n")}`);
    for (const r of ROLES) expect(Math.abs(moyennes[r]), `${r} : ${moyennes[r]} dB du synthé au SoundFont`).toBeLessThanOrEqual(1);
    // UN RÔLE QUI NE SE MESURE QUE SUR UN STYLE ne tiendrait pas une moyenne : chacun en compte au moins trois.
    for (const r of ROLES) expect(ecarts[r].length, r).toBeGreaterThanOrEqual(3);
  }, 900_000);
});
