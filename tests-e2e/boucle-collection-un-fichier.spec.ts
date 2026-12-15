// tests-e2e/boucle-collection-un-fichier.spec.ts — Un dossier rassemblé en un seul fichier, de bout en bout.
//
// CE QUI NE SE TESTE PAS AILLEURS : le lot lit le dossier dans l'ordre demandé, exécute le graphe une
// fois par fichier, et la fin écrit au fil par les trois appels du pont. Le navigateur n'a pas de
// processus principal : une fausse `window.api` tient un disque en mémoire, avec les règles des
// canaux réels (créer remplace, ajouter exige le fichier, réécrire n'allonge pas). Trois pistes aux
// noms numérotés, chacune à sa hauteur, dont une mono à 48 kHz : le moteur la porte à la fréquence de
// travail, et la fin la passe en stéréo.
import { test, expect } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5302);

/** Les pistes du dossier d'entrée : nom, fréquence d'échantillonnage, canaux, trames, hauteur. */
const PISTES = [
  { nom: "Piste 10.wav", sr: 44100, canaux: 2, trames: 22050, hz: 880 },
  { nom: "Piste 2.wav", sr: 48000, canaux: 1, trames: 24000, hz: 440 },
  { nom: "Piste 1.wav", sr: 44100, canaux: 2, trames: 33075, hz: 220 },
];

const FAUSSE_API = ([pistes, illisibles]: [typeof PISTES, string[]]) => {
  const wav = (p: typeof PISTES[number]) => {
    const n = p.trames, octets = n * p.canaux * 2;
    const buf = new ArrayBuffer(44 + octets), v = new DataView(buf);
    const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + octets, true); w(8, "WAVE"); w(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, p.canaux, true);
    v.setUint32(24, p.sr, true); v.setUint32(28, p.sr * p.canaux * 2, true); v.setUint16(32, p.canaux * 2, true);
    v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, octets, true);
    for (let i = 0; i < n; i++) for (let c = 0; c < p.canaux; c++) {
      v.setInt16(44 + (i * p.canaux + c) * 2, Math.round(Math.sin(2 * Math.PI * p.hz * i / p.sr) * 12000), true);
    }
    return new Uint8Array(buf);
  };
  const disque = new Map<string, Uint8Array>();
  (window as any).__disque = disque;
  (window as any).api = {
    lireDossier: async (chemin: string) => String(chemin).includes("entree")
      ? pistes.map((p) => ({ nom: p.nom, chemin: `C:/entree/${p.nom}` }))
      : [...disque.keys()].map((c) => ({ nom: c.split("/").pop(), chemin: c })),
    lireFichierAudio: async (chemin: string) => {
      const p = pistes.find((x) => String(chemin).endsWith(x.nom))!;
      // Un fichier illisible : des octets qui ne sont pas un son, et le début de boucle échoue.
      if (illisibles.includes(p.nom)) return { url: `data:audio/wav;base64,${btoa("pas un son")}`, nom: p.nom };
      const octets = wav(p);
      let bin = "";
      for (let i = 0; i < octets.length; i++) bin += String.fromCharCode(octets[i]);
      return { url: `data:audio/wav;base64,${btoa(bin)}`, donnees: octets, nom: p.nom };
    },
    ecrireFichier: async (chemin: string, o: Uint8Array) => { disque.set(chemin, new Uint8Array(o)); return chemin; },
    ajouterAuFichier: async (chemin: string, o: Uint8Array) => {
      const f = disque.get(chemin);
      if (!f) return null;
      const g = new Uint8Array(f.length + o.length); g.set(f); g.set(o, f.length); disque.set(chemin, g);
      return chemin;
    },
    reecrireDansFichier: async (chemin: string, position: number, o: Uint8Array) => {
      const f = disque.get(chemin);
      if (!f || position + o.length > f.length) return null;
      f.set(o, position);
      return chemin;
    },
    // LE LOT AU PRINCIPAL (D72-A, D73-A) : un nom de travail, renommé sur la cible à la fin du lot.
    ouvrirLot: async (cible: string) => {
      const travail = String(cible).replace(/\.wav$/i, ".attic-lot.wav");
      (window as any).__lots = { ...(window as any).__lots, [cible]: travail };
      return { id: cible, travail };
    },
    avancerLot: async () => true,
    cloreLot: async (id: string, achever: boolean) => {
      const travail = (window as any).__lots?.[id];
      const f = travail ? disque.get(travail) : undefined;
      if (!f) return { etat: "vide" };
      if (!achever) return { etat: "arrete" };
      disque.set(id, f);
      disque.delete(travail);
      return { etat: "acheve" };
    },
    choisirDossier: async () => null,
  };
};

const graphe = (ordre: string) => ({
  nodes: [
    { id: "d", position: { x: 0, y: 0 }, data: { ficheId: "boucle-collection-debut", parametres: { Dossier: "C:/entree", Ordre: ordre } } },
    { id: "f", position: { x: 400, y: 0 }, data: { ficheId: "boucle-collection-fin-un-fichier", parametres: { "Dossier sortie": "C:/sortie", Nom: "compilation" } } },
    // Le nœud ne montre que son message : le journal, sa sortie, se lit sur un affichage de texte.
    { id: "txt", position: { x: 800, y: 0 }, data: { ficheId: "sortie-texte", parametres: {} } },
  ],
  edges: [
    { id: "e1", source: "d", target: "f", sourceHandle: "out:0", targetHandle: "in:0" },
    { id: "e2", source: "f", target: "txt", sourceHandle: "out:0", targetHandle: "in:0" },
  ],
});

/** Vrai quand chaque hauteur relevée est à 2 Hz au plus de l'attendue : un segment de k périodes
 *  compte 2k − 1 changements de signe, et non 2k, d'où 219 pour 220. */
const hauteursProches = (relevees: number[], attendues: number[]) =>
  relevees.length === attendues.length && relevees.every((h, i) => Math.abs(h - attendues[i]) <= 2);

async function lancer(page: any, ordre: string, illisibles: string[] = [], longueurs = [33075, 22050, 22050]) {
  await page.addInitScript(FAUSSE_API, [PISTES, illisibles]);
  await page.addInitScript(([g]: string[]) => { localStorage.setItem("attic-encours", g); }, [JSON.stringify(graphe(ordre))]);
  await page.goto(devUrl);
  await page.waitForSelector(".attic-app", { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll(".react-flow__node").length >= 3, { timeout: 15000 });
  await page.click(".attic-btn-lancer");
  await page.waitForFunction(() => {
    const f = document.querySelector('.react-flow__node[data-id="f"]');
    return !!f?.querySelector(".attic-node-statut-puce.termine, .attic-node-statut-puce.erreur")
      && !document.querySelector(".attic-btn-arreter");
  }, null, { timeout: 90000 });
  // LE FICHIER EST LU DANS LA PAGE, et seul un résumé en sort : un retour de plusieurs centaines de
  // kilooctets fige Playwright sans erreur.
  return page.evaluate(([longueurs]: [number[]]) => {
    const f: Uint8Array | undefined = (window as any).__disque.get("C:/sortie/compilation.wav");
    if (!f) return { fichier: false } as any;
    const v = new DataView(f.buffer, f.byteOffset, f.byteLength);
    const canaux = v.getUint16(22, true), sr = v.getUint32(24, true), bits = v.getUint16(34, true);
    const donnees = v.getUint32(40, true);
    const pas = canaux * bits / 8;
    // La hauteur de chaque morceau, par les passages à zéro du canal gauche.
    const lire = (i: number) => {
      const o = 44 + i * pas;
      const x = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16);
      return x & 0x800000 ? x - 0x1000000 : x;
    };
    const hauteurs: number[] = [];
    let debut = 0;
    for (const n of longueurs) {
      let passages = 0;
      for (let i = debut + 1; i < debut + n; i++) if ((lire(i - 1) < 0) !== (lire(i) < 0)) passages++;
      hauteurs.push(Math.round(passages / 2 / (n / sr)));
      debut += n;
    }
    return {
      fichier: true, canaux, sr, bits, donnees, taille: f.length, riff: v.getUint32(4, true), hauteurs,
      message: (document.querySelector('.react-flow__node[data-id="f"]') as HTMLElement).innerText.replace(/\s+/g, " "),
      statut: document.querySelector('.react-flow__node[data-id="f"] .attic-node-statut-puce')?.className ?? "",
      journal: ((document.querySelector('[data-id="txt"] textarea') as HTMLTextAreaElement | null)?.value
        ?? document.querySelector('[data-id="txt"] pre')?.textContent ?? "").replace(/\s+/g, " "),
    };
  }, [longueurs]);
}

test.describe("boucle collection, un seul fichier", () => {
  test("L'ORDRE NUMÉRIQUE, LE FORMAT DU PREMIER, ET UN WAV COMPLET", async ({ page }) => {
    test.setTimeout(180000);
    const r = await lancer(page, "Numérique");
    console.log(JSON.stringify({ ...r, journal: r.journal?.slice(0, 400) }));
    expect(r.fichier).toBe(true);
    // Le premier joint est « Piste 1 », stéréo : il fixe les canaux, en 24 bits par défaut, à la
    // fréquence de travail du projet.
    expect([r.canaux, r.sr, r.bits]).toEqual([2, 44100, 24]);
    // Piste 1, puis Piste 2, que le moteur a portée de 48 à 44,1 kHz en sortie du début (24 000 trames
    // deviennent 22 050) et que la fin passe en stéréo, puis Piste 10.
    expect(r.donnees).toBe((33075 + 22050 + 22050) * 6);
    expect(r.taille).toBe(44 + r.donnees);
    expect(r.riff).toBe(r.taille - 8);
    // Les hauteurs disent l'ordre : 220, 440, 880 Hz.
    expect(hauteursProches(r.hauteurs, [220, 440, 880]), JSON.stringify(r.hauteurs)).toBe(true);
    expect(r.message).toContain("3/3 · compilation.wav");
    // Le journal : le chemin, puis une ligne par passe, celle de « Piste 2 » disant sa conversion.
    expect(r.journal).toContain("C:/sortie/compilation.wav");
    expect(r.journal).toMatch(/Piste 1\.wav.*Piste 2\.wav.*converti depuis 1 canal.*Piste 10\.wav/);
    expect(r.journal).not.toContain("48000 Hz");
  });

  // LA DERNIÈRE PASSE ÉCHOUE : « Piste 10 » est illisible, et c'est la dernière en ordre numérique.
  // Avant `recoitLesEchecs`, la fin passait « Entrée en erreur » et le journal du lot quittait l'écran.
  test("LA DERNIÈRE PASSE EN ÉCHEC SE NOMME, ET LE JOURNAL RESTE", async ({ page }) => {
    test.setTimeout(180000);
    const r = await lancer(page, "Numérique", ["Piste 10.wav"], [33075, 22050]);
    console.log(JSON.stringify({ ...r, journal: r.journal?.slice(0, 400) }));
    expect(r.fichier).toBe(true);
    // Piste 1 et Piste 2 seules : rien de la passe en échec n'est écrit.
    expect(r.donnees).toBe((33075 + 22050) * 6);
    expect(hauteursProches(r.hauteurs, [220, 440]), JSON.stringify(r.hauteurs)).toBe(true);
    expect(r.statut).toContain("termine");
    expect(r.message).toContain("3/3 non joint : la passe a échoué en amont");
    expect(r.journal).toMatch(/Piste 1\.wav.*Piste 2\.wav.*Piste 10\.wav — non joint : la passe a échoué en amont/);
  });

  test("ET L'ALPHABÉTIQUE MET « Piste 10 » AVANT « Piste 2 »", async ({ page }) => {
    test.setTimeout(180000);
    const r = await lancer(page, "Alphabétique");
    expect(r.fichier).toBe(true);
    // Piste 1 (33 075 trames), Piste 10 (22 050), Piste 2 (22 050 après conversion).
    expect(hauteursProches(r.hauteurs, [220, 880, 440]), JSON.stringify(r.hauteurs)).toBe(true);
  });
});
