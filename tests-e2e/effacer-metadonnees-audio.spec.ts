// tests-e2e/effacer-metadonnees-audio.spec.ts — « Effacer les métadonnées » dans l'application : le
// fichier nettoyé ne garde que son son, et « Métadonnées audio » n'y lit plus aucune étiquette.
//
// Demandé par Fabien le 2026-12-22. Chaque format passe deux fois. Le premier graphe efface et rend le
// fichier par le bouton de la vue. Le second relit la source et ce fichier avec « Métadonnées audio »,
// côte à côte, et la capture qu'il laisse dans le dossier de sortie de Playwright le montre. Pour le
// MP3, le navigateur décode aussi la source et le fichier nettoyé : il doit rendre les mêmes
// échantillons, ce qui prouve que la trame Info gardée dit toujours le délai et le bourrage.
import { test, expect, type Page } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";
import { etatDesNoeuds, semerEtLancer } from "./pilote-graphe";
import { Mp3Encoder } from "../src/audio/lame";

const devUrl = serveurDeVerification(5316);

const SR = 44100;
const N = Math.round(SR * 0.5);
const SECRETS = ["Titre secret", "Artiste secret", "Commentaire secret", "Studio secret", "Projet secret"];

function sinus(): Int16Array {
  return Int16Array.from({ length: N }, (_, i) => Math.round(Math.sin(2 * Math.PI * 440 * i / SR) * 8000));
}

function bloc(id: string, donnees: Buffer): Buffer {
  const tete = Buffer.alloc(8);
  tete.write(id, 0, "latin1");
  tete.writeUInt32LE(donnees.length, 4);
  return Buffer.concat([tete, donnees, Buffer.alloc(donnees.length % 2)]);
}

/** Une étiquette ID3v2.3 qui porte un titre et un artiste. */
function id3v23(): Buffer {
  const trame = (id: string, texte: string) => {
    const corps = Buffer.concat([Buffer.from([0]), Buffer.from(texte, "latin1")]);
    const t = Buffer.alloc(10);
    t.write(id, 0, "latin1"); t.writeUInt32BE(corps.length, 4);
    return Buffer.concat([t, corps]);
  };
  const corps = Buffer.concat([trame("TIT2", SECRETS[0]), trame("TPE1", SECRETS[1]), trame("COMM", `fra\0${SECRETS[2]}`)]);
  const t = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) t[9 - i] = (corps.length >> (7 * i)) & 0x7f;
  return Buffer.concat([t, corps]);
}

/** L'étiquette ID3v1 de 128 octets qui termine un fichier. */
function id3v1(): Buffer {
  const b = Buffer.alloc(128);
  b.write("TAG", 0, "latin1"); b.write(SECRETS[0], 3, "latin1"); b.write(SECRETS[1], 33, "latin1");
  return b;
}

/** Un WAV mono 16 bits qui porte LIST/INFO, bext, iXML, id3 et smpl, puis une ID3v1 hors du RIFF. */
function wavEtiquete(): { fichier: Buffer; donnees: Buffer } {
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(1, 2); fmt.writeUInt32LE(SR, 4);
  fmt.writeUInt32LE(SR * 2, 8); fmt.writeUInt16LE(2, 12); fmt.writeUInt16LE(16, 14);
  const info = Buffer.concat([Buffer.from("INFO"), bloc("INAM", Buffer.from(`${SECRETS[0]}\0`)),
    bloc("IART", Buffer.from(`${SECRETS[1]}\0`)), bloc("ICMT", Buffer.from(`${SECRETS[2]}\0`))]);
  const bext = Buffer.alloc(602);
  bext.write(SECRETS[2], 0, "latin1"); bext.write(SECRETS[3], 256, "latin1");
  const smpl = Buffer.alloc(36);
  smpl.writeUInt32LE(0x01000047, 0); smpl.writeUInt32LE(60, 12);
  const donnees = Buffer.from(sinus().buffer);
  const corps = Buffer.concat([Buffer.from("WAVE"), bloc("fmt ", fmt), bloc("LIST", info), bloc("bext", bext),
    bloc("iXML", Buffer.from(`<BWFXML><PROJECT>${SECRETS[4]}</PROJECT></BWFXML>`)), bloc("id3 ", id3v23()),
    bloc("smpl", smpl), bloc("data", donnees)]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, "latin1"); riff.writeUInt32LE(corps.length, 4);
  return { fichier: Buffer.concat([riff, corps, id3v1()]), donnees };
}

/** CRC-16/ARC bit à bit, celui de l'en-tête LAME. */
function crc16(o: Buffer): number {
  let c = 0;
  for (const octet of o) {
    c ^= octet;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1;
  }
  return c;
}

/**
 * Un MP3 mono à 128 kbit/s : une ID3v2.3, une trame Info dont l'en-tête LAME dit le délai et le
 * bourrage, les trames de lamejs, une APEv2 et une ID3v1. Rend aussi le son seul, trame Info comprise.
 */
function mp3Etiquete(): { fichier: Buffer; son: Buffer } {
  const enc = new Mp3Encoder(1, SR, 128);
  const trames = Buffer.concat([Buffer.from(enc.encodeBuffer(sinus())), Buffer.from(enc.flush())]);
  let nTrames = 0;
  for (let p = 0; p + 4 <= trames.length; nTrames++) {
    const debit = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320][trames[p + 2] >> 4];
    p += Math.floor(144 * debit * 1000 / SR) + ((trames[p + 2] >> 1) & 1);
  }
  const info = Buffer.alloc(417);
  trames.copy(info, 0, 0, 4);
  info[2] &= ~0x02;
  info.write("Info", 21, "latin1");
  info.writeUInt32BE(0x0f, 25); info.writeUInt32BE(nTrames, 29); info.writeUInt32BE(417 + trames.length, 33);
  for (let i = 0; i < 100; i++) info[37 + i] = Math.floor(i * 256 / 100);
  info.writeUInt32BE(57, 137);
  const q = 141;
  info.write("LAME3.100", q, "latin1");
  info[q + 9] = 0x01; info[q + 10] = 0xaa; info.writeUInt32BE(0x00654321, q + 11);
  info.writeUInt16BE(0x2c1a, q + 15); info.writeUInt16BE(0x4c1a, q + 17); info[q + 19] = 0x25; info[q + 20] = 128;
  const bourrage = nTrames * 1152 - 576 - N;
  info.writeUIntBE((576 << 12) | bourrage, q + 21, 3);
  info.writeUInt16BE(0x0024, q + 26); info.writeUInt32BE(417 + trames.length, q + 28);
  info.writeUInt16BE(crc16(trames), q + 32);
  info.writeUInt16BE(crc16(info.subarray(0, q + 34)), q + 34);
  const item = Buffer.concat([Buffer.alloc(8), Buffer.from(`Title\0${SECRETS[0]}`, "latin1")]);
  item.writeUInt32LE(SECRETS[0].length, 0);
  const ape = Buffer.alloc(32);
  ape.write("APETAGEX", 0, "latin1"); ape.writeUInt32LE(2000, 8);
  ape.writeUInt32LE(item.length + 32, 12); ape.writeUInt32LE(1, 16);
  const son = Buffer.concat([info, trames]);
  return { fichier: Buffer.concat([id3v23(), son, item, ape, id3v1()]), son };
}

const lienDe = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"] a.attic-node-fichier-btn`);
const charger = (page: Page, id: string, nom: string, mimeType: string, buffer: Buffer) =>
  page.locator(`.react-flow__node[data-id="${id}"] input[type=file][accept="audio/*"]`).setInputFiles({ name: nom, mimeType, buffer });
const texteDe = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"] textarea`).inputValue();

/** Les libellés des lignes techniques du lecteur : ce qui décrit le son, et non le fichier. */
const TECHNIQUE = ["Format", "Encodage", "Fréquence", "Canaux", "Profondeur", "Durée", "Débit", "Débit moyen"];
const libellesDe = (texte: string) => texte.split("\n").filter(Boolean).map((l) => l.split(" : ")[0]);

/** Efface `source` dans l'application, vérifie les sorties, et rend le fichier que livre le bouton. */
async function effacer(page: Page, nom: string, type: string, source: Buffer, format: string): Promise<Buffer> {
  const graphe = {
    nodes: [
      { id: "effacer", position: { x: 0, y: 0 }, data: { ficheId: "effacer-metadonnees-audio", parametres: { Chemin: "" } } },
      { id: "sortie", position: { x: 400, y: 0 }, data: { ficheId: "sortie-audio", parametres: { Volume: 100 } } },
      { id: "retire", position: { x: 400, y: 260 }, data: { ficheId: "sortie-texte", parametres: {} } },
    ],
    edges: [
      { id: "e1", source: "effacer", target: "sortie", sourceHandle: "out:0", targetHandle: "in:0" },
      { id: "e2", source: "effacer", target: "retire", sourceHandle: "out:1", targetHandle: "in:0" },
    ],
  };
  await semerEtLancer(page, devUrl, JSON.stringify(graphe), {
    avantDeLancer: async (p) => {
      await charger(p, "effacer", nom, type, source);
      await expect(p.locator('.react-flow__node[data-id="effacer"]')).toContainText(nom);
    },
  });
  const etats = await etatDesNoeuds(page);
  expect(etats.find((e) => e.id === "effacer")).toMatchObject({ statut: "termine" });
  expect(etats.find((e) => e.id === "effacer")?.message).toMatch(new RegExp(`^\\d+ élément\\(s\\) retiré\\(s\\) ou vidé\\(s\\) dans ${format}, \\d+ octet\\(s\\) en moins\\.$`));
  expect(etats.find((e) => e.id === "sortie")).toMatchObject({ statut: "termine" });
  await expect(page.locator('.react-flow__node[data-id="sortie"] audio')).toHaveCount(1);
  expect(await texteDe(page, "retire")).toMatch(/octet\(s\) retiré\(s\)/);
  const lien = lienDe(page, "effacer");
  await expect(lien).toContainText("Enregistrer le fichier");
  const href = (await lien.getAttribute("href"))!;
  expect(href).toMatch(/^blob:/);
  return Buffer.from(await page.evaluate(async (u) => [...new Uint8Array(await (await fetch(u)).arrayBuffer())], href));
}

/** Relit la source et le fichier nettoyé avec « Métadonnées audio », côte à côte, et rend les deux textes. */
async function relire(page: Page, nom: string, type: string, source: Buffer, nettoye: Buffer, capture: string) {
  const lecteur = (id: string, y: number) => ({ id, position: { x: 0, y }, data: { ficheId: "metadonnees-audio", parametres: { Chemin: "" } } });
  // Les zones de texte assez hautes pour que la capture montre chaque ligne, étiquettes comprises.
  const texte = (id: string, y: number) =>
    ({ id, position: { x: 400, y }, width: 420, height: 440, data: { ficheId: "sortie-texte", parametres: {} } });
  const graphe = {
    nodes: [lecteur("avant", 0), texte("texte-avant", 0), lecteur("apres", 480), texte("texte-apres", 480)],
    edges: [
      { id: "e1", source: "avant", target: "texte-avant", sourceHandle: "out:0", targetHandle: "in:0" },
      { id: "e2", source: "apres", target: "texte-apres", sourceHandle: "out:0", targetHandle: "in:0" },
    ],
  };
  await semerEtLancer(page, devUrl, JSON.stringify(graphe), {
    avantDeLancer: async (p) => {
      await charger(p, "avant", nom, type, source);
      await charger(p, "apres", `efface-${nom}`, type, nettoye);
      await expect(p.locator('.react-flow__node[data-id="apres"]')).toContainText(`efface-${nom}`);
    },
  });
  const etats = await etatDesNoeuds(page);
  expect(etats.filter((e) => ["avant", "apres"].includes(e.id)).map((e) => e.statut)).toEqual(["termine", "termine"]);
  await page.screenshot({ path: test.info().outputPath(capture) });
  return { avant: await texteDe(page, "texte-avant"), apres: await texteDe(page, "texte-apres") };
}

test.describe("Effacer les métadonnées : le fichier nettoyé ne dit plus rien que son son", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() => localStorage.setItem("attic-lang", "fr"));
  });

  test("un WAV garde fmt et data, octet pour octet, et ne porte plus aucune étiquette", async ({ page }) => {
    const { fichier, donnees } = wavEtiquete();
    const nettoye = await effacer(page, "prise.wav", "audio/wav", fichier, "WAV");
    expect(nettoye.length).toBe(12 + 8 + 16 + 8 + donnees.length);
    expect(nettoye.subarray(nettoye.length - donnees.length).equals(donnees)).toBe(true);
    for (const s of SECRETS) expect(nettoye.includes(Buffer.from(s, "latin1"))).toBe(false);

    const { avant, apres } = await relire(page, "prise.wav", "audio/wav", fichier, nettoye, "effacer-wav.png");
    for (const s of SECRETS.slice(0, 3)) expect(avant).toContain(s);
    expect(libellesDe(apres)).toContain("Fréquence");
    expect(libellesDe(apres).filter((l) => !TECHNIQUE.includes(l))).toEqual([]);
  });

  test("un MP3 garde sa trame Info et ses trames, et le navigateur en décode les mêmes échantillons", async ({ page }) => {
    const { fichier, son } = mp3Etiquete();
    const nettoye = await effacer(page, "chanson.mp3", "audio/mpeg", fichier, "MP3");
    expect(nettoye.length).toBe(son.length);
    expect(nettoye.subarray(417).equals(son.subarray(417))).toBe(true);
    expect(nettoye.subarray(141, 145).toString("latin1")).toBe("LAME");
    expect(nettoye.subarray(162, 165).equals(son.subarray(162, 165))).toBe(true);
    for (const s of SECRETS) expect(nettoye.includes(Buffer.from(s, "latin1"))).toBe(false);

    const decode = await page.evaluate(async ([a, b]) => {
      const lire = async (o: number[]) => {
        const ctx = new OfflineAudioContext(1, 1, 44100);
        return (await ctx.decodeAudioData(new Uint8Array(o).buffer)).getChannelData(0).slice();
      };
      const [x, y] = [await lire(a), await lire(b)];
      return { longueurs: [x.length, y.length], egaux: x.length === y.length && x.every((v, i) => v === y[i]) };
    }, [[...fichier], [...nettoye]]);
    // Le délai et le bourrage de l'en-tête LAME ramènent le son à ses N échantillons. Mesuré le
    // 2026-12-23 dans le Chromium de Playwright : sans la trame Info, les mêmes trames en rendent
    // 24 192, vingt et une trames entières.
    expect(decode).toEqual({ longueurs: [N, N], egaux: true });

    const { avant, apres } = await relire(page, "chanson.mp3", "audio/mpeg", fichier, nettoye, "effacer-mp3.png");
    for (const s of SECRETS.slice(0, 2)) expect(avant).toContain(s);
    expect(libellesDe(apres)).toContain("Fréquence");
    expect(libellesDe(apres).filter((l) => !TECHNIQUE.includes(l))).toEqual([]);
  });
});
