// audio/compositeur-fin.test.ts — La chaîne de fin que le compositeur pose au bout de son graphe.
//
// Décision S4 de Fabien du 2026-11-30 (« Option 2 ») : une réverbération, puis un normaliseur en sonie,
// puis un limiteur à crête vraie, des nœuds du catalogue posés en complément, chacun indépendant, leurs
// réglages venant de `communs.json` que chaque style peut corriger. LE GARDE LIT LE GRAPHE DES SEIZE
// STYLES, PUIS JOUE LA CHAÎNE POSÉE, ses réglages compris, sur un son mono au niveau du tango : la sonie
// doit arriver à celle que Fabien a décidée, −16 LUFS (S6, 2026-11-30), la crête vraie rester sous le
// plafond, et les deux côtés s'écarter. La première moitié dit que les réglages sont posés et la chaîne
// câblée ; la seconde, que ces réglages font ce qu'on en attend : une réverbération à 20 %, posée en
// bonne place, y tombe.
//
// LE NORMALISEUR VISE MOINS QUE LA SONIE FINALE, ET C'EST LE LIMITEUR QUI LA MONTE : les rendus du
// compositeur ont jusqu'à vingt décibels entre leur crête vraie et leur sonie (mesuré le 2026-11-30), et
// un normaliseur plafonné à 0 dBTP ne pouvait pas mener la rumba au-delà de −16,3 LUFS. Le « Gain » du
// limiteur est ce par quoi un son gagne en sonie, ses crêtes ramenées sous le plafond.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import type { FicheJouable } from "./compositeur-jeu";
import { COMMUNS, STYLES, type Style } from "./compositeur-styles";
import { creteVraieDb } from "./crete-vraie";
import { lancerFiche } from "./lancer-fiche";
import { sonieEtPlage } from "./sonie-bs1770";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

/** Ce que la chaîne de fin du style doit porter, nœud par nœud : les réglages communs, corrigés par le style. */
function attendus(s: Style): Map<string, Record<string, string | number>> {
  const m = new Map<string, Record<string, string | number>>(FIN.map((cle) => [cle, {}]));
  for (const [nom, valeur] of Object.entries({ ...COMMUNS.fin, ...s.fin })) {
    const k = nom.indexOf(".");
    m.get(nom.slice(0, k))![nom.slice(k + 1)] = valeur;
  }
  return m;
}

const batir = (style: string, sons: readonly number[] = [], voix = {}): GrapheBati => {
  const c = composer(retoucher(reglagesDuStyle(style, 7), {}, voix));
  return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, sons, { graineDe: c.graineDe });
};

/** Les câbles d'une chaîne, maillon par maillon, port 0 vers port 0. */
const maillons = (cles: readonly string[]) => cles.slice(1).map((vers, j) => ({ de: cles[j], sortie: 0, vers, entree: 0 }));

// L'ORDRE DÉCIDÉ, ÉCRIT ICI ET NON LU DANS `CHAINE_DE_FIN` : lu là, une chaîne remise dans le mauvais
// ordre aurait servi d'attendu à elle-même, et la lecture du graphe serait restée verte (vu le 2026-11-30).
const DECIDEE = [["reverbe", "reverberation"], ["sonie", "normaliseur"], ["limite", "limiteur-crete-vraie"]] as const;
const FIN: readonly string[] = DECIDEE.map(([cle]) => cle);

describe("la chaîne de fin du compositeur", () => {
  for (const s of STYLES) {
    it(`${s.id} : réverbération, normaliseur et limiteur après le point d'écoute, ou le mélangeur audio des voix au synthé, leurs réglages posés`, () => {
      const g = batir(s.id);
      expect(g.ecarts, s.id).toEqual([]);
      for (const [cle, reglages] of attendus(s)) {
        const n = g.noeuds.find((x) => x.cle === cle);
        expect(n?.ficheId, `${s.id} ${cle}`).toBe(DECIDEE.find(([c]) => c === cle)?.[1]);
        for (const [nom, valeur] of Object.entries(reglages)) expect(n?.parametres[nom], `${s.id} ${cle}.${nom}`).toBe(valeur);
      }
      // LES VOIX AU SYNTHÉ (décision 7 du plan du synthé, 2026-12-02) arrivent au mélangeur audio : la chaîne
      // le suit, et précède la sortie.
      const auSynthe = g.synthes.length > 0;
      for (const a of maillons([auSynthe ? "mix" : "ecoute", ...FIN, ...(auSynthe ? ["sortie"] : [])])) expect(g.aretes, s.id).toContainEqual(a);
      // RIEN D'AUTRE n'entre dans la chaîne ni n'en sort : le limiteur est le bout du graphe, ou mène à la sortie.
      expect(g.aretes.filter((a) => FIN.includes(a.vers)).length, s.id).toBe(FIN.length);
      expect(g.aretes.filter((a) => a.de === FIN.at(-1)).map((a) => a.vers), s.id).toEqual(auSynthe ? ["sortie"] : []);
    });
  }

  it("QUAND DES VOIX JOUENT UN SON, la chaîne prend le mélangeur audio et précède la sortie", () => {
    const g = batir("tango", [1], { melodie: { instrument: "son1" } });
    expect(g.sons.map((v) => v.role)).toEqual(["melodie"]);
    for (const a of maillons(["mix", ...FIN, "sortie"])) expect(g.aretes).toContainEqual(a);
    expect(g.aretes).not.toContainEqual(expect.objectContaining({ de: "mix", vers: "sortie" }));
  });

  it("JOUÉE AVEC SES RÉGLAGES, elle amène un son mono à la sonie visée, sous le plafond, et l'élargit", async () => {
    const g = batir("tango");
    const reglages = attendus(STYLES.find((s) => s.id === "tango")!);
    // UN SON MONO, des accords tenus de trois sons à attaque et chute douces, à −20 dBFS de crête : le
    // niveau du rendu du tango, mesuré le 2026-11-30 à −33 LUFS pour −20 dBFS.
    const sr = 44100, duree = 8;
    const entree = new AudioBuffer({ numberOfChannels: 2, length: sr * duree, sampleRate: sr });
    const mono = new Float32Array(sr * duree);
    for (let i = 0; i < mono.length; i++) {
      const t = i / sr, k = Math.floor(t), u = t - k;
      const f = [220, 247, 262, 196][k % 4];
      const enveloppe = Math.min(1, u / 0.05) * Math.exp(-1.5 * u);
      mono[i] = enveloppe * (Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * f * 1.25 * t) + Math.sin(2 * Math.PI * f * 1.5 * t));
    }
    const crete = mono.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    for (let i = 0; i < mono.length; i++) mono[i] *= 0.1 / crete;
    entree.copyToChannel(mono, 0);
    entree.copyToChannel(mono, 1);
    const avant = sonieEtPlage([mono, mono], sr).integree;
    expect(avant).toBeLessThan(-25);

    let son: unknown = entree;
    for (const cle of FIN) {
      const n = g.noeuds.find((x) => x.cle === cle)!;
      const r = await lancerFiche(fiches.get(n.ficheId) as never, n.parametres, { entrees: [son] });
      expect(r.levee ?? (r.erreurRendue ? r.message : null), cle).toBeNull();
      son = r.valeurs[0];
    }
    const sortie = son as AudioBuffer;
    const [l, r] = [sortie.getChannelData(0), sortie.getChannelData(1)];
    // LA SONIE DÉCIDÉE, ÉCRITE ICI ET NON TIRÉE DES RÉGLAGES POSÉS (S6, « Option 2 ») : tirée d'eux, elle
    // aurait suivi n'importe quel gain remis dans `communs.json`.
    const cible = -16;
    expect(Math.abs(sonieEtPlage([l, r], sr).integree - cible), "sonie à la cible").toBeLessThan(1);
    expect(creteVraieDb(sortie), "crête vraie sous le plafond").toBeLessThanOrEqual(Number(reglages.get("limite")!["Plafond"]) + 0.05);
    let lr = 0, ll = 0, rr = 0;
    for (let i = 0; i < l.length; i++) { lr += l[i] * r[i]; ll += l[i] * l[i]; rr += r[i] * r[i]; }
    const correlation = lr / Math.sqrt(ll * rr);
    console.log(`[chaîne de fin] ${avant.toFixed(1)} LUFS → ${sonieEtPlage([l, r], sr).integree.toFixed(1)} LUFS, crête vraie ${creteVraieDb(sortie).toFixed(2)} dBTP, corrélation 1 → ${correlation.toFixed(3)}`);
    // 0,842 AVEC LA SALLE DU TANGO, 2,8 s (S5, 2026-11-30) ; 0,992 à 20 % de mélange, que les seize rendus
    // ont montré trop peu.
    expect(correlation, "les deux côtés s'écartent").toBeLessThan(0.95);
  }, 120_000);
});

// ═══ LA RÉVERBÉRATION DE CHAQUE STYLE (décision S5 de Fabien, 2026-11-30, « Option 2 ») ═══
// Trois familles : la pièce en commun, la salle pour les styles lents, le sec pour ceux que la grosse
// caisse mène. Leurs dosages s'écrivent en secondes, par le « Temps de réverbération » du nœud, sur la
// demande de Fabien (« dose la reverb en seconde »), et non plus en « Taille » et « Decay », dont le
// second est un exposant. LE GARDE MESURE LE TEMPS DE RÉVERBÉRATION DE LA RÉVERBÉRATION POSÉE, en la
// jouant sur une impulsion, et non ses réglages. Les familles sont écrites ici, et non lues dans les styles.
const FAMILLES: Readonly<Record<string, readonly string[]>> = {
  salle: ["valse", "ballade", "tango", "musette", "ambient"], sec: ["techno", "funk", "reggae", "electropop", "house", "trance"],
};
/** Les temps de réverbération (T30, ISO 3382) que chaque famille tient, en secondes. */
const BORNES: Readonly<Record<string, readonly [number, number]>> = { salle: [2.4, 3.2], piece: [0.95, 1.45], sec: [0.55, 0.95] };
const familleDe = (style: string) => Object.keys(FAMILLES).find((f) => FAMILLES[f].includes(style)) ?? "piece";

/** Le temps de réverbération d'une réponse, par la courbe de Schroeder entre −5 et −35 dB. */
function tempsDeReverberation(b: AudioBuffer): number {
  const n = b.length, e = new Float64Array(n);
  for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); for (let i = 0; i < n; i++) e[i] += x[i] * x[i]; }
  const s = new Float64Array(n);
  let acc = 0;
  for (let i = n - 1; i >= 0; i--) { acc += e[i]; s[i] = acc; }
  const instant = (db: number) => { for (let i = 0; i < n; i++) if (10 * Math.log10(s[i] / s[0]) <= db) return i / b.sampleRate; return Number.NaN; };
  return 2 * (instant(-35) - instant(-5));
}

describe("la réverbération de chaque style, par famille", () => {
  for (const s of STYLES) {
    const nom = ({ salle: "la salle", piece: "la pièce", sec: "le sec" } as Record<string, string>)[familleDe(s.id)];
    it(`${s.id} : ${nom}, mesuré sur une impulsion`, async () => {
      const reverbe = batir(s.id).noeuds.find((n) => n.cle === "reverbe")!;
      const sr = 44100, impulsion = new AudioBuffer({ numberOfChannels: 2, length: sr / 10, sampleRate: sr });
      impulsion.getChannelData(0)[0] = 1;
      impulsion.getChannelData(1)[0] = 1;
      // TOUTE MOUILLÉE : la sortie est alors la réponse de la pièce que le style pose.
      const r = await lancerFiche(fiches.get(reverbe.ficheId) as never, { ...reverbe.parametres, Mix: 100 }, { entrees: [impulsion] });
      const tr = tempsDeReverberation(r.valeurs[0] as AudioBuffer);
      const [min, max] = BORNES[familleDe(s.id)];
      console.log(`[réverbération] ${s.id} · ${familleDe(s.id)} · ${tr.toFixed(2)} s`);
      expect(tr, `${s.id} : ${tr.toFixed(2)} s`).toBeGreaterThanOrEqual(min);
      expect(tr, `${s.id} : ${tr.toFixed(2)} s`).toBeLessThanOrEqual(max);
    }, 60_000);
  }
});
