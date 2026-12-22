// electron/type-d-image.test.ts — Le type d'une pochette se lit dans ses octets, jamais dans l'étiquette.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// `mp3:extraire-pochette` rendait le type MIME que la trame APIC déclare, un texte libre de
// quatre-vingts caractères, et « Galerie d'exposition » le posait dans un attribut de la page
// qu'elle écrit. Ces cas tiennent les deux bouts du côté privilégié : ce que le module reconnaît, et
// ce que le canal rend d'un MP3 dont l'étiquette ment.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const { typeDImage, TYPES_D_IMAGE } = exiger("./type-d-image.cjs");

const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.from("corps de l'image")]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("corps de l'image")]);
const GIF = Buffer.from("GIF89a corps de l'image", "latin1");
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WEBPVP8 corps")]);

describe("le type d'une image", () => {
  it("SE LIT DANS SES PREMIERS OCTETS, pour les quatre formats rendus", () => {
    expect(typeDImage(JPEG)).toBe("image/jpeg");
    expect(typeDImage(PNG)).toBe("image/png");
    expect(typeDImage(GIF)).toBe("image/gif");
    expect(typeDImage(Buffer.from("GIF87a…", "latin1"))).toBe("image/gif");
    expect(typeDImage(WEBP)).toBe("image/webp");
    expect([...TYPES_D_IMAGE].sort()).toEqual(["image/gif", "image/jpeg", "image/png", "image/webp"]);
  });

  it("CE QUI N'EST AUCUN DES QUATRE N'A PAS DE TYPE : un SVG, un texte, un RIFF qui est un son", () => {
    for (const octets of [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' onload='x'/>"), Buffer.from("image/png"),
      Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WAVEfmt ")]),
      Buffer.from([0xff, 0xd8]), Buffer.from("GIF"), Buffer.alloc(0)]) {
      expect(typeDImage(octets), octets.toString("latin1").slice(0, 12)).toBeNull();
    }
  });

  it("ET CE QUI N'EST PAS DES OCTETS NON PLUS", () => {
    for (const v of ["\x89PNG\r\n\x1a\n", null, undefined, [0xff, 0xd8, 0xff], { length: 3 }]) expect(typeDImage(v)).toBeNull();
  });
});

/** Un MP3 réduit à son étiquette ID3v2.3 : une trame APIC par image, le type déclaré tel qu'on le donne. */
function mp3Etiquete(trames: { declare: string; image: Buffer }[]): Buffer {
  const corps = trames.map(({ declare, image }) => {
    // encodage, type MIME terminé par zéro, genre d'image, description vide terminée par zéro, image.
    const contenu = Buffer.concat([Buffer.from([0]), Buffer.from(declare, "latin1"), Buffer.from([0, 3, 0]), image]);
    const entete = Buffer.alloc(10);
    entete.write("APIC", 0, "latin1");
    entete.writeUInt32BE(contenu.length, 4);
    return Buffer.concat([entete, contenu]);
  });
  const etiquette = Buffer.concat([...corps, Buffer.alloc(16)]);
  const taille = etiquette.length;
  const tete = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0,
    (taille >> 21) & 0x7f, (taille >> 14) & 0x7f, (taille >> 7) & 0x7f, taille & 0x7f]);
  return Buffer.concat([tete, etiquette, Buffer.from([0xff, 0xfb, 0x90, 0x00])]);
}

describe("la pochette que le canal rend", () => {
  let bac = "";
  beforeEach(() => {
    bac = mkdtempSync(join(tmpdir(), "attic-pochette-"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (bac) rmSync(bac, { recursive: true, force: true });
    bac = "";
  });

  type Reponse = { ok: boolean; mime?: string; data?: string };
  function canalDeLaPochette(): (evenement: unknown, chemin: string) => Promise<Reponse> {
    const canaux = new Map<string, (...args: unknown[]) => unknown>();
    exiger("./ipc-fichiers.cjs").installerIpcFichiers({
      ipcMain: { handle: (c: string, f: (...args: unknown[]) => unknown) => canaux.set(c, f) },
      app: { isPackaged: false, getPath: () => bac, getLocale: () => "fr-FR" },
      BrowserWindow: { fromWebContents: () => null }, dialog: { showMessageBox: async () => ({ response: 0 }) },
      shell: { openPath: async () => "" },
      showSaveDialogSuivi: async () => ({ canceled: true }), showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }),
      contexteRessources: () => ({ racineProjet: bac }),
    });
    const canal = canaux.get("mp3:extraire-pochette");
    expect(canal, "le canal n'est plus installé : le cas doit être revu").toBeTypeOf("function");
    return canal as (evenement: unknown, chemin: string) => Promise<Reponse>;
  }
  const ecrire = (nom: string, octets: Buffer) => { const chemin = join(bac, nom); writeFileSync(chemin, octets); return chemin; };

  const HOSTILE = 'x" onerror="eval(atob(this.title.slice(8)))" title="';

  it("UN TYPE DÉCLARÉ HOSTILE N'ATTEINT PAS LA PAGE : le canal rend celui des octets", async () => {
    expect(HOSTILE.length, "le canal ne lit que quatre-vingts caractères : le cas ne prouverait rien").toBeLessThan(80);
    const rendu = await canalDeLaPochette()({}, ecrire("piege.mp3", mp3Etiquete([{ declare: HOSTILE, image: PNG }])));
    expect(rendu).toEqual({ ok: true, mime: "image/png", data: PNG.toString("base64") });
    expect(JSON.stringify(rendu), "un texte de l'étiquette est passé dans la réponse").not.toContain("onerror");
  });

  it("UNE POCHETTE DONT LE TYPE DÉCLARÉ EST FAUX OU ABSENT EST RENDUE QUAND MÊME, sous son vrai type", async () => {
    const canal = canalDeLaPochette();
    for (const declare of ["image/jpg", "", "image/png", "JPG"]) {
      const rendu = await canal({}, ecrire("faux.mp3", mp3Etiquete([{ declare, image: JPEG }])));
      expect(rendu, JSON.stringify(declare)).toMatchObject({ ok: true, mime: "image/jpeg" });
    }
  });

  it("UNE IMAGE D'UN AUTRE FORMAT N'EST PAS RENDUE, même déclarée `image/png`", async () => {
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>");
    const rendu = await canalDeLaPochette()({}, ecrire("svg.mp3", mp3Etiquete([{ declare: "image/png", image: svg }])));
    expect(rendu).toEqual({ ok: false });
  });

  it("ET LA TRAME SUIVANTE EST LUE : la première image reconnue est la pochette", async () => {
    const rendu = await canalDeLaPochette()({}, ecrire("deux.mp3", mp3Etiquete([
      { declare: "image/svg+xml", image: Buffer.from("<svg/>") }, { declare: HOSTILE, image: GIF },
    ])));
    expect(rendu).toEqual({ ok: true, mime: "image/gif", data: GIF.toString("base64") });
  });
});
