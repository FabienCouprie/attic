// ui/correctif-resultat.test.ts — Ce que le magasin reçoit pour un nœud, éprouvé hors du moteur.
//
// CE QUE CES CAS GARDENT. La fonction vivait en fermeture dans `lancerUnePasse`, et rien ne
// l'éprouvait qu'à travers l'application entière : un lecteur refait à chaque run, une adresse
// révoquée trop tôt ou un méta figé « en cours » se voyaient à l'écran, jamais au banc. Sortie du
// moteur avec ses tables nommées, elle se joue ici sur un magasin d'essai, un domaine d'essai et des
// adresses d'objet remplacées, sur les cas que ses propres commentaires énumèrent.
//
// LES CAS JOUENT LE CHOIX PUIS L'AFFICHAGE, depuis la pièce P4b qui les a séparés : le cœur choisit ce
// que le nœud visible montre (`core/rendu-du-visible.ts`), et ce module l'affiche. Les deux enchaînés
// rendent ce que rendait le correctif d'avant, et ces cas, écrits avant la coupe, le tiennent tels
// quels.
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { calculerCorrectifResultat, type PretsDeLAffichage } from "./correctif-resultat";
import { choisirLeRendu } from "../core/rendu-du-visible";
import type { TablesDuRendu } from "../core/rendu-du-visible";
import { effacerResultats, poserResultat } from "./resultats";
import { configurerServicesApercu, oublierServicesApercu, poserFacteurMemoire } from "./services-apercu";
import { lireProfondeurExport } from "./profondeur-export";
import { reparerApercu } from "./refaire-apercus";
import { reinitialiserStatuts, statutDe } from "./statuts";
import { Respiration } from "../core/respirer";
import { configurerRegistreMeta, enregistrerMeta, supprimerMeta, type NoeudG, type AreteG } from "../core";

/** Un son d'essai : le domaine d'essai le reconnaît à son tampon, et le dit lourd s'il l'est. */
type Son = { tampon: string; lourd?: boolean };
const estSon = (v: unknown): v is Son => !!v && typeof v === "object" && "tampon" in (v as object);
const son = (tampon: string, lourd = false): Son => ({ tampon, lourd });

const adresses: string[] = [];
const revoquees: string[] = [];

/** Les fiches d'essai, par identifiant : ce que le correctif demande à une fiche, et rien de plus. */
const FICHES: Record<string, Record<string, unknown>> = {
  son: { id: "son", entrees: [], sorties: [{ nom: "Audio", type: "audio" }] },
  autonome: { id: "autonome", affichageAutonome: true, entrees: [], sorties: [{ nom: "Audio", type: "audio" }] },
  fichier: { id: "fichier", nom: "Fichier", apercuEstLeFichier: true, sortieHorsPlagePossible: true, entrees: [], sorties: [{ nom: "Audio", type: "audio" }] },
};
/** Les tables que le choix lit et les prêts de l'affichage, ensemble : ce que lisait le correctif d'avant. */
type Passe = TablesDuRendu & { messages: Map<string, string> } & PretsDeLAffichage;
const trouverDef = ((id: string) => FICHES[id]) as unknown as Passe["trouverDef"];

const noeud = (id: string, ficheId: string, data: Record<string, unknown> = {}): NoeudG =>
  ({ id, selected: true, data: { ficheId, ...data } });

/** Le correctif d'un nœud : ce que le cœur choisit pour lui, puis ce que l'affichage en fait. */
const correctif = (n: NoeudG, passe: Passe) => calculerCorrectifResultat(n, choisirLeRendu(n, passe), passe);

/** Les tables d'une passe, vides sauf ce que le cas pose. */
function etat(partiel: Partial<Passe> = {}): Passe {
  return {
    resultats: new Map(), messages: new Map(), affichageParNoeud: new Map(), designeParNoeud: new Map(),
    tousNoeudsG: [], aretesReelles: [], ordreFiltre: [], noeudsPlats: [],
    estMetaEnScope: () => true, trouverDef, lecteursAEcrire: new Map(), souffle: new Respiration(),
    aretesRef: { current: [] }, t: (cle) => cle,
    ...partiel,
  };
}

beforeEach(() => {
  effacerResultats();
  reinitialiserStatuts();
  oublierServicesApercu();
  adresses.length = 0;
  revoquees.length = 0;
  let n = 0;
  globalThis.URL.createObjectURL = () => { const u = `blob:faux/${++n}`; adresses.push(u); return u; };
  globalThis.URL.revokeObjectURL = (u: string) => { revoquees.push(u); };
  configurerServicesApercu({
    valeurRepresentative: (vals) => vals.find(estSon),
    // Un son lourd n'a d'aperçu utile que regardé, ou hors économie : c'est la règle du domaine, réduite.
    apercuUtile: (v, { regarde, economie }) => !estSon(v) || !v.lourd || regarde || !economie,
    blobApercu: async () => new Blob(["x"]),
    apercuCourbe: () => undefined,
  });
});
afterEach(() => { oublierServicesApercu(); });

describe("un nœud ordinaire, et son lecteur", () => {
  it("LE TAMPON PART TOUT DE SUITE, LE LECTEUR EST PROMIS : rien n'est écrit avant la pose", async () => {
    const s = son("a");
    const passe = etat({ resultats: new Map([["a", [s]]]) });
    const patch = await correctif(noeud("a", "son"), passe);
    expect(patch).toMatchObject({ audioResultatBuffer: s, audioResultatUrl: undefined, audioResultatNom: undefined });
    expect((patch!.audioResultatRefaisable as { bits: number }).bits).toBe(lireProfondeurExport());
    expect(adresses, "aucune adresse avant que le lecteur ne s'écrive").toEqual([]);
    expect([...passe.lecteursAEcrire.keys()]).toEqual(["a"]);
    await expect(passe.lecteursAEcrire.get("a")!()).resolves.toBe("blob:faux/1");
  });

  it("MÊME TAMPON, MÊME PROFONDEUR : l'adresse est gardée avec son compagnon, rien n'est révoqué ni refait", async () => {
    const s = son("a");
    const refaisable = { bits: lireProfondeurExport(), reecriture: { securiser: false } };
    poserResultat("a", { audioResultatUrl: "blob:avant/a", audioResultatBuffer: s, audioResultatRefaisable: refaisable });
    const passe = etat({ resultats: new Map([["a", [s]]]) });
    const patch = await correctif(noeud("a", "son"), passe);
    expect(patch).toMatchObject({ audioResultatUrl: "blob:avant/a", audioResultatNom: "son.wav" });
    expect(patch!.audioResultatRefaisable).toBe(refaisable);
    expect(revoquees).toEqual([]);
    expect(passe.lecteursAEcrire.size).toBe(0);
  });

  it("MÊME TAMPON, MAIS SON LECTEUR A PERDU SES OCTETS : l'adresse n'est plus réemployée, le lecteur se refait", async () => {
    // Relevé dans l'application construite : une seconde instance sur le même profil efface les
    // blobs que Chromium a posés sur le disque, et relancer un nœud venu du cache rendait LE MÊME
    // lecteur grisé, faute de regarder autre chose que l'identité du tampon. Voir `refaire-apercus.ts`.
    const s = son("a");
    const refaisable = { bits: lireProfondeurExport(), reecriture: { securiser: false } };
    poserResultat("a", { audioResultatUrl: "blob:perdue/a" });
    expect(await reparerApercu("a", "blob:perdue/a"), "sans tampon, rien à réécrire").toBe(false);
    poserResultat("a", { audioResultatBuffer: s, audioResultatRefaisable: refaisable });
    const passe = etat({ resultats: new Map([["a", [s]]]) });
    const patch = await correctif(noeud("a", "son"), passe);
    expect(patch!.audioResultatUrl, "l'adresse perdue ne doit pas revenir à l'écran").toBeUndefined();
    expect(revoquees).toEqual(["blob:perdue/a"]);
    expect(passe.lecteursAEcrire.has("a"), "le lecteur doit se réécrire depuis le tampon").toBe(true);
  });

  it("AUTRE PROFONDEUR : l'ancienne adresse est révoquée et le lecteur se refait à la nouvelle", async () => {
    const s = son("a");
    poserResultat("a", { audioResultatUrl: "blob:avant/a", audioResultatBuffer: s, audioResultatRefaisable: { bits: 16, reecriture: { securiser: false } } });
    const passe = etat({ resultats: new Map([["a", [s]]]) });
    const patch = await correctif(noeud("a", "fichier"), passe);
    expect(revoquees).toEqual(["blob:avant/a"]);
    expect(patch!.audioResultatUrl).toBeUndefined();
    // Ce qu'il faudrait pour le réécrire est déposé à côté, d'après la fiche.
    expect(patch!.audioResultatRefaisable).toEqual({
      bits: lireProfondeurExport(), reecriture: { securiser: true, nomPourMetadonnees: "Fichier" },
    });
    expect(passe.lecteursAEcrire.has("a")).toBe(true);
  });

  it("AUTRE TAMPON : l'ancienne adresse est révoquée, même sans nouveau son à écouter", async () => {
    poserResultat("a", { audioResultatUrl: "blob:avant/a", audioResultatBuffer: son("vieux") });
    const passe = etat({ resultats: new Map([["a", ["un texte"]]]) });
    const patch = await correctif(noeud("a", "son"), passe);
    expect(revoquees).toEqual(["blob:avant/a"]);
    expect(patch).toMatchObject({ audioResultatUrl: undefined, audioResultatBuffer: undefined, scriptGenere: "un texte" });
  });

  it("RIEN À CHANGER sans valeur ni message ; un message seul passe", async () => {
    expect(await correctif(noeud("a", "son"), etat())).toBeNull();
    const patch = await correctif(noeud("a", "son"), etat({ messages: new Map([["a", "dit"]]) }));
    expect(patch).toMatchObject({ audioResultatMessage: "dit", audioResultatBuffer: undefined });
  });

  it("UN COMPOSANT AUTONOME NE REÇOIT QUE SES CANAUX ET SON MESSAGE, jamais un lecteur", async () => {
    const passe = etat({ resultats: new Map([["a", [son("a")]]]), affichageParNoeud: new Map([["a", { htmlPath: "x" }]]) });
    const patch = await correctif(noeud("a", "autonome"), passe);
    expect(patch).toEqual({ audioResultatMessage: undefined, _affichage: { htmlPath: "x" }, _designe: undefined });
    expect(passe.lecteursAEcrire.size).toBe(0);
    // Et rien quand il n'a rien désigné : ses données ne sont pas écrasées.
    expect(await correctif(noeud("b", "autonome"), etat({ resultats: new Map([["b", [son("b")]]]) }))).toBeNull();
  });

  // LA POCHETTE DE « SORTIE AUDIO » ARRIVE PAR LE CANAL D'AFFICHAGE, et à « Volume » 100 % son tampon
  // est celui de l'amont : sans ce que ces cas tiennent, la brancher après un premier run gardait la
  // même adresse, et le fichier enregistré sortait sans elle.
  it("UN AFFICHAGE NEUF SUR UN NŒUD DONT L'APERÇU EST LE FICHIER : même tampon, l'aperçu se refait et le reçoit", async () => {
    const s = son("a");
    const affichage = { pochette: { mime: "image/png", octets: new Uint8Array([1]) } };
    poserResultat("a", { audioResultatUrl: "blob:avant/a", audioResultatBuffer: s,
      audioResultatRefaisable: { bits: lireProfondeurExport(), reecriture: { securiser: true, nomPourMetadonnees: "Fichier" } } });
    let recu: unknown;
    configurerServicesApercu({
      valeurRepresentative: (vals) => vals.find(estSon), apercuUtile: () => true, apercuCourbe: () => undefined,
      blobApercu: async (_v, o) => { recu = o.affichage; return new Blob(["x"]); },
    });
    const passe = etat({ resultats: new Map([["a", [s]]]), affichageParNoeud: new Map([["a", affichage]]) });
    const patch = await correctif(noeud("a", "fichier"), passe);
    expect(revoquees).toEqual(["blob:avant/a"]);
    expect(patch!.audioResultatUrl).toBeUndefined();
    expect((patch!.audioResultatRefaisable as { reecriture: { affichage?: unknown } }).reecriture.affichage).toBe(affichage);
    await passe.lecteursAEcrire.get("a")!();
    expect(recu, "l'écriture reçoit le canal tel que le run l'a rendu").toBe(affichage);
  });

  it("LE MÊME AFFICHAGE, rendu par le cache dans un autre objet : l'adresse est gardée", async () => {
    const s = son("a");
    const pochette = { mime: "image/png", octets: new Uint8Array([1]) };
    const refaisable = { bits: lireProfondeurExport(), reecriture: { securiser: true, nomPourMetadonnees: "Fichier", affichage: { pochette } } };
    poserResultat("a", { audioResultatUrl: "blob:avant/a", audioResultatBuffer: s, audioResultatRefaisable: refaisable });
    const passe = etat({ resultats: new Map([["a", [s]]]), affichageParNoeud: new Map([["a", { pochette }]]) });
    const patch = await correctif(noeud("a", "fichier"), passe);
    expect(patch!.audioResultatUrl).toBe("blob:avant/a");
    expect(revoquees).toEqual([]);
    expect(passe.lecteursAEcrire.size).toBe(0);
  });

  it("UNE POCHETTE DÉBRANCHÉE refait l'aperçu, et un nœud dont l'aperçu n'est pas le fichier ne transmet rien", async () => {
    const s = son("a");
    poserResultat("a", { audioResultatUrl: "blob:avant/a", audioResultatBuffer: s, audioResultatRefaisable: {
      bits: lireProfondeurExport(), reecriture: { securiser: true, nomPourMetadonnees: "Fichier", affichage: { pochette: {} } } } });
    const sansPochette = await correctif(noeud("a", "fichier"), etat({ resultats: new Map([["a", [s]]]) }));
    expect(sansPochette!.audioResultatUrl).toBeUndefined();
    expect(revoquees).toEqual(["blob:avant/a"]);
    const ordinaire = await correctif(noeud("b", "son"),
      etat({ resultats: new Map([["b", [son("b")]]]), affichageParNoeud: new Map([["b", { pochette: {} }]]) }));
    expect((ordinaire!.audioResultatRefaisable as { reecriture: object }).reecriture).not.toHaveProperty("affichage");
  });

  it("UNE IMAGE REÇOIT UNE ADRESSE, gardée tant que c'est le même fichier", async () => {
    const image = new File(["x"], "i.png", { type: "image/png" });
    const passe = etat({ resultats: new Map([["a", [image]]]) });
    const premier = await correctif(noeud("a", "son"), passe);
    expect(premier).toMatchObject({ imageResultatUrl: "blob:faux/1", imageResultatFile: image });
    poserResultat("a", premier!);
    const second = await correctif(noeud("a", "son"), passe);
    expect(second!.imageResultatUrl).toBe("blob:faux/1");
    expect(revoquees).toEqual([]);
  });

  it("UN FICHIER MIDI AVANT L'IMAGE NE CACHE PLUS L'IMAGE, comme la roue de Camelot", async () => {
    const midi = new File([new Uint8Array([0x4d, 0x54, 0x68, 0x64])], "camelot.mid", { type: "audio/midi" });
    const image = new File(["<svg></svg>"], "camelot.svg", { type: "image/svg+xml" });
    const passe = etat({ resultats: new Map([["a", [son("camelot"), midi, image]]]) });
    const patch = await correctif(noeud("a", "son"), passe);
    expect(patch!.imageResultatFile).toBe(image);
    expect(patch!.midiFichierSortie).toBe(midi);
    expect(patch!.imageResultatUrl).toMatch(/^blob:/);
  });

  it("LE WEBP, LE GIF ET LE BMP ONT UN APERÇU, comme le PNG, le JPEG et le SVG ; un autre type n'en a pas", async () => {
    // Les trois premiers manquaient : un WebP chargé dans « Entrée image » ne montrait rien.
    const avecApercu = ["image/png", "image/jpeg", "image/svg+xml", "image/webp", "image/gif", "image/bmp"];
    const sansApercu = ["image/tiff", "image/avif", "", "audio/midi", "application/pdf"];
    for (const type of [...avecApercu, ...sansApercu]) {
      const image = new File(["x"], "i", { type });
      const patch = await correctif(noeud(type || "vide", "son"),
        etat({ resultats: new Map([[type || "vide", [image]]]) }));
      expect(patch?.imageResultatFile, type || "(vide)").toBe(avecApercu.includes(type) ? image : undefined);
    }
  });
});

// LE CANAL D'AFFICHAGE REMPLACÉ, point A6 de la revue du 2026-10-31. Cinq exécuteurs cherchaient leur
// film précédent dans les données du nœud, où il ne vit plus : MESURÉ dans l'application, chaque run
// gardait un film de plus. `tests-e2e/films-des-noeuds.spec.ts` le tient de bout en bout.
describe("le canal d'affichage, quand un run le remplace", () => {
  const passeAvec = (affichage?: Record<string, unknown>, designe?: Record<string, unknown>) => etat({
    resultats: new Map([["a", [null]]]),
    affichageParNoeud: new Map(affichage ? [["a", affichage]] : []),
    designeParNoeud: new Map(designe ? [["a", designe]] : []),
  });

  it("LE FILM QUE L'ANCIEN MONTRAIT EST RÉVOQUÉ, et celui du nouveau reste", async () => {
    poserResultat("a", { _affichage: { url: "blob:film/1", nom: "a.mp4" } });
    const patch = await correctif(noeud("a", "son"), passeAvec({ url: "blob:film/2", nom: "a.mp4" }));
    expect(patch!._affichage).toEqual({ url: "blob:film/2", nom: "a.mp4" });
    expect(revoquees).toEqual(["blob:film/1"]);
  });

  it("UN NŒUD SAUTÉ REND LE MÊME AFFICHAGE, depuis son cache : rien ne part", async () => {
    const affichage = { url: "blob:film/1" };
    poserResultat("a", { _affichage: affichage });
    await correctif(noeud("a", "son"), passeAvec({ ...affichage }));
    expect(revoquees).toEqual([]);
  });

  it("UN RUN QUI NE MONTRE PLUS RIEN efface l'affichage, donc révoque son film", async () => {
    poserResultat("a", { _affichage: { url: "blob:film/1" } });
    const patch = await correctif(noeud("a", "son"), passeAvec());
    expect(patch!._affichage).toBeUndefined();
    expect(revoquees).toEqual(["blob:film/1"]);
  });

  it("UN COMPOSANT À AFFICHAGE AUTONOME suit la même règle", async () => {
    poserResultat("a", { _affichage: { url: "blob:carte/1" } });
    await correctif(noeud("a", "autonome"), passeAvec({ url: "blob:carte/2" }));
    expect(revoquees).toEqual(["blob:carte/1"]);
  });

  it("CE QUE LE NŒUD A DÉSIGNÉ N'EST PAS À LUI : `designe` remplacé ne révoque rien", async () => {
    poserResultat("a", { _designe: { url: "blob:recu/1" } });
    await correctif(noeud("a", "son"), passeAvec(undefined, { url: "blob:recu/2" }));
    expect(revoquees).toEqual([]);
  });
});

describe("une bulle, et ses membres", () => {
  const bulle = (ouverte: boolean): NoeudG[] => [
    noeud("b", "bulle::b", ouverte ? { bulleOuverte: true } : {}),
    noeud("m", "son", { bulle: "b" }),
    noeud("z", "son"),
  ];
  const aretes: AreteG[] = [{ id: "e", source: "m", target: "z", sourceHandle: "out:0", targetHandle: "in:0" }];

  it("UNE BULLE MONTRE LA SORTIE QUI LA REPRÉSENTE, celle d'un membre qui en sort", async () => {
    const s = son("m");
    const passe = etat({ tousNoeudsG: bulle(true), aretesReelles: aretes, resultats: new Map([["m", [s]]]) });
    const patch = await correctif(noeud("b", "bulle::b"), passe);
    expect(patch!.audioResultatBuffer).toBe(s);
    expect(patch!.audioResultatNom).toBeUndefined();
  });

  it("UN MEMBRE DE BULLE REPLIÉE LOURD NE RETIENT RIEN : ni tampon, ni lecteur ; léger, il garde les deux", async () => {
    const lourd = son("m", true);
    const replie = etat({ tousNoeudsG: bulle(false), aretesReelles: aretes, resultats: new Map([["m", [lourd]]]) });
    const patch = await correctif(noeud("m", "son", { bulle: "b" }), replie);
    expect(patch!.audioResultatBuffer).toBeUndefined();
    expect(replie.lecteursAEcrire.size).toBe(0);

    const leger = son("m");
    const sousLeSeuil = etat({ tousNoeudsG: bulle(false), aretesReelles: aretes, resultats: new Map([["m", [leger]]]) });
    const patch2 = await correctif(noeud("m", "son", { bulle: "b" }), sousLeSeuil);
    expect(patch2!.audioResultatBuffer).toBe(leger);
    // Et son lecteur avec : « Développer » le montre aussitôt, sans rien recalculer.
    expect(sousLeSeuil.lecteursAEcrire.has("m")).toBe(true);
  });
});

describe("un méta, d'après ce que ses internes ont rendu", () => {
  beforeEach(() => {
    configurerRegistreMeta({ enregistrer: () => ({ inscrite: true }), desenregistrer: () => {} } as never);
    enregistrerMeta({
      id: "meta-essai", nom: "Essai", entrees: [], sorties: [{ nom: "Audio", type: "audio" }],
      mapEntrees: [], mapSorties: [{ noeudInterne: "cd", portIndex: 0 }], sousNoeuds: [], sousAretes: [],
    } as never);
  });
  afterEach(() => { supprimerMeta("meta-essai"); });

  it("HORS DU PÉRIMÈTRE DU RUN, il n'est pas touché", async () => {
    const passe = etat({ estMetaEnScope: () => false, resultats: new Map([["x::cd", [son("cd")]]]) });
    expect(await correctif(noeud("x", "meta-essai"), passe)).toBeNull();
  });

  it("IL MONTRE CE QUE SON INTERNE A RENDU SUR LA SORTIE EXPOSÉE, et dit terminé", async () => {
    const s = son("cd");
    const passe = etat({ resultats: new Map([["x::cd", [s]]]) });
    const patch = await correctif(noeud("x", "meta-essai"), passe);
    expect(patch).toMatchObject({ audioResultatBuffer: s, audioResultatMessage: "execution.termine" });
  });

  it("SES INTERNES N'ONT RIEN RENDU : il passe en erreur et nomme le premier resté sans résultat", async () => {
    const passe = etat({
      ordreFiltre: ["x::ab", "x::cd"],
      resultats: new Map([["x::ab", [null]]]),
      noeudsPlats: [noeud("x::ab", "gain"), noeud("x::cd", "son")],
    });
    const patch = await correctif(noeud("x", "meta-essai"), passe);
    expect(patch).toEqual({ audioResultatMessage: "execution.brancheEchecSansResultat" });
    expect(statutDe("x").statut).toBe("erreur");
    // Et sans fautif identifiable, l'autre message.
    const sansOrdre = etat({ resultats: new Map([["x::cd", [null]]]) });
    const patch2 = await correctif(noeud("y", "meta-essai"), sansOrdre);
    expect(patch2).toEqual({ audioResultatMessage: "execution.brancheEchecAucunResultat" });
  });

  it("ET S'IL A DIT POURQUOI, le méta le dit : son identifiant dans le méta, sa fiche, son message (R1)", async () => {
    const gabarits: Record<string, string> = { "execution.brancheEchecMessage": "{interne} ({fautif}) : {message}" };
    const message = "Réponse impulsionnelle introuvable : D:/ir/$&salle.wav.";
    const passe = etat({
      ordreFiltre: ["x::in::rv", "x::cd"],
      resultats: new Map([["x::in::rv", [null]]]),
      messages: new Map([["x::in::rv", message]]),
      noeudsPlats: [noeud("x::in::rv", "reverbe-convolution"), noeud("x::cd", "son")],
      t: (cle) => gabarits[cle] ?? cle,
    });
    const patch = await correctif(noeud("x", "meta-essai"), passe);
    expect(patch, "un « $& » dans un chemin reste tel quel").toEqual({ audioResultatMessage: `in › rv (reverbe-convolution) : ${message}` });
    expect(statutDe("x").statut).toBe("erreur");
  });
});

describe("le budget mémoire de config.json", () => {
  afterEach(() => { poserFacteurMemoire(1); });

  it("LA QUESTION DE L'APERÇU PORTE LE FACTEUR DU BUDGET : le domaine décide avec lui (pièce C2)", async () => {
    // LE DOMAINE TÉMOIN DOIT RECONNAÎTRE LE SON : sans `valeurRepresentative`, le correctif ne voit pas
    // de son, et seule la question du moteur arrive. Relevé en plantant la faute, d'abord restée verte.
    const recus: unknown[] = [];
    configurerServicesApercu({
      valeurRepresentative: (vals) => vals.find(estSon), blobApercu: async () => new Blob(["x"]), apercuCourbe: () => undefined,
      apercuUtile: (_v, o) => { recus.push(o); return true; },
    });
    poserFacteurMemoire(3);
    await correctif(noeud("a", "son"), etat({ resultats: new Map([["a", [son("a", true)]]]) }));
    expect(recus, "la question du moteur, puis celle de l'aperçu").toHaveLength(2);
    for (const o of recus) expect(o).toMatchObject({ facteurMemoire: 3 });
  });
});
