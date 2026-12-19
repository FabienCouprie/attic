// electron/chemin-de-modele.test.ts — Un modèle ne se prend que dans les dossiers de modèles (D16-A).
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION CONSTRUITE : trois canaux du principal ouvraient avec
// onnxruntime-node le chemin de modèle que donnait la page, et le premier le prenait d'un réglage
// qu'un graphe reçu pose. Ces cas tiennent la règle à deux endroits : la fonction qui résout un nom ou
// un chemin, puis les TROIS CANAUX EUX-MÊMES, installés sur un faux `ipcMain` et appelés comme la page
// le ferait. Un dossier de faux fichiers ONNX sert de témoin : ouvert, il fait échouer
// onnxruntime-node sur « Protobuf parsing failed ». La spec
// `tests-e2e/modeles-dans-leurs-dossiers.spec.ts` rejoue la mesure dans l'application.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { refusDeForme, resoudreCheminDeModele } = require("./chemin-de-modele.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { installerIpcMoteurs } = require("./ipc-moteurs.cjs");

const RACINE = join(__dirname, "..");

describe("la forme d'un nom de modèle", () => {
  it("UN NOM RELATIF SANS REMONTÉE, OU UN CHEMIN ABSOLU, A UNE FORME ADMISE", () => {
    for (const nom of ["mon-sdxs", "paquets/mon-sdxs", "paquets\\mon-sdxs", "a..b", "C:\\x", "C:/x", "/home/x"]) {
      expect(refusDeForme(nom), nom).toBeNull();
    }
  });

  it("UNE REMONTÉE EST REFUSÉE, où qu'elle soit, dans un chemin absolu aussi", () => {
    for (const nom of ["..", "../x", "..\\x", "a/../../x", "a\\..\\b", "a/b/..", "C:\\modeles\\oonx\\..\\..\\x"]) {
      expect(refusDeForme(nom)?.fr, nom).toBe("il remonte par « .. »");
    }
  });

  it("UN CHEMIN RELATIF À UN LECTEUR EST REFUSÉ : il dépend du dossier courant", () => {
    for (const nom of ["C:modele", "d:x\\y", "C:"]) expect(refusDeForme(nom)?.fr, nom).toBe("un chemin relatif à un lecteur");
  });

  it("CE QUI N'EST PAS UN TEXTE NON VIDE EST REFUSÉ", () => {
    for (const nom of ["", "   ", null, undefined, 3, {}]) expect(refusDeForme(nom), String(nom)).not.toBeNull();
    expect(refusDeForme("a\0b")?.fr).toBe("un caractère nul");
  });
});

describe("la résolution d'un modèle désigné", () => {
  const contexte = { empaquete: true, racineRessources: "/livre", dossierUtilisateur: "/perso" };
  const present = (...chemins: string[]) => (p: string) => chemins.some((c) => join(c) === join(p));

  it("LE DOSSIER DE LA PERSONNE PASSE AVANT LES RESSOURCES LIVRÉES", () => {
    const r = resoudreCheminDeModele("mon-sdxs", contexte, { existe: present("/perso/oonx/mon-sdxs", "/livre/oonx/mon-sdxs") });
    expect(r).toEqual({ ok: true, chemin: join("/perso", "oonx", "mon-sdxs") });
    const r2 = resoudreCheminDeModele("mon-sdxs", contexte, { existe: present("/livre/oonx/mon-sdxs") });
    expect(r2).toEqual({ ok: true, chemin: join("/livre", "oonx", "mon-sdxs") });
  });

  it("UN REFUS NOMME CE QU'IL REFUSE ET SA RAISON, dans la langue de l'interface", () => {
    const fr = resoudreCheminDeModele("C:\\ailleurs", contexte);
    expect(fr.ok).toBe(false);
    expect(fr.erreur).toContain("« C:\\ailleurs »");
    expect(fr.erreur).toContain("hors du dossier des modèles");
    expect(resoudreCheminDeModele("C:\\ailleurs", contexte, { anglais: true }).erreur).toContain("outside the models folder");
    expect(resoudreCheminDeModele("../x", contexte, { anglais: true }).erreur).toContain("it climbs up with");
  });

  it("SANS RACINE OÙ CHERCHER, TOUT EST REFUSÉ, et rien n'est rendu tel quel", () => {
    for (const nom of ["mon-sdxs", "C:\\x", "/x"]) {
      const r = resoudreCheminDeModele(nom, {});
      expect(r.ok, nom).toBe(false);
      expect(r.erreur, nom).toContain("aucun dossier des modèles où le chercher");
    }
  });

  it("UN CHEMIN ÉCRIT HORS DES RACINES N'EST JAMAIS TOUCHÉ SUR LE DISQUE, un partage réseau compris", () => {
    // Suivre les liens d'un chemin réseau ouvrirait déjà une connexion vers le serveur qu'il nomme.
    const touches: string[] = [];
    const realpath = (p: string) => { touches.push(p); return p; };
    for (const nom of ["\\\\serveur\\partage\\oonx\\x", "\\\\?\\UNC\\serveur\\x", "C:\\x", "/x", "\\x"]) {
      expect(resoudreCheminDeModele(nom, contexte, { realpath }).ok, nom).toBe(false);
    }
    expect(touches).toEqual([]);
  });
});

describe("un chemin absolu, tel que le rend le sélecteur de dossier", () => {
  let dossier = "";
  let contexte: Record<string, unknown> = {};
  beforeAll(() => {
    dossier = mkdtempSync(join(tmpdir(), "attic-chemin-absolu-"));
    for (const d of ["perso/oonx/mon-sdxs", "perso/oonx-voisin/x", "livre/oonx/livre-sdxs", "ailleurs/x"]) mkdirSync(join(dossier, d), { recursive: true });
    // UNE JONCTION POSÉE DANS LE DOSSIER DES MODÈLES, et qui mène au dehors : sous Windows elle ne
    // demande aucun droit d'administrateur.
    symlinkSync(join(dossier, "ailleurs", "x"), join(dossier, "perso", "oonx", "lien"), "junction");
    contexte = { empaquete: true, racineRessources: join(dossier, "livre"), dossierUtilisateur: join(dossier, "perso") };
  });
  afterAll(() => { if (dossier) rmSync(dossier, { recursive: true, force: true }); });

  it("IL EST ADMIS DANS LE DOSSIER DE LA PERSONNE ET DANS LES RESSOURCES LIVRÉES", () => {
    for (const p of [join(dossier, "perso", "oonx", "mon-sdxs"), join(dossier, "livre", "oonx", "livre-sdxs")]) {
      expect(resoudreCheminDeModele(p, contexte), p).toEqual({ ok: true, chemin: p });
    }
  });

  it("IL EST REFUSÉ AILLEURS : à côté, au-dessus, dans un dossier qui commence pareil, ou la racine même", () => {
    for (const p of [["ailleurs", "x"], ["perso"], ["perso", "oonx"], ["perso", "oonx-voisin", "x"]]) {
      const r = resoudreCheminDeModele(join(dossier, ...p), contexte);
      expect(r.ok, p.join("/")).toBe(false);
      expect(r.erreur, p.join("/")).toContain("hors du dossier des modèles");
    }
  });

  it("UN LIEN POSÉ DANS LE DOSSIER DES MODÈLES NE MÈNE PAS AU DEHORS, par son nom comme par son chemin", () => {
    for (const nom of ["lien", join(dossier, "perso", "oonx", "lien")]) {
      const r = resoudreCheminDeModele(nom, contexte);
      expect(r.ok, nom).toBe(false);
      expect(r.erreur, nom).toContain("hors du dossier des modèles");
    }
  });

  it("UN MODÈLE ABSENT DU DOSSIER DES MODÈLES EST RÉSOLU : c'est au moteur de dire qu'il manque", () => {
    expect(resoudreCheminDeModele(join(dossier, "perso", "oonx", "absent"), contexte).ok).toBe(true);
  });
});

describe("les trois canaux du principal, appelés comme la page le ferait", () => {
  let dossier = "";
  let ailleurs = "";
  const canaux = new Map<string, (evenement: unknown, options: unknown) => Promise<{ ok: boolean; erreur?: string }>>();

  /** Un paquet SDXS dont le tokenizer est vrai et les graphes ONNX ne sont que du texte. */
  const fauxPaquet = (lieu: string) => {
    mkdirSync(join(lieu, "tokenizer"), { recursive: true });
    mkdirSync(join(lieu, "onnx"), { recursive: true });
    for (const f of ["tokenizer.json", "tokenizer_config.json"]) copyFileSync(join(RACINE, "public", "oonx", "whisper-base-en", f), join(lieu, "tokenizer", f));
    for (const f of ["text_encoder_int8.onnx", "unet_int8.onnx", "vae_decoder.onnx"]) writeFileSync(join(lieu, "onnx", f), "pas un modèle ONNX");
  };

  beforeAll(() => {
    dossier = mkdtempSync(join(tmpdir(), "attic-chemin-de-modele-"));
    ailleurs = join(dossier, "ailleurs", "faux-sdxs");
    fauxPaquet(ailleurs);
    fauxPaquet(join(dossier, "modeles", "oonx", "faux-sdxs"));
    writeFileSync(join(dossier, "ailleurs", "faux-demucs.onnx"), "pas un modèle ONNX");
    installerIpcMoteurs({
      ipcMain: { handle: (nom: string, f: never) => canaux.set(nom, f), on: () => {} },
      contexteRessources: () => ({ empaquete: true, racineRessources: join(dossier, "livre"), dossierUtilisateur: join(dossier, "modeles") }),
      lireManifesteModeles: () => ({ modeles: [] }),
      sondesModeles: () => ({}),
      telechargerModeles: async () => ({ ok: false, erreur: "pas de téléchargement dans un cas" }),
      telechargementEnCours: () => false,
      calculs: { demander: require("./operations-des-moteurs.cjs").demanderSurPlace },
      enAnglais: () => true,
    });
  });

  afterAll(() => { if (dossier) rmSync(dossier, { recursive: true, force: true }); });

  const appeler = (canal: string, options: unknown) => canaux.get(canal)!({ sender: { send: () => {} } }, options);
  const image = (modelPath: string) => appeler("sdxs-image:generer", { prompt: "x", seed: 1, modelPath, calcul: "cpu" });

  it("TÉMOIN : UN PAQUET DU DOSSIER DES MODÈLES S'OUVRE, nommé ou choisi, et fait échouer le parseur", async () => {
    for (const p of ["faux-sdxs", join(dossier, "modeles", "oonx", "faux-sdxs")]) {
      const r = await image(p);
      expect(r.ok, p).toBe(false);
      expect(r.erreur, p).toContain("Protobuf parsing failed");
    }
  });

  it("TEXTE VERS IMAGE REFUSE UN DOSSIER PRIS AILLEURS, sans rien ouvrir, dans la langue de l'interface", async () => {
    const r = await image(ailleurs);
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain("outside the models folder");
    expect(r.erreur).not.toContain("Protobuf");
  });

  it("ET UNE REMONTÉE HORS DU DOSSIER DES MODÈLES", async () => {
    const r = await image("../../ailleurs/faux-sdxs");
    expect(r.erreur).toContain("it climbs up with");
    expect(r.erreur).not.toContain("Protobuf");
  });

  it("DEMUCS IGNORE LE CHEMIN DE LA PAGE, et cherche son modèle livré", async () => {
    const r = await appeler("demucs:separer", { modelePath: join(dossier, "ailleurs", "faux-demucs.onnx"), canaux: [new Float32Array(8), new Float32Array(8)] });
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain("Modèle de séparation introuvable");
    expect(r.erreur).not.toContain("faux-demucs");
    expect(r.erreur).not.toContain("Protobuf");
  });

  it("STABLE AUDIO IGNORE LE CHEMIN DE LA PAGE, et cherche son paquet", async () => {
    const r = await appeler("stable-audio-3:generer", { prompt: "x", seconds: 1, steps: 1, seed: 1, modelPath: ailleurs, paquet: "music" });
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain("absent du manifeste");
    expect(r.erreur).not.toContain("faux-sdxs");
  });
});
