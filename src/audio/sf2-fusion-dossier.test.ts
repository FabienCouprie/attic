// audio/sf2-fusion-dossier.test.ts — Où va chaque preset d'un dossier de SoundFont, selon la règle de doublon.
//
// CE QUE CE FICHIER TIENT (« Fusion d'un dossier de SoundFont », décisions de Fabien du 2026-12-08).
//  · « banque » fait passer le fichier entier dans la première banque libre pour tous ses rangs,
//    chaque preset gardant son programme ; un kit garde sa banque et prend le premier programme libre.
//  · Faute de banque libre pour le fichier entier, ses presets pris sont déplacés un à un.
//  · « preset » réserve d'abord les rangs libres du fichier, puis déplace les autres au premier rang
//    libre ; « premier » écarte le preset pris et nomme le fichier qui le tenait ; « refuser » nomme
//    les rangs pris.
//  · Deux presets d'un même fichier au même rang restent tels quels ; un preset sans rang libre est
//    écarté, et dit.
import { describe, expect, it } from "vitest";
import { planifierRangs, rangsAttendus, type PresetLu } from "./sf2-fusion-dossier";

const p = (rang: string, nom: string): PresetLu => {
  const [banque, programme] = rang.split(".").map(Number);
  return { banque, programme, nom };
};
const ecrits = (fichiers: PresetLu[][], plan: ReturnType<typeof planifierRangs>) =>
  rangsAttendus(fichiers, plan).map((r) => `${r.banque}.${r.programme} ${r.nom}`);

describe("le rang de chaque preset d'un dossier", () => {
  const dossier = [[p("0.0", "Piano")], [p("0.0", "Orgue"), p("0.1", "Flûte")], [p("0.0", "Cor")], [p("0.5", "Seul")]];

  it("« banque » FAIT PASSER LE FICHIER ENTIER dans la première banque libre, chaque preset gardant son programme", () => {
    const plan = planifierRangs(dossier, "banque");
    expect(ecrits(dossier, plan)).toEqual(["0.0 Piano", "1.0 Orgue", "1.1 Flûte", "2.0 Cor", "0.5 Seul"]);
    expect(plan.deplaces.map((d) => `${d.fichier}:${d.index} ${d.de.banque}.${d.de.programme}→${d.vers.banque}.${d.vers.programme}`))
      .toEqual(["1:0 0.0→1.0", "1:1 0.1→1.1", "2:0 0.0→2.0"]);
    expect(plan.ecartes).toEqual([]);
  });

  it("UN KIT GARDE SA BANQUE et prend le premier programme libre ; les presets mélodiques libres restent", () => {
    const f = [[p("128.0", "Standard")], [p("0.3", "Basse"), p("128.0", "Autre kit")]];
    expect(ecrits(f, planifierRangs(f, "banque"))).toEqual(["128.0 Standard", "0.3 Basse", "128.1 Autre kit"]);
  });

  it("FAUTE DE BANQUE POUR LE FICHIER ENTIER, déplace ses presets pris un à un", () => {
    const plein = Array.from({ length: 128 }, (_, b) => p(`${b}.0`, `B${b}`));
    const f = [plein, [p("0.0", "Tard")]];
    expect(ecrits(f, planifierRangs(f, "banque")).at(-1)).toBe("0.1 Tard");
  });

  it("« preset » RÉSERVE LES RANGS LIBRES DU FICHIER, puis déplace les autres au premier rang libre", () => {
    const f = [[p("0.0", "Piano"), p("0.1", "Orgue")], [p("0.0", "Cor"), p("0.2", "Harpe")]];
    expect(ecrits(f, planifierRangs(f, "preset"))).toEqual(["0.0 Piano", "0.1 Orgue", "0.3 Cor", "0.2 Harpe"]);
  });

  it("« premier » ÉCARTE LE PRESET PRIS et nomme le fichier qui le tenait", () => {
    const plan = planifierRangs(dossier, "premier");
    expect(ecrits(dossier, plan)).toEqual(["0.0 Piano", "0.1 Flûte", "0.5 Seul"]);
    expect(plan.ecartes.map((e) => `${e.fichier}:${e.index} ${e.nom} par ${e.par}`)).toEqual(["1:0 Orgue par 0", "2:0 Cor par 0"]);
  });

  it("« refuser » NOMME LES RANGS PRIS, une fois chacun", () => {
    expect(planifierRangs(dossier, "refuser").doublons).toEqual(["0.0"]);
    expect(planifierRangs([[p("0.1", "a")], [p("0.2", "b")]], "refuser").doublons).toEqual([]);
  });

  it("LAISSE DEUX PRESETS D'UN MÊME FICHIER AU MÊME RANG, et écarte en le disant un kit sans programme libre", () => {
    const double = [[p("0.0", "A"), p("0.0", "A bis")]];
    expect(ecrits(double, planifierRangs(double, "banque"))).toEqual(["0.0 A", "0.0 A bis"]);
    const kits = [Array.from({ length: 128 }, (_, k) => p(`128.${k}`, `K${k}`)), [p("128.0", "De trop")]];
    const plan = planifierRangs(kits, "preset");
    expect(plan.ecartes.map((e) => `${e.nom} par ${e.par}`)).toEqual(["De trop par null"]);
    expect(ecrits(kits, plan)).toHaveLength(128);
  });
});
