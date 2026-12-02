// audio/compositeur-synthes-jeu.test.ts — Les voix au synthé jouent, dans le graphe que le compositeur pose.
//
// DÉCISION 8 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02) : « dans le compositeur, les voix au synthé jouent, et
// les signatures de style tiennent ». Les signatures se lisent sur les notes de chaque voix, au bout de sa
// chaîne et avant sa place (`compositeur-styles-differents.test.ts`) : le synthé, posé après, n'y change
// rien, et ce garde-là les tient toujours.
//
// CE GARDE JOUE LE GRAPHE ENTIER, du début au mélangeur audio, sur une techno courte réduite à ses quatre
// voix au synthé, sous un swing, pour que le groove de chaque voix ait des notes à déplacer : chaque synthé
// rend le morceau joué par son groove, et le mélangeur audio les réunit. Ce dernier rend par un
// `OfflineAudioContext`, que le polyfill de `node-web-audio-api` donne à Node.

import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import type { ParametreDef } from "../core/types";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerVers } from "./compositeur-jeu";
import { ROLES } from "./compositeur-styles";
import { notesDuMidi } from "./midi";
import { sonieEtPlage } from "./sonie-bs1770";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};
const AU_SYNTHE = ["melodie", "arpege", "nappe", "basse"] as const;

describe("les voix au synthé dans le graphe joué", () => {
  it("LES QUATRE VOIX AU SYNTHÉ DE LA TECHNO JOUENT, chacune de son groove à son synthé, et le mélangeur audio les réunit", async () => {
    const presences = Object.fromEntries(ROLES.map((r) => [r, { presence: (AU_SYNTHE as readonly string[]).includes(r) ? "presente" : "absente" }]));
    const c = composer(retoucher(reglagesDuStyle("techno", 7), { longueur: "courte", groove: "swing" }, presences));
    const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
    expect(g.synthes.map((v) => v.role)).toEqual([...AU_SYNTHE]);
    const jeu = await jouerVers(g, fiches, ["mix"]);
    expect(jeu.fautes).toEqual([]);
    let plusLong = 0;
    for (const r of AU_SYNTHE) {
      const avant = (await notesDuMidi(jeu.valeurs.get(`${r}.place`)?.[0])) ?? [];
      const apres = (await notesDuMidi(jeu.valeurs.get(`${r}.groove`)?.[0])) ?? [];
      // LE GROOVE DE LA VOIX A JOUÉ : autant de notes, et des départs déplacés par le swing là où la voix
      // joue entre les temps, l'arpège en doubles croches et la basse en contretemps ; la nappe tient ses
      // accords depuis le temps, que le swing ne déplace pas.
      expect(apres.length, r).toBe(avant.length);
      expect(apres.length, r).toBeGreaterThan(0);
      const deplacees = apres.some((n, i) => Math.abs(n.debut - avant[i].debut) > 0.005);
      if (r === "arpege" || r === "basse") expect(deplacees, `${r} : le swing n'a rien déplacé`).toBe(true);
      const b = jeu.valeurs.get(`${r}.synthe`)?.[0];
      expect(b, r).toBeInstanceOf(AudioBuffer);
      const audio = b as AudioBuffer;
      // LE SYNTHÉ REND TOUT CE QUE LE GROOVE LUI DONNE, sans écrêter, à un niveau qui s'entend.
      expect(audio.duration, r).toBeGreaterThanOrEqual(Math.max(...apres.map((n) => n.fin)));
      const crete = Math.max(...[0, 1].map((k) => audio.getChannelData(k).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
      expect(crete, r).toBeLessThan(1);
      expect(sonieEtPlage([audio.getChannelData(0), audio.getChannelData(1)], audio.sampleRate).integree, r).toBeGreaterThan(-45);
      plusLong = Math.max(plusLong, audio.duration);
    }
    const mix = jeu.valeurs.get("mix")?.[0];
    expect(mix).toBeInstanceOf(AudioBuffer);
    expect((mix as AudioBuffer).duration).toBeGreaterThanOrEqual(plusLong - 0.01);
  }, 600_000);
});
