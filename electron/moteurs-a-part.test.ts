// electron/moteurs-a-part.test.ts — La file, l'arrêt, la mort et la relance d'un processus de calcul.
//
// LES PROCESSUS SONT FEINTS, et le registre des travaux est le vrai : « Arrêter » passe ici par
// `annulerLesTravaux`, comme depuis la page. Ce que fait un vrai processus, arrêt d'un pas natif compris, se
// mesure dans Electron ; les chiffres sont en tête de `moteurs-a-part.cjs`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";

const requerir = createRequire(import.meta.url);
const { installerMoteursAPart, MOTEURS, REPOS_MS, SERVICE_DE_CALCUL } =requerir("./moteurs-a-part.cjs");
const { etatDuCalcul } = requerir("./calcul-automatique.cjs");
const { detacher, GRAND } = requerir("./grands-tableaux.cjs");
const { annulerLesTravaux, arreterAvecLaPage, avecProprietaire } = requerir("./travaux.cjs");

type Demande = { id: number; canal: string; options: { numero?: number } };

/** Un processus de calcul feint : il reçoit, et c'est le cas qui répond, meurt ou se tait. */
class Enfant extends EventEmitter {
  demandes: Demande[] = [];
  etat: unknown = null;
  tue = 0;
  constructor(readonly service: string) { super(); }
  postMessage(m: Demande & { etat?: unknown }) { if (m.etat) this.etat = m.etat; else this.demandes.push(m); }
  /** Tué, il ne sort pas tout de suite : c'est `mourir` qui le fait sortir, comme le système. */
  kill() { this.tue++; return true; }
  mourir(code: number) { this.emit("exit", code); }
  repondre(valeur: unknown) { this.emit("message", { id: this.demandes.at(-1)!.id, valeur }); }
  echouer(erreur: string) { this.emit("message", { id: this.demandes.at(-1)!.id, erreur, pile: `Error: ${erreur}\n    at moteur` }); }
}

let enfants: Enfant[] = [];
let journal: { niveau: string; cle: string; message: string; pile?: unknown }[] = [];
let app = new EventEmitter();
let demander: (canal: string, options: unknown) => Promise<unknown>;
const etat = { langue: "fr" };

/** Laisse passer les promesses en attente : l'état de la carte, la file, la réponse. */
const tour = () => vi.advanceTimersByTimeAsync(0);
/** La même demande, faite depuis le canal d'une page. */
const depuis = <T,>(page: number, f: () => Promise<T>): Promise<T> => avecProprietaire(page, f) as Promise<T>;
/** Ce qu'une promesse a donné, sans la laisser se rompre hors du cas. */
const issue = (p: Promise<unknown>) => p.then((v) => ({ rendu: v }), (e: Error) => ({ erreur: e.message }));

const bruit = () => demander("stable-audio-3:generer", { prompt: "pluie" });
const notes = () => demander("esthetique:noter-tranche", { cheminModele: "m", signal: new Float32Array(4), utiles: 4 });

beforeEach(() => {
  vi.useFakeTimers();
  enfants = [];
  journal = [];
  app = new EventEmitter();
  etat.langue = "fr";
  // Comme dans `main.cjs`, avant les moteurs : c'est lui qui sait qu'une page n'est plus là.
  arreterAvecLaPage(app);
  ({ demander } = installerMoteursAPart({
    app, etat,
    journal: { noter: (e: (typeof journal)[number]) => { journal.push(e); return e; } },
    lancer: (_programme: string, _args: string[], { serviceName }: { serviceName: string }) => {
      const enfant = new Enfant(serviceName);
      enfants.push(enfant);
      queueMicrotask(() => enfant.emit("message", { pret: true }));
      return enfant;
    },
  }));
});
afterEach(() => { annulerLesTravaux(); vi.useRealTimers(); });

describe("un processus par moteur", () => {
  it("NE S'OUVRE QU'AU PREMIER CALCUL, PORTE LE NOM DE SON MOTEUR, ET SERT LES SUIVANTS", async () => {
    expect(enfants).toHaveLength(0);
    const un = bruit();
    await tour();
    expect(enfants.map((e) => e.service)).toEqual([`${SERVICE_DE_CALCUL}stable-audio-3`]);
    enfants[0].repondre("un");
    expect(await un).toBe("un");
    const deux = bruit();
    await tour();
    enfants[0].repondre("deux");
    expect(await deux).toBe("deux");
    expect(enfants).toHaveLength(1);
  });

  it("REÇOIT LE CHOIX DE LA CARTE AVANT SA PREMIÈRE DEMANDE", async () => {
    const p = issue(bruit());
    await tour();
    expect(enfants[0].etat).toEqual(await etatDuCalcul());
    expect(Object.keys(await etatDuCalcul())).toEqual(["preference", "systeme", "carte", "cartes"]);
    enfants[0].repondre(null);
    await p;
  });

  it("FAIT UN CALCUL À LA FOIS, dans l'ordre demandé, et deux moteurs ne s'attendent pas", async () => {
    const rendus: unknown[] = [];
    const un = bruit().then((v) => rendus.push(v));
    const deux = bruit().then((v) => rendus.push(v));
    const autre = notes().then((v) => rendus.push(v));
    await tour();
    expect(enfants.map((e) => [e.service, e.demandes.length])).toEqual([
      [`${SERVICE_DE_CALCUL}stable-audio-3`, 1], [`${SERVICE_DE_CALCUL}esthetique`, 1],
    ]);
    enfants[1].repondre("notes");
    enfants[0].repondre("un");
    await tour();
    expect(enfants[0].demandes).toHaveLength(2);
    enfants[0].repondre("deux");
    await Promise.all([un, deux, autre]);
    expect(rendus).toEqual(["notes", "un", "deux"]);
  });

  it("UN GRAND TABLEAU ARRIVE À PART, ET LA RÉPONSE REVIENT ENTIÈRE, ses tableaux à leur place", async () => {
    const grand = (v: number) => new Float32Array(GRAND / 4).fill(v);
    const stems = { voix: [grand(1), grand(2)], basse: null, batterie: [new Float32Array([3]), grand(4)] };
    const p = demander("demucs:separer", {});
    await tour();
    const { id } = enfants[0].demandes[0];
    const messages: object[] = [];
    const valeur = detacher(stems, (tableau: Float32Array) => messages.push({ id, tableau }));
    expect(messages, "les grands partent un par un, le petit reste dans la réponse").toHaveLength(3);
    for (const m of [...messages, { id, valeur }]) enfants[0].emit("message", structuredClone(m));
    const rendu = await p as typeof stems;
    expect(rendu.basse).toBeNull();
    expect([rendu.voix[0][5], rendu.voix[1][5], rendu.batterie[0][0], rendu.batterie[1][5]]).toEqual([1, 2, 3, 4]);
  });

  it("L'ÉCHEC DU MOTEUR REVIENT AU NŒUD, et le journal nomme le moteur et le canal", async () => {
    const p = issue(bruit());
    await tour();
    enfants[0].echouer("mémoire insuffisante");
    expect(await p).toEqual({ erreur: "mémoire insuffisante" });
    expect(journal).toMatchObject([{ niveau: "erreur", cle: "calcul.echec", pile: expect.stringContaining("at moteur") }]);
    expect(journal[0].message).toContain(MOTEURS["stable-audio-3"]);
    expect(journal[0].message).toContain("stable-audio-3:generer");
    expect(enfants[0].tue, "un échec ne coûte pas le modèle ouvert").toBe(0);
  });
});

describe("« Arrêter »", () => {
  it("TERMINE LE PROCESSUS EN PLEIN CALCUL, rend la main aussitôt, et le suivant repart", async () => {
    const p = issue(depuis(1, bruit));
    await tour();
    expect(annulerLesTravaux(1)).toBe(1);
    expect(await p).toEqual({ erreur: "Calcul arrêté." });
    expect(enfants[0].tue).toBe(1);
    const suivant = depuis(1, bruit);
    await tour();
    expect(enfants, "le suivant attend que l'ancien ait rendu sa mémoire").toHaveLength(1);
    enfants[0].mourir(0);
    await tour();
    enfants[1].repondre("repart");
    expect(await suivant).toBe("repart");
    expect(journal.map((l) => [l.niveau, l.cle]), "un arrêt demandé n'est pas une erreur").toEqual([["info", "calcul.arret"]]);
  });

  it("N'ATTEND PAS SANS FIN UN PROCESSUS QUI TARDE À SORTIR", async () => {
    const p = issue(depuis(1, bruit));
    await tour();
    annulerLesTravaux(1);
    await p;
    const suivant = bruit();
    await vi.advanceTimersByTimeAsync(5000);
    expect(enfants).toHaveLength(2);
    enfants[0].mourir(0);
    enfants[1].repondre("repart");
    expect(await suivant, "la sortie tardive de l'ancien a emporté le neuf").toBe("repart");
  });

  it("N'ARRÊTE QUE LES CALCULS DE LA FENÊTRE QUI DEMANDE : celui de l'autre, en attente, se fait", async () => {
    const un = issue(depuis(1, bruit));
    const deux = depuis(2, bruit);
    await tour();
    annulerLesTravaux(1);
    expect(await un).toEqual({ erreur: "Calcul arrêté." });
    enfants[0].mourir(0);
    await tour();
    enfants[1].repondre("celui de la deuxième");
    expect(await deux).toBe("celui de la deuxième");
  });

  it("ET LA DEMANDE QUI ATTEND SON TOUR EN SORT, sans toucher au calcul de l'autre fenêtre", async () => {
    const un = depuis(1, bruit);
    const deux = issue(depuis(2, bruit));
    await tour();
    annulerLesTravaux(2);
    expect(await deux).toEqual({ erreur: "Calcul arrêté." });
    expect(enfants[0].tue).toBe(0);
    enfants[0].repondre("intact");
    expect(await un).toBe("intact");
    expect(enfants[0].demandes).toHaveLength(1);
  });

  it("PENDANT QUE LE PROCESSUS S'OUVRE, il n'envoie rien, et le suivant repart", async () => {
    const p = issue(depuis(1, bruit));
    annulerLesTravaux(1);
    expect(await p).toEqual({ erreur: "Calcul arrêté." });
    await tour();
    expect(enfants[0].demandes).toEqual([]);
    enfants[0].mourir(0);
    const suivant = bruit();
    await tour();
    enfants[1].repondre("repart");
    expect(await suivant).toBe("repart");
  });
});

describe("la mort du processus", () => {
  it("PENDANT UN CALCUL : une erreur claire, une ligne au journal, et le suivant repart", async () => {
    const p = issue(bruit());
    await tour();
    enfants[0].mourir(134);
    expect(await p).toEqual({ erreur: "Le moteur Stable Audio 3 s'est arrêté pendant son calcul (code 134). Le prochain calcul le relance." });
    expect(journal).toMatchObject([{ niveau: "erreur", cle: "calcul.mort" }]);
    expect(journal[0].message).toContain("stable-audio-3:generer");
    const suivant = bruit();
    await tour();
    enfants[1].repondre("repart");
    expect(await suivant).toBe("repart");
  });

  it("ENTRE DEUX CALCULS : rien ne se rompt, et le journal le dit", async () => {
    const p = bruit();
    await tour();
    enfants[0].repondre("un");
    await p;
    enfants[0].mourir(1);
    expect(journal.map((l) => l.cle)).toEqual(["calcul.mort.repos"]);
  });

  it("À LA FERMETURE D'ATTIC : le processus est terminé, et le journal n'en fait pas une chute", async () => {
    const p = bruit();
    await tour();
    enfants[0].repondre("un");
    await p;
    app.emit("will-quit");
    expect(enfants[0].tue).toBe(1);
    enfants[0].mourir(0);
    expect(journal).toEqual([]);
  });

  it.each([["FERMÉE", "destroyed", 7], ["RECHARGÉE", "did-navigate", 8], ["TOMBÉE", "render-process-gone", 9]])("UNE PAGE %s PENDANT LE TÉLÉCHARGEMENT DE SON MODÈLE ne lance pas le calcul ensuite", async (_mot, evenement, id) => {
    const contenu = Object.assign(new EventEmitter(), { id });
    app.emit("web-contents-created", {}, contenu);
    const demande = depuis(id, async () => {
      contenu.emit(evenement);
      return bruit();
    });
    expect(await Promise.race([issue(demande), tour().then(() => "calcule pour personne")])).toEqual({ erreur: "Calcul arrêté." });
    expect(enfants).toHaveLength(0);
  });

  it("LE DIT DANS LA LANGUE DE L'INTERFACE", async () => {
    etat.langue = "en";
    const p = issue(bruit());
    await tour();
    enfants[0].mourir(1);
    expect(await p).toEqual({ erreur: expect.stringContaining("engine stopped during its computation") });
    expect(journal[0].message).toContain("the computation process stopped");
  });
});

describe("une composition, qui garde un état entre deux pas", () => {
  const COMPOSITEURS = [
    ["text2midi", "text2midi:encoder", "text2midi:pas"],
    ["skytnt", "skytnt:demarrer", "skytnt:token"],
    ["midigenai", "midigenai:demarrer", "midigenai:pas"],
  ];
  const demarrer = async (page: number, interne: number, canal = "skytnt:demarrer") => {
    const p = depuis(page, () => demander(canal, { dossier: "d" }));
    await tour();
    enfants.at(-1)!.repondre({ numero: interne });
    return (await p as { numero: number }).numero;
  };
  const pas = (page: number, numero: number, canal = "skytnt:token") => depuis(page, () => demander(canal, { numero, jeton: 1 }));
  /** La page rend son état, et l'enfant l'oublie. */
  const rendre = async (page: number, numero: number) => {
    const p = depuis(page, () => demander("skytnt:liberer", { numero }));
    await tour();
    enfants.at(-1)!.repondre(undefined);
    await p;
  };

  it.each(COMPOSITEURS)("« ARRÊTER » EN PLEIN PAS ferme %s aussitôt", async (_moteur, ouvre, avance) => {
    const numero = await demarrer(1, 1, ouvre);
    const p = issue(pas(1, numero, avance));
    await tour();
    annulerLesTravaux(1);
    expect(await Promise.race([p, tour().then(() => "le pas continue")])).toEqual({ erreur: "Calcul arrêté." });
    expect(enfants[0].tue).toBe(1);
    expect(journal.map((l) => [l.niveau, l.cle])).toEqual([["info", "calcul.arret"]]);
  });

  it.each(COMPOSITEURS)("« ARRÊTER » ENTRE DEUX PAS ferme %s de même, et la page qui ne le sait pas encore n'en ouvre pas un autre", async (moteur, ouvre, avance) => {
    const numero = await demarrer(1, 1, ouvre);
    const p = pas(1, numero, avance);
    await tour();
    enfants[0].repondre({ logits: 0 });
    await p;
    annulerLesTravaux(1);
    expect(enfants[0].tue, "aucune demande à arrêter, et le modèle reste ouvert").toBe(1);
    const tardif = issue(pas(1, numero, avance));
    const rendu = depuis(1, () => demander(`${moteur}:liberer`, { numero }));
    enfants[0].mourir(0);
    expect(await tardif).toEqual({ erreur: "Calcul arrêté." });
    expect(await rendu).toBeUndefined();
    expect(enfants).toHaveLength(1);
    expect(journal.map((l) => [l.niveau, l.cle]), "un arrêt demandé n'est ni une chute ni un échec").toEqual([["info", "calcul.arret.repos"]]);
  });

  it("LA COMPOSITION SUIVANTE ROUVRE LE MODÈLE, et l'ancien numéro n'atteint pas son état", async () => {
    const avant = await demarrer(1, 1);
    annulerLesTravaux(1);
    enfants[0].mourir(0);
    const apres = await demarrer(1, 1);
    expect(enfants).toHaveLength(2);
    expect(await issue(pas(1, avant))).toEqual({ erreur: "Calcul arrêté." });
    const p = pas(1, apres);
    await tour();
    enfants[1].repondre({ logits: "neuf" });
    expect(await p).toEqual({ logits: "neuf" });
  });

  it("NE TERMINE PAS LE PROCESSUS OÙ UNE AUTRE FENÊTRE COMPOSE, et le ferme quand elle a fini", async () => {
    const une = await demarrer(1, 1);
    const autre = await demarrer(2, 2);
    const p = issue(pas(1, une));
    await tour();
    annulerLesTravaux(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(enfants[0].tue, "en plein pas de celle qui arrête").toBe(0);
    enfants[0].repondre({ logits: "fini" });
    await p;
    annulerLesTravaux(1);
    expect(enfants[0].tue, "entre deux pas").toBe(0);
    await rendre(1, une);
    const q = pas(2, autre);
    await tour();
    enfants[0].repondre({ logits: "la deuxième continue" });
    expect(await q).toEqual({ logits: "la deuxième continue" });
    await vi.advanceTimersByTimeAsync(10 * REPOS_MS);
    expect(enfants[0].tue, "son état est tenu, même sans un pas").toBe(0);
    await rendre(2, autre);
    await vi.advanceTimersByTimeAsync(REPOS_MS);
    expect(enfants[0].tue, "elle a fini, et le modèle reste en mémoire").toBe(1);
    expect(journal.map((l) => l.cle)).toEqual(["calcul.repos"]);
  });

  it("APRÈS UNE RELANCE, LE NUMÉRO D'AVANT NE DÉSIGNE PAS L'ÉTAT D'UNE AUTRE FENÊTRE", async () => {
    const ancien = await demarrer(1, 1);
    enfants[0].mourir(134);
    const neuf = await demarrer(2, 1);
    expect(neuf).not.toBe(ancien);
    expect(await issue(pas(1, ancien))).toEqual({ erreur: expect.stringContaining("relancer la composition") });
    const p = pas(2, neuf);
    await tour();
    expect(enfants[1].demandes.at(-1)!.options.numero, "l'enfant reçoit son propre numéro").toBe(1);
    enfants[1].repondre({ logits: 0 });
    await p;
  });

  it("RENDRE UN ÉTAT PERDU N'OUVRE PAS UN PROCESSUS POUR RIEN", async () => {
    const numero = await demarrer(1, 1);
    enfants[0].mourir(1);
    await demander("skytnt:liberer", { numero });
    expect(enfants).toHaveLength(1);
  });

  it("NI QUAND LE PROCESSUS COUPÉ N'EST PAS ENCORE SORTI, et le journal n'en fait pas un échec", async () => {
    const numero = await demarrer(1, 1);
    const p = issue(pas(1, numero));
    await tour();
    annulerLesTravaux(1);
    await p;
    const rendu = demander("skytnt:liberer", { numero });
    enfants[0].mourir(0);
    expect(await rendu).toBeUndefined();
    expect(enfants).toHaveLength(1);
    expect(journal.map((l) => l.cle)).toEqual(["calcul.arret"]);
  });

  it("UNE PAGE FERMÉE OU RECHARGÉE REND SES ÉTATS, et n'empêche plus d'arrêter", async () => {
    const contenu = Object.assign(new EventEmitter(), { id: 2 });
    app.emit("web-contents-created", {}, contenu);
    const une = await demarrer(1, 1);
    await demarrer(2, 2);
    contenu.emit("destroyed");
    await tour();
    expect(enfants[0].demandes.at(-1)).toMatchObject({ canal: "skytnt:liberer", options: { numero: 2 } });
    enfants[0].repondre(undefined);
    const p = issue(pas(1, une));
    await tour();
    annulerLesTravaux(1);
    expect(enfants[0].tue).toBe(1);
    await p;
  });

  it("ET CELUI QU'ELLE OUVRAIT EN PARTANT, que personne ne rendrait", async () => {
    const contenu = Object.assign(new EventEmitter(), { id: 12 });
    app.emit("web-contents-created", {}, contenu);
    const autre = await demarrer(1, 1);
    const p = issue(depuis(12, () => demander("skytnt:demarrer", { dossier: "d" })));
    await tour();
    contenu.emit("did-navigate");
    expect(enfants[0].tue, "l'autre fenêtre compose").toBe(0);
    enfants[0].repondre({ numero: 2 });
    await p;
    await tour();
    expect(enfants[0].demandes.at(-1)).toMatchObject({ canal: "skytnt:liberer", options: { numero: 2 } });
    enfants[0].repondre(undefined);
    await rendre(1, autre);
    await vi.advanceTimersByTimeAsync(REPOS_MS);
    expect(enfants[0].tue, "un état sans page garde le modèle en mémoire").toBe(1);
  });
});

describe("un moteur qui ne calcule plus", () => {
  /** Un calcul entier : demandé, fait par le processus du moment, rendu. */
  const calculer = async (page = 1) => {
    const p = depuis(page, bruit);
    await tour();
    enfants.at(-1)!.repondre("fait");
    expect(await p).toBe("fait");
  };
  const CALCULS: Record<string, string> = {
    demucs: "demucs:separer", "stable-audio-3": "stable-audio-3:generer", esthetique: "esthetique:noter-tranche",
    "sdxs-image": "sdxs-image:generer", text2midi: "text2midi:ouvrir", skytnt: "skytnt:ouvrir", midigenai: "midigenai:ouvrir",
  };

  it.each(Object.keys(MOTEURS))("FERME %s après le délai, et le journal n'y voit pas une chute", async (moteur) => {
    const p = demander(CALCULS[moteur], {});
    await tour();
    expect(enfants[0].service).toBe(SERVICE_DE_CALCUL + moteur);
    enfants[0].repondre({});
    await p;
    await vi.advanceTimersByTimeAsync(REPOS_MS - 1);
    expect(enfants[0].tue, "fermé avant l'heure").toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(enfants[0].tue, "le modèle reste en mémoire").toBe(1);
    enfants[0].mourir(0);
    expect(journal.map((l) => [l.niveau, l.cle])).toEqual([["info", "calcul.repos"]]);
    expect(journal[0].message).toContain(`${REPOS_MS / 1000} s`);
  });

  it("LE CALCUL SUIVANT ROUVRE LE MODÈLE", async () => {
    await calculer();
    await vi.advanceTimersByTimeAsync(REPOS_MS);
    enfants[0].mourir(0);
    await calculer();
    expect(enfants).toHaveLength(2);
  });

  it("UNE BOUCLE DE VINGT PASSES N'OUVRE LE MODÈLE QU'UNE FOIS, quand chaque passe fait autre chose entre-temps", async () => {
    for (let passe = 0; passe < 20; passe++) {
      await calculer();
      await vi.advanceTimersByTimeAsync(REPOS_MS - 1);
    }
    expect(enfants).toHaveLength(1);
    expect(enfants[0].tue).toBe(0);
  });

  it("NE COUPE NI UN CALCUL PLUS LONG QUE LE DÉLAI, ni la demande qui attend derrière lui", async () => {
    await calculer();
    const un = bruit();
    const deux = bruit();
    await vi.advanceTimersByTimeAsync(10 * REPOS_MS);
    expect(enfants[0].tue, "en plein calcul").toBe(0);
    enfants[0].repondre("un");
    expect(await un).toBe("un");
    await vi.advanceTimersByTimeAsync(10 * REPOS_MS);
    expect(enfants[0].tue, "la seconde calculait").toBe(0);
    enfants[0].repondre("deux");
    expect(await deux).toBe("deux");
  });

  it("LA DEMANDE QUI ARRIVE PENDANT QU'IL SE FERME est servie par un autre", async () => {
    await calculer();
    await vi.advanceTimersByTimeAsync(REPOS_MS);
    expect(enfants[0].tue).toBe(1);
    const p = bruit();
    await tour();
    expect(enfants[0].demandes, "demandé à un processus terminé").toHaveLength(1);
    enfants[0].mourir(0);
    await tour();
    enfants[1].repondre("servi");
    expect(await p).toBe("servi");
  });

  it("UN TÉLÉCHARGEMENT DE MODÈLE PLUS LONG QUE LE DÉLAI est suivi de son calcul", async () => {
    await calculer();
    const p = depuis(1, async () => {
      await new Promise((r) => { setTimeout(r, 3 * REPOS_MS); });
      return bruit();
    });
    await vi.advanceTimersByTimeAsync(REPOS_MS);
    enfants[0].mourir(0);
    await vi.advanceTimersByTimeAsync(2 * REPOS_MS);
    enfants[1].repondre("calculé");
    expect(await p).toBe("calculé");
  });

  it("« ARRÊTER » LE FERME SANS ATTENDRE LE DÉLAI, pour la fenêtre qui s'en est servie la dernière", async () => {
    await calculer(21);
    await calculer(22);
    annulerLesTravaux(21);
    expect(enfants[0].tue, "le modèle sert à la deuxième fenêtre").toBe(0);
    annulerLesTravaux(22);
    expect(enfants[0].tue).toBe(1);
    enfants[0].mourir(0);
    await vi.advanceTimersByTimeAsync(2 * REPOS_MS);
    expect(journal.map((l) => l.cle), "fermé deux fois").toEqual(["calcul.arret.repos"]);
  });

  it("À LA FERMETURE D'ATTIC, le délai en cours ne laisse rien derrière lui", async () => {
    await calculer();
    app.emit("will-quit");
    await vi.advanceTimersByTimeAsync(2 * REPOS_MS);
    expect(enfants[0].tue).toBe(1);
    expect(journal).toEqual([]);
  });
});
