// tests-e2e/ecrire-metadonnees-audio.spec.ts — La sortie Audio d'« Écrire les métadonnées » se
// branche et se joue, et le bouton de la vue livre le fichier réécrit.
//
// L'erreur relevée le 2026-12-17 était une sortie « Fichier » : aucun lecteur ne la jouait, et
// aucun câble ne pouvait la mener à « Sortie audio ». Le graphe d'essai branche donc les deux, et
// contrôle le lecteur du nœud, le fichier offert au téléchargement et l'état de la sortie aval.
import { test, expect } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";
import { etatDesNoeuds, semerEtLancer } from "./pilote-graphe";

const devUrl = serveurDeVerification(5301);

/** Un WAV mono 16 bits à 44,1 kHz, 0,5 s, silencieux à part une sinusoïde douce. */
function wavEssai(): Buffer {
  const sr = 44100, n = Math.round(sr * 0.5);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVE", 8);
  b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * 8000), 44 + i * 2);
  return b;
}

test.describe("Écrire les métadonnées : sortie audio et fichier réécrit", () => {
  test("le son passe à Sortie audio et le bouton livre le fichier aux métadonnées écrites", async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() => localStorage.setItem("attic-lang", "fr"));
    const graphe = {
      nodes: [
        { id: "texte", position: { x: 0, y: 0 }, data: { ficheId: "source-texte", parametres: { Texte: "Titre : Prise\nArtiste : Fabien" } } },
        { id: "ecrire", position: { x: 360, y: 0 }, data: { ficheId: "ecrire-metadonnees-audio", parametres: { Chemin: "" } } },
        { id: "sortie", position: { x: 720, y: 0 }, data: { ficheId: "sortie-audio", parametres: { Volume: 100 } } },
      ],
      edges: [
        { id: "e1", source: "texte", target: "ecrire", sourceHandle: "out:0", targetHandle: "in:0" },
        { id: "e2", source: "ecrire", target: "sortie", sourceHandle: "out:0", targetHandle: "in:0" },
      ],
    };
    const source = wavEssai();
    await semerEtLancer(page, devUrl, JSON.stringify(graphe), {
      avantDeLancer: async (p) => {
        await p.locator('.react-flow__node[data-id="ecrire"] input[type=file][accept="audio/*"]')
          .setInputFiles({ name: "prise.wav", mimeType: "audio/wav", buffer: source });
        await expect(p.locator('.react-flow__node[data-id="ecrire"]')).toContainText("prise.wav");
      },
    });

    const etats = await etatDesNoeuds(page);
    expect(etats).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "ecrire", statut: "termine", message: "2 champ(s) écrit(s) dans WAV." }),
      expect.objectContaining({ id: "sortie", statut: "termine" }),
    ]));
    await expect(page.locator('.react-flow__node[data-id="ecrire"] audio')).toHaveCount(1);
    await expect(page.locator('.react-flow__node[data-id="sortie"] audio')).toHaveCount(1);

    const lien = page.locator('.react-flow__node[data-id="ecrire"] a.attic-node-fichier-btn');
    await expect(lien).toHaveCount(1);
    await expect(lien).toContainText("Enregistrer le fichier");
    const href = await lien.getAttribute("href");
    expect(href).toMatch(/^blob:/);
    const resultat = await page.evaluate(async (u) => {
      const b = new Uint8Array(await (await fetch(u)).arrayBuffer());
      return { taille: b.length, texte: new TextDecoder().decode(b) };
    }, href!);
    // Le bloc LIST/INFO réécrit porte le titre et l'artiste, et le fichier a grandi des blocs ajoutés.
    expect(resultat.taille).toBeGreaterThan(source.length);
    expect(resultat.texte).toContain("INAM");
    expect(resultat.texte).toContain("Prise");
    expect(resultat.texte).toContain("IART");
    expect(resultat.texte).toContain("Fabien");
    expect(resultat.texte).toContain("TIT2");
    expect(resultat.texte).toContain("TPE1");
  });
});
