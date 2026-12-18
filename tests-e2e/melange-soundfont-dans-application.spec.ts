// tests-e2e/melange-soundfont-dans-application.spec.ts — Le mélange rendu, écouté et réglé en direct.
//
// Le cas unitaire tient les poids et le mélange ; celui-ci exerce le chemin réel dans Chromium : un
// MIDI engendré en amont, les trois couches rendues au SoundFont global, le point rouge déplacé
// pendant que le lecteur vivant joue, puis l'arrêt quand un réglage change les couches.
import { expect, test } from "@playwright/test";

import { etatDesNoeuds, relancerEtAttendre, semerEtLancer } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5313);

const GRAPHE = JSON.stringify({
  nodes: [
    {
      id: "source", type: "atelier", position: { x: 0, y: 100 },
      data: {
        ficheId: "melodie-aleatoire",
        parametres: {
          "Clé": "Do", "Gamme": "Majeur", "Signature temporelle": "4/4",
          "Tempo": 120, "Mesures": 4, "Volume": 80, "Graine": 1,
          "Synthèse": "FM/Oscillateurs", "Instrument": 0,
        },
      },
    },
    {
      id: "melange", type: "atelier", position: { x: 420, y: 100 },
      data: {
        ficheId: "melange-soundfont",
        parametres: { "Son 1": 0, "Son 2": 48, "Son 3": 73, "Volume": 80, "Position": "50:50" },
      },
    },
  ],
  edges: [
    { id: "e-midi", source: "source", sourceHandle: "out:1", target: "melange", targetHandle: "in:0", type: "arete-personnalisee" },
  ],
});

/** Le journal des nœuds Web Audio vivants, posé avant le chargement de l'application. */
interface JournalAudio {
  sources: { starts: number[]; stops: number }[];
  gains: number[];
  evenements: { valeur: number; constante: number }[];
}
declare global {
  interface Window {
    __audioMElange?: {
      sources: { starts: number[]; stops: number }[];
      gains: { gain: AudioParam }[];
      evenements: { valeur: number; constante: number }[];
    };
  }
}

async function lireAudio(page: import("@playwright/test").Page): Promise<JournalAudio> {
  return await page.evaluate(() => {
    const r = window.__audioMElange;
    if (!r) return { sources: [], gains: [], evenements: [] };
    return {
      sources: r.sources.map((s) => ({ starts: [...s.starts], stops: s.stops })),
      gains: r.gains.map((g) => g.gain.value),
      evenements: r.evenements.map((e) => ({ ...e })),
    };
  });
}

test.describe("le mélange SoundFont dans l'application", () => {
  test.setTimeout(240_000);

  test("joue, déplace le point rouge en direct, enregistre Position et arrête au changement de son", async ({ page }) => {
    await page.addInitScript(() => {
      const brut = { sources: [] as { starts: number[]; stops: number }[], gains: [] as { gain: AudioParam }[], evenements: [] as { valeur: number; constante: number }[] };
      window.__audioMElange = brut;
      const creerGain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function () {
        const g = creerGain.call(this);
        brut.gains.push({ gain: g.gain });
        return g;
      };
      const creerSource = AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource = function () {
        const s = creerSource.call(this);
        const entree = { starts: [] as number[], stops: 0 };
        const demarrer = s.start.bind(s);
        s.start = (...args: unknown[]) => {
          entree.starts.push(Number(args[0] ?? this.currentTime));
          return (demarrer as (...a: unknown[]) => void)(...args);
        };
        const arreter = s.stop.bind(s);
        s.stop = (...args: unknown[]) => {
          entree.stops++;
          return (arreter as (...a: unknown[]) => void)(...args);
        };
        brut.sources.push(entree);
        return s;
      };
      const cible = AudioParam.prototype.setTargetAtTime;
      AudioParam.prototype.setTargetAtTime = function (valeur: number, debut: number, constante: number) {
        brut.evenements.push({ valeur, constante });
        return cible.call(this, valeur, debut, constante);
      };
    });

    await semerEtLancer(page, devUrl, GRAPHE, { delaiRunMs: 180_000 });
    const etats = await etatDesNoeuds(page);
    const melange = etats.find((e) => e.id === "melange");
    expect(melange?.statut, melange?.cause ?? melange?.message ?? "").toBe("termine");
    expect(melange?.message).toContain("Mélange SoundFont");

    const zone = page.locator('[data-id="melange"] .melange-soundfont-zone');
    await expect(zone).toBeVisible();
    expect(await zone.locator("circle.melange-soundfont-jaune").count()).toBe(3);
    const rouge = page.locator('[data-id="melange"] .melange-soundfont-rouge');
    expect(await rouge.evaluate((el) => (el as HTMLElement).style.left)).toBe("50%");
    expect(await rouge.evaluate((el) => (el as HTMLElement).style.top)).toBe("50%");

    const bouton = page.locator('[data-id="melange"] .melange-soundfont-ecouter');
    await expect(bouton).toBeEnabled();
    await bouton.click();
    await expect(bouton).toHaveText("Arrêter");
    const apresClic = await lireAudio(page);
    expect(apresClic.sources).toHaveLength(3);
    for (const s of apresClic.sources) expect(s.starts).toHaveLength(1);
    expect(Math.max(...apresClic.sources.map((s) => s.starts[0])) - Math.min(...apresClic.sources.map((s) => s.starts[0]))).toBeLessThan(1e-6);
    expect(apresClic.gains[0]).toBeCloseTo(0.3, 5);
    for (const g of apresClic.gains.slice(1, 4)) expect(g).toBeCloseTo(1 / 3, 5);

    const boite = await zone.boundingBox();
    expect(boite).not.toBeNull();
    const cx = boite!.x + boite!.width / 2;
    const cy = boite!.y + boite!.height / 2;
    const sommetY = boite!.y + boite!.height * 0.14;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, sommetY, { steps: 8 });
    await expect.poll(async () => (await lireAudio(page)).evenements.length).toBeGreaterThanOrEqual(3);
    const pendant = await lireAudio(page);
    expect(pendant.sources).toHaveLength(3);
    for (const s of pendant.sources) expect(s.starts).toHaveLength(1);
    const poidsFinaux = pendant.evenements.slice(-3).map((e) => e.valeur);
    expect(Math.max(...poidsFinaux)).toBeGreaterThan(0.95);
    expect(Math.min(...poidsFinaux)).toBeLessThan(0.05);
    expect(pendant.evenements.every((e) => e.constante === 0.02)).toBe(true);

    await page.mouse.up();
    await expect.poll(async () => (await etatDesNoeuds(page)).find((e) => e.id === "melange")?.statut)
      .toBe("attente");
    await expect(bouton).toHaveText("Arrêter");
    const apresRelachement = await lireAudio(page);
    expect(apresRelachement.sources).toHaveLength(3);
    for (const s of apresRelachement.sources) {
      expect(s.starts).toHaveLength(1);
      expect(s.stops).toBe(0);
    }
    const pose = await rouge.evaluate((el) => {
      const st = (el as HTMLElement).style;
      return { gauche: Number.parseFloat(st.left), haut: Number.parseFloat(st.top) };
    });
    expect(pose.gauche).toBeCloseTo(50, 0);
    expect(pose.haut).toBeLessThan(20);
    expect(pose.haut).toBeGreaterThan(10);

    // Relancer le nœud à la même signature reconstruit les couches sans couper l'écoute.
    await relancerEtAttendre(page, { delaiRunMs: 180_000 });
    expect((await etatDesNoeuds(page)).find((e) => e.id === "melange")?.statut).toBe("termine");
    await expect(bouton).toHaveText("Arrêter");
    const apresRelance = await lireAudio(page);
    expect(apresRelance.sources).toHaveLength(3);
    for (const s of apresRelance.sources) {
      expect(s.starts).toHaveLength(1);
      expect(s.stops).toBe(0);
    }

    // Changer un son périme les couches : l'écoute s'arrête et le bouton attend un nouveau lancement.
    await page.locator('[data-id="melange"]').dispatchEvent("click");
    const inspecteur = page.locator('.inspecteur[data-noeud="melange"]');
    await inspecteur.waitFor();
    await page.locator('.inspecteur[data-noeud="melange"] select.inspecteur-sf2').first().selectOption("48");
    await expect(bouton).toHaveText("Écouter");
    await expect(bouton).toBeDisabled();
    await expect(page.locator('[data-id="melange"] .melange-soundfont-indice')).toContainText("Réglages modifiés");
    const apresChangement = await lireAudio(page);
    expect(apresChangement.sources.reduce((n, s) => n + s.stops, 0)).toBeGreaterThanOrEqual(3);
  });
});
