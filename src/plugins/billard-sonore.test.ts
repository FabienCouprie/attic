// plugins/billard-sonore.test.ts — La fiche « Billard sonore » : billes, chocs, séquence et audio.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { estSequence, type Sequence } from "../audio/sequence";
import { COULEURS_BILLARD } from "../audio/billard-sonore";
import { frequenceDeNoteMidi } from "../audio/commun";
import { gainDeNote, rendreSequence } from "../audio/midi-sequence";
import { fiches } from "./billard-sonore";
import type { AffichageAnimation } from "./formes-des-canaux";

const fiche = fiches.find((f) => f.id === "billard-sonore")!;

async function lancer(parametres: Record<string, string | number> = {}) {
  return fiche.executer(ctxDEssai([], parametres, { ficheId: "billard-sonore" }) as never);
}

async function avecLangue<T>(langue: string, f: () => Promise<T>): Promise<T> {
  const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (c: string) => (c === "attic-lang" ? langue : null), setItem: () => {} },
    configurable: true, writable: true,
  });
  try { return await f(); } finally {
    if (avant) Object.defineProperty(globalThis, "localStorage", avant);
    else delete (globalThis as unknown as Record<string, unknown>).localStorage;
  }
}

describe("la fiche Billard sonore", () => {
  it("déclare un générateur sans entrée, les mêmes réglages que Rebond sonore et le nombre de billes", () => {
    expect(fiche.nom).toBe("Billard sonore");
    expect(fiche.nomEn).toBe("Sound Billiards");
    expect(fiche.univers).toBe("Autres");
    expect(fiche.famille).toBe("Génération");
    expect(fiche.entrees).toEqual([]);
    expect(fiche.sorties.map((s) => s.type)).toEqual(["sequence", "audio"]);
    const billes = fiche.parametres.find((p) => p.nom === "Billes")!;
    expect(billes.type).toBe("curseur");
    expect(billes.plage).toEqual([2, 10]);
    expect(billes.defaut).toBe(4);
    const vitesse = fiche.parametres.find((p) => p.nom === "Vitesse")!;
    expect(vitesse.options).toEqual(["Aléatoire", "Décroissante", "Croissante"]);
    expect(vitesse.optionIds).toEqual(["aleatoire", "decroissante", "croissante"]);
    const duree = fiche.parametres.find((p) => p.nom === "Durée")!;
    expect(duree.plage).toEqual([10, 60]);
    expect(duree.defaut).toBe(30);
    expect(fiche.parametres.find((p) => p.nom === "Graine")?.graine).toBe(true);
    for (const terme of ["Billes", "Vitesse", "Aléatoire", "Décroissante", "Croissante", "Durée", "Graine", "Séquence", "Audio"]) {
      expect(fiche.notice).toContain(terme);
    }
    for (const terme of ["Balls", "Speed", "Random", "Decreasing", "Increasing", "Duration", "Seed", "Sequence", "Audio"]) {
      expect(fiche.noticeEn).toContain(terme);
    }
  });

  it("rend une séquence, son audio et une animation à quatre billes de couleurs distinctes", async () => {
    const r = await lancer({ Graine: 1, Durée: 10, Billes: 4 });
    expect(r.erreur).toBeUndefined();
    const [sequence, audio] = r.valeurs as [Sequence, AudioBuffer];
    expect(estSequence(sequence)).toBe(true);
    expect(sequence.duree).toBe(10);
    expect(sequence.notes.length).toBeGreaterThan(5);
    expect(audio).toBeInstanceOf(AudioBuffer);
    expect(audio.duration).toBeGreaterThanOrEqual(10);
    expect(audio.duration).toBeLessThan(10.1);
    const svg = (r.affichage as AffichageAnimation).animationSvg!;
    expect(svg).toContain("<svg");
    expect(svg.match(/class="billard-bille"/g)?.length).toBe(4);
    for (const couleur of COULEURS_BILLARD.slice(0, 4)) expect(svg).toContain(`fill="${couleur}"`);
    expect(r.message).toMatch(/^4 billes · \d+ impacts · 10\.0 s · graine 1$/);
  });

  it("rejoue la même chose à graine égale, et chaque réglage change le résultat", async () => {
    const a = await lancer({ Graine: 42, Durée: 10, Billes: 4 });
    const b = await lancer({ Graine: 42, Durée: 10, Billes: 4 });
    expect(a.valeurs[0]).toEqual(b.valeurs[0]);
    const autreGraine = await lancer({ Graine: 43, Durée: 10, Billes: 4 });
    expect(autreGraine.valeurs[0]).not.toEqual(a.valeurs[0]);

    const deux = await lancer({ Graine: 42, Durée: 10, Billes: 2 });
    const six = await lancer({ Graine: 42, Durée: 10, Billes: 6 });
    expect((deux.affichage as AffichageAnimation).animationSvg!.match(/class="billard-bille"/g)?.length).toBe(2);
    expect((six.affichage as AffichageAnimation).animationSvg!.match(/class="billard-bille"/g)?.length).toBe(6);
    expect(six.message).toMatch(/^6 billes/);
    expect(deux.valeurs[0]).not.toEqual(six.valeurs[0]);

    const decroissante = await lancer({ Graine: 42, Durée: 10, Billes: 4, Vitesse: "Décroissante" });
    const croissante = await lancer({ Graine: 42, Durée: 10, Billes: 4, Vitesse: "Croissante" });
    expect(decroissante.valeurs[0]).not.toEqual(a.valeurs[0]);
    expect(croissante.valeurs[0]).not.toEqual(a.valeurs[0]);

    const longue = await lancer({ Graine: 42, Durée: 60, Billes: 4 });
    expect((longue.valeurs[0] as Sequence).duree).toBe(60);
    expect((longue.valeurs[1] as AudioBuffer).duration).toBeGreaterThanOrEqual(60);
  });

  // LE RENDU, ET NON LA SEULE SÉQUENCE : c'est au rendu que deux notes se fondaient en une.
  it("fait entendre les deux notes d'un choc entre deux billes tombées sur le même demi-ton", async () => {
    // Graine 21 : à 0,391 s, 454 et 477 Hz, la touche 70 pour toutes deux, et aucune autre note à 130 ms
    // autour. Fondues, elles ne rendaient que la seconde.
    const r = await lancer({ Graine: 21, Durée: 10, Billes: 4 });
    const [sequence, audio] = r.valeurs as [Sequence, AudioBuffer];
    const choc = sequence.notes.filter((n) => Math.abs(n.debut - 0.391) < 0.001);
    expect(choc).toHaveLength(2);
    expect(Math.round(choc[0].note)).toBe(Math.round(choc[1].note));
    // Chaque note rendue seule, au volume d'écoute du nœud (80) et au timbre sinus, puis les deux additionnées.
    const seules = await Promise.all(choc.map((n) =>
      rendreSequence([n], "FM/Oscillateurs", 80, undefined, undefined, undefined, "pur", 10)));
    const sr = audio.sampleRate;
    const x = audio.getChannelData(0);
    const [a, b] = seules.map((s) => s.getChannelData(0));
    let ecart = 0, crete = 0;
    for (let i = Math.floor(choc[0].debut * sr); i < Math.ceil((choc[0].debut + 0.13) * sr); i++) {
      ecart = Math.max(ecart, Math.abs(x[i] - (a[i] + b[i])));
      crete = Math.max(crete, Math.abs(a[i] + b[i]));
    }
    expect(crete).toBeGreaterThan(0.3);
    expect(ecart).toBeLessThan(1e-5);
  });

  it("éteint sans saut une note arrêtée par l'impact suivant de sa bille", async () => {
    // Graine 2 : cinq notes s'arrêtent avant leurs 120 ms, la plus courte après 8,6 ms, et deux sous une
    // autre hauteur, 753 puis 219 Hz à 1,707 s, 453 puis 165 Hz à 8,800 s.
    const r = await lancer({ Graine: 2, Durée: 10, Billes: 4 });
    const [sequence, audio] = r.valeurs as [Sequence, AudioBuffer];
    const coupees = sequence.notes.filter((n) => n.fin < n.debut + 0.1199);
    expect(coupees.length).toBeGreaterThanOrEqual(5);
    const suivante = (n: Sequence["notes"][number]) => sequence.notes.find((m) => m.voix === n.voix && m.debut === n.fin)!;
    expect(coupees.filter((n) => Math.round(suivante(n).note) !== Math.round(n.note)).length).toBeGreaterThanOrEqual(2);
    // Le plus grand pas permis entre deux échantillons : pour chaque note qui sonne, la pente de son onde et
    // celle de l'enveloppe commune, qui ne monte ni ne descend plus vite que son attaque de 20 ms ; le double,
    // comme dans `audio/enveloppe-de-note.test.ts`. Le gain d'une note est celui de `gainDeNote`.
    const sr = audio.sampleRate;
    const gain = gainDeNote(100, 80);
    const x = audio.getChannelData(0);
    const sauts: string[] = [];
    for (let i = 1; i < x.length; i++) {
      const t = i / sr;
      let permis = 1e-6;
      for (const n of sequence.notes) {
        if (n.debut > t + 2 / sr || n.fin < t - 2 / sr) continue;
        permis += 2 * gain * ((2 * Math.PI * frequenceDeNoteMidi(n.note)) / sr + 1 / (0.02 * sr));
      }
      const pas = Math.abs(x[i] - x[i - 1]);
      if (pas > permis) sauts.push(`${t.toFixed(4)} s : ${pas.toFixed(4)} pour ${permis.toFixed(4)} permis`);
    }
    expect(sauts).toEqual([]);
  });

  it("tire une graine au sort quand elle vaut zéro, et écrit son message en anglais", async () => {
    const r = await lancer({ Graine: 0, Durée: 10, Billes: 3 });
    expect(r.message).toMatch(/· graine \d+$/);
    expect(r.message).not.toContain("graine 0");
    const en = await avecLangue("en", () => lancer({ Graine: 1, Durée: 10, Billes: 4 }));
    expect(en.message).toMatch(/^4 balls · \d+ hits · 10\.0 s · seed 1$/);
  });
});
