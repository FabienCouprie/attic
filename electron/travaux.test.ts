// electron/travaux.test.ts — Le registre des travaux, et ce qu'« Arrêter » atteint.
//
// ═══ LE DEFAUT, RELEVE PAR UNE REVUE LE 2026-10-26 ═══
//
// « Les travaux confies au processus principal ne s arretent pas. Douze canaux de progression, un
// seul canal d annulation -- celui des telechargements de modeles --, et aucun `.kill(` dans
// electron/. Arreter ne stoppe pas une generation de plusieurs minutes : l ordonnanceur attend sa
// fin avant de lancer la demande suivante, et la carte graphique reste occupee. »
//
// VERIFIE, ET VRAI.
//
// ═══ CE QUE CES CAS TIENNENT, ET POURQUOI C EST LA PARTIE QUI PEUT SE TROMPER ═══
//
// LE REGISTRE EST UN ETAT PARTAGE, et un etat partage se salit. Un enfant mort qui y resterait
// ferait croire a un travail en cours ; un enfant vivant qui n y serait pas serait un travail
// qu « Arreter » ne peut pas tuer. Les deux fautes sont silencieuses, et aucune ne se voit sur un
// run qui se termine bien.
//
// LES CAS LANCENT DE VRAIS PROCESSUS -- `process.execPath`, le Node d Electron, qui est toujours
// la. Un faux `spawn` aurait prouve que mon faux `spawn` marche.
import { describe, expect, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  lancerTravail, inscrireTravail, annulerLesTravaux, travauxEnCours, avecProprietaire,
  arreterTousLesTravaux, arreterALaSortie, borneParDelai, descendantsDe,
} = require("./travaux.cjs");

/** Un Node qui dort, et qui ne s arretera donc que si on le tue. */
const DORT = ["-e", "setTimeout(() => process.exit(0), 60000)"];
/** Un Node qui ecrit trois lignes et sort. */
const PARLE = ["-e", "console.log('une'); console.log('deux'); console.error('trois');"];

describe("le registre des travaux", () => {
  it("INSCRIT PENDANT, ET RETIRE APRES : c est ce qui empeche de croire a un travail fini", async () => {
    const avant = travauxEnCours();
    const promesse = lancerTravail(process.execPath, PARLE, () => {});
    // L enfant est deja la : `spawn` rend avant que le processus ait fini de demarrer, et
    // l inscription est faite dans la meme pile.
    expect(travauxEnCours()).toBe(avant + 1);
    const r = await promesse;
    expect(r.code).toBe(0);
    expect(travauxEnCours(), "un mort reste au registre").toBe(avant);
  });

  it("RETIRE AUSSI CE QUI N A JAMAIS DEMARRE, et c est l autre moitie du meme oubli", async () => {
    const avant = travauxEnCours();
    const r = await lancerTravail("attic-binaire-qui-n-existe-pas", [], () => {});
    expect(r.code).toBe(-1);
    expect(r.journal).toMatch(/ENOENT|not recognized|introuvable/i);
    expect(travauxEnCours(), "un lancement rate reste au registre").toBe(avant);
  });

  it("VERSE LES LIGNES DES DEUX SORTIES, parce qu un moteur parle par les deux", async () => {
    const lignes: string[] = [];
    await lancerTravail(process.execPath, PARLE, (l: string) => lignes.push(l));
    expect(lignes).toContain("une");
    expect(lignes).toContain("deux");
    expect(lignes, "stderr est perdu").toContain("trois");
  });

  it("COUPE AU RETOUR CHARIOT QUAND ON LE DEMANDE, et seulement alors", async () => {
    // La barre d etapes de stable-diffusion.cpp avance par retour chariot seul : sans ce
    // separateur, ses etapes n arriveraient qu a la fin, en une seule ligne.
    const BARRE = ["-e", "process.stdout.write(['1/3', '2/3', '3/3'].join(String.fromCharCode(13)) + String.fromCharCode(10))"];
    const coupees: string[] = [];
    await lancerTravail(process.execPath, BARRE, (l: string) => coupees.push(l), { separateur: /\r\n|\r|\n/ });
    expect(coupees).toEqual(["1/3", "2/3", "3/3"]);
    const entieres: string[] = [];
    await lancerTravail(process.execPath, BARRE, (l: string) => entieres.push(l));
    expect(entieres, "le defaut ne coupe qu a la fin de ligne").toHaveLength(1);
  });

  it("TUE CE QUI DORT, et le registre se vide par `close` et non par `kill`", async () => {
    const avant = travauxEnCours();
    const promesse = lancerTravail(process.execPath, DORT, () => {});
    expect(travauxEnCours()).toBe(avant + 1);

    expect(annulerLesTravaux()).toBe(avant + 1);
    // LA PROMESSE SE RESOUT, et c est le point : sans cela l appelant attendrait une minute un
    // travail deja mort, et l ordonnanceur avec lui.
    const r = await promesse;
    expect(r.code === null || typeof r.code === "number", "code inattendu").toBe(true);
    expect(travauxEnCours()).toBe(avant);
  });

  it("TUE TOUT CE QUI TOURNE, et rend combien -- un chiffre, non `{ ok: true }`", async () => {
    const avant = travauxEnCours();
    const deux = [
      lancerTravail(process.execPath, DORT, () => {}),
      lancerTravail(process.execPath, DORT, () => {}),
    ];
    expect(travauxEnCours()).toBe(avant + 2);
    expect(annulerLesTravaux()).toBe(avant + 2);
    await Promise.all(deux);
    expect(travauxEnCours()).toBe(avant);
  });

  it("N A RIEN A TUER QUAND RIEN NE TOURNE, et le dit par zero", () => {
    expect(travauxEnCours()).toBe(0);
    expect(annulerLesTravaux()).toBe(0);
  });

  it("INSCRIT UN ENFANT ENGENDRE AILLEURS, puisque `execFile` en rend un aussi", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { execFile } = require("child_process");
    const avant = travauxEnCours();
    await new Promise<void>((resoudre) => {
      let retirer = () => {};
      const enfant = execFile(process.execPath, PARLE, () => { retirer(); resoudre(); });
      retirer = inscrireTravail(enfant);
      expect(travauxEnCours()).toBe(avant + 1);
    });
    expect(travauxEnCours(), "le retrait rendu par `inscrireTravail` ne retire pas").toBe(avant);
  });

  it("NE S ETOUFFE PAS SUR RIEN : `inscrireTravail(undefined)` rend un retrait inoffensif", () => {
    const avant = travauxEnCours();
    const retirer = inscrireTravail(undefined);
    expect(travauxEnCours()).toBe(avant);
    expect(() => retirer()).not.toThrow();
  });
});

/** Le processus `pid` vit-il encore ? `kill(pid, 0)` n envoie rien, il demande seulement. */
function vivant(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/** Attend que `pid` soit mort, jusqu a `delaiMs`. `taskkill` est asynchrone. */
async function attendreLaMort(pid: number, delaiMs = 10000): Promise<boolean> {
  const fin = Date.now() + delaiMs;
  while (Date.now() < fin) {
    if (!vivant(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !vivant(pid);
}

describe("l annulation vise la fenetre qui la demande", () => {
  // ═══ LE DEFAUT, RELEVE PAR UNE REVUE LE 2026-10-27 ═══
  //
  // `annulerLesTravaux` tuait TOUT le registre. Les fenetres partagent le processus principal :
  // « Arreter » dans l une tuait la separation en cours dans l autre.

  it("N ATTEINT QUE LES ENFANTS DE SA FENETRE, et laisse vivre ceux de l autre", async () => {
    const avant = travauxEnCours();
    const dansUn = avecProprietaire(1, () => lancerTravail(process.execPath, DORT, () => {}));
    const dansDeux = avecProprietaire(2, () => lancerTravail(process.execPath, DORT, () => {}));
    expect(travauxEnCours(1)).toBe(1);
    expect(travauxEnCours(2)).toBe(1);

    expect(annulerLesTravaux(1), "la fenetre 1 n a pas tue son propre travail").toBe(1);
    await dansUn;
    expect(travauxEnCours(2), "la fenetre 1 a tue le travail de la fenetre 2").toBe(1);

    expect(annulerLesTravaux(2)).toBe(1);
    await dansDeux;
    expect(travauxEnCours()).toBe(avant);
  });

  it("LE PROPRIETAIRE SUIT LES PROMESSES, jusqu a un `spawn` lance apres un `await`", async () => {
    // C est la forme reelle : un gestionnaire attend un fichier, puis lance le binaire.
    const travail = avecProprietaire(7, async () => {
      await new Promise((r) => setTimeout(r, 20));
      return lancerTravail(process.execPath, DORT, () => {});
    });
    await new Promise((r) => setTimeout(r, 60));
    expect(travauxEnCours(7), "le contexte s est perdu a travers l attente").toBe(1);
    expect(annulerLesTravaux(7)).toBe(1);
    await travail;
    expect(travauxEnCours(7)).toBe(0);
  });

  it("UN ENFANT SANS PROPRIETAIRE n est atteint que par une annulation sans proprietaire", async () => {
    const orphelin = lancerTravail(process.execPath, DORT, () => {});
    expect(annulerLesTravaux(3), "une fenetre a tue un travail qui n etait pas le sien").toBe(0);
    expect(annulerLesTravaux()).toBe(1);
    await orphelin;
  });

  it("L ARBRE ENTIER TOMBE : le petit-enfant ne survit pas a son parent", async () => {
    // Un Node qui engendre un Node dormeur, en dit le pid, et dort lui aussi. Sous Windows,
    // `kill()` seul laissait ce petit-enfant vivant.
    //
    // LE PETIT-ENFANT EST DETACHE, ET SANS CELA LE CAS NE PROUVAIT RIEN. Premier jet vert AVEC LE
    // DEFAUT PLANTE (`kill()` seul) : sous Windows, libuv range les enfants d un Node dans un objet
    // de travail qui les tue a la mort de ce Node. Un temoin Node meurt donc quoi qu on fasse, la
    // ou un sous-processus lance par Python, qui n a pas cet objet, survit. `detached` le sort de
    // l objet, et le rend semblable au cas reel.
    const PARENT = ["-e",
      "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', detached: true });"
      + " console.log('PID ' + c.pid); setTimeout(() => {}, 60000);"];
    let pidPetitEnfant = 0;
    let signaler: () => void = () => {};
    const annonce = new Promise<void>((r) => { signaler = r; });
    const travail = avecProprietaire(9, () => lancerTravail(process.execPath, PARENT, (l: string) => {
      const m = /^PID (\d+)$/.exec(l);
      if (m) { pidPetitEnfant = Number(m[1]); signaler(); }
    }));
    await annonce;
    expect(vivant(pidPetitEnfant), "le petit-enfant n a pas demarre : le cas ne prouverait rien").toBe(true);

    expect(annulerLesTravaux(9)).toBe(1);
    await travail;
    expect(await attendreLaMort(pidPetitEnfant), "le petit-enfant a survecu a l arret").toBe(true);
  });
});

describe("hors de Windows, l arbre se lit dans `ps`", () => {
  // ═══ LE DEFAUT, RELEVE PAR UNE REVUE LE 2026-12-22 ═══
  //
  // Hors de Windows, `tuerArbre` n envoyait qu un `kill()` a l enfant direct : le sous-processus d un
  // script Python ou Julia survivait a « Arreter », au delai et a la sortie, sous Linux comme sous macOS.
  //
  // CE QUE CES CAS TIENNENT, ET CE QU ILS NE TIENNENT PAS. La lecture de la table est tenue ici, sur
  // toute plateforme. La mise a mort elle-meme passe par les cas d arbre de ce fichier, qui ne
  // tournent sous Linux que si la passe y tourne : la CI est sous Windows.

  // RELEVEE LE 2026-12-22 dans Ubuntu, par `ps -A -o pid= -o ppid=` (procps-ng 4.0.4), telle quelle : le
  // script 340, son enfant 580, le sommeil 595 de cet enfant, et deux autres enfants du script.
  const TABLE = [
    "      1       0", "      2       1", "      3       2", "    339       1", "    340     339",
    "    580     340", "    595     580", "    643     340", "    644     340", "",
  ].join("\n");

  it("REND L ENFANT ET LE PETIT-ENFANT, les plus proches d abord, et rien de ce qui est au-dessus", () => {
    expect(descendantsDe(TABLE, 340)).toEqual([580, 643, 644, 595]);
    expect(descendantsDe(TABLE, 580)).toEqual([595]);
    expect(descendantsDe(TABLE, 595), "une feuille n a pas de descendant").toEqual([]);
    expect(descendantsDe(TABLE, 99999), "un numero absent non plus").toEqual([]);
  });

  it("LIT LES FINS DE LIGNE DES DEUX SORTES, et saute ce qui n est pas deux nombres", () => {
    const sale = "PID PPID\r\n  10   5\r\n  11  10\r\nmot  10\r\n  12\r\n  13  11  7\r\n";
    expect(descendantsDe(sale, 5)).toEqual([10, 11]);
    expect(descendantsDe("", 5)).toEqual([]);
  });

  it("NE REND JAMAIS LE NUMERO 0, LE 1 NI CELUI D ATTIC, meme si la table les donne pour descendants", () => {
    // `process.kill(0, …)` atteint tout le groupe de celui qui l envoie : une table fausse ferait
    // tomber Attic avec le travail.
    const fausse = ["0 50", "1 50", `${process.pid} 50`, "51 50", `52 ${process.pid}`].join("\n");
    expect(descendantsDe(fausse, 50)).toEqual([51]);
  });

  it("UNE TABLE QUI BOUCLE S ARRETE, et la racine n est pas sa propre descendante", () => {
    expect(descendantsDe(["20 21", "21 20", "22 21"].join("\n"), 20)).toEqual([21, 22]);
  });

  it("ET `tuerArbre` PASSE PAR ELLE HORS DE WINDOWS, par la forme de `ps` que POSIX ecrit", () => {
    // LE BRANCHEMENT SE LIT DANS LA SOURCE, faute de Linux dans la CI : la fonction eprouvee ci-dessus
    // ne servirait a rien si la mise a mort ne l appelait pas.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const source = (require("fs").readFileSync(new URL("travaux.cjs", import.meta.url), "utf8") as string)
      .split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
    expect(source, "`ps` n est plus appele par la forme a deux `-o`").toContain('execFile("ps", ["-A", "-o", "pid=", "-o", "ppid="]');
    expect(source, "les descendants ne recoivent plus de signal").toMatch(/descendantsDe\(String\(table\), racine\)[\s\S]{0,80}process\.kill\(pid, "SIGTERM"\)/);
  });
});

describe("la sortie propre et le delai d un script emportent l arbre (D19-A)", () => {
  // ═══ MESURE LA NUIT DU 2026-12-12 AU 13 ═══
  //
  // Un script Python qui lance un sous-processus : a la sortie propre d Attic comme au delai
  // depasse, Python mourait et son sous-processus SURVIVAIT, orphelin. Le temoin est le petit-enfant
  // detache du cas precedent, pour la meme raison.
  const PARENT = ["-e",
    "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', detached: true });"
    + " console.log('PID ' + c.pid); setTimeout(() => {}, 60000);"];

  /** Un travail inscrit au nom de `proprietaire`, rendu quand son petit-enfant a dit son pid. */
  async function lancerArbre(proprietaire: number) {
    let pid = 0;
    let signaler: () => void = () => {};
    const annonce = new Promise<void>((r) => { signaler = r; });
    const travail = avecProprietaire(proprietaire, () => lancerTravail(process.execPath, PARENT, (l: string) => {
      const m = /^PID (\d+)$/.exec(l);
      if (m) { pid = Number(m[1]); signaler(); }
    }));
    await annonce;
    expect(vivant(pid), "le petit-enfant n a pas demarre : le cas ne prouverait rien").toBe(true);
    return { travail, pid };
  }

  /** Un Electron qui ne sait que `on` et `quit`, et note qui a retenu `will-quit`. */
  function fausseApplication(quand: () => void = () => {}) {
    const ecouteurs: ((e: { preventDefault: () => void }) => void)[] = [];
    const app = {
      quittee: 0,
      on: (nom: string, fn: (e: { preventDefault: () => void }) => void) => { if (nom === "will-quit") ecouteurs.push(fn); },
      quit: () => { app.quittee += 1; quand(); },
      /** Emet `will-quit`, et rend vrai si un ecouteur l a retenu. */
      sortir: () => {
        let retenue = false;
        for (const fn of ecouteurs) fn({ preventDefault: () => { retenue = true; } });
        return retenue;
      },
    };
    return app;
  }

  it("ARRETER TOUT ATTEINT LES ARBRES DE TOUTES LES FENETRES, et rend apres `taskkill`", async () => {
    const a = await lancerArbre(21);
    const b = await lancerArbre(22);
    expect(await arreterTousLesTravaux()).toBe(2);
    // DES LA PROMESSE TENUE, et non apres un delai : c est ce que la sortie attend avant de reprendre.
    expect(vivant(a.pid), "le petit-enfant de la fenetre 21 vit encore quand la promesse est tenue").toBe(false);
    expect(vivant(b.pid), "le petit-enfant de la fenetre 22 vit encore quand la promesse est tenue").toBe(false);
    await Promise.all([a.travail, b.travail]);
  });

  it("RIEN NE TOURNE : rend zero, sans attendre", async () => {
    expect(await arreterTousLesTravaux()).toBe(0);
  });

  it("LA SORTIE PROPRE RETIENT `will-quit`, tue l arbre, PUIS reprend la sortie", async () => {
    const { travail, pid } = await lancerArbre(23);
    let mortALaReprise: boolean | null = null;
    const app = fausseApplication(() => { mortALaReprise = !vivant(pid); });
    arreterALaSortie(app);
    expect(app.sortir(), "la sortie n a pas ete retenue : elle n attendrait pas `taskkill`").toBe(true);
    expect(app.quittee, "la sortie a repris avant d avoir tue").toBe(0);
    const fin = Date.now() + 10000;
    while (app.quittee === 0 && Date.now() < fin) await new Promise((r) => setTimeout(r, 20));
    expect(app.quittee, "la sortie n a jamais repris").toBe(1);
    expect(mortALaReprise, "le petit-enfant vivait encore quand la sortie a repris").toBe(true);
    // LA SECONDE FOIS PASSE : sans quoi l application ne sortirait jamais.
    expect(app.sortir()).toBe(false);
    await travail;
  });

  it("ET NE RETIENT RIEN QUAND RIEN NE TOURNE", () => {
    const app = fausseApplication();
    arreterALaSortie(app);
    expect(app.sortir()).toBe(false);
    expect(app.quittee).toBe(0);
  });

  it("LE DELAI D UN SCRIPT TUE L ARBRE, et le dit par `expire`", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { spawn } = require("child_process");
    const enfant = spawn(process.execPath, PARENT, { windowsHide: true });
    const ferme = new Promise((r) => enfant.on("close", r));
    const pid = await new Promise<number>((r) => {
      enfant.stdout.setEncoding("utf8");
      enfant.stdout.on("data", (d: string) => { const m = /PID (\d+)/.exec(d); if (m) r(Number(m[1])); });
    });
    const borne = borneParDelai(enfant, 300);
    expect(borne.expire, "le delai a expire avant son terme").toBe(false);
    await ferme;
    expect(borne.expire, "le delai n a pas dit que c est lui qui a tue").toBe(true);
    expect(await attendreLaMort(pid), "le petit-enfant a survecu au delai").toBe(true);
  });

  it("UN DELAI ANNULE NE TUE PLUS : le script fini a temps n est pas abattu apres coup", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { spawn } = require("child_process");
    const enfant = spawn(process.execPath, DORT, { windowsHide: true });
    const ferme = new Promise((r) => enfant.on("close", r));
    const borne = borneParDelai(enfant, 200);
    borne.annuler();
    await new Promise((r) => setTimeout(r, 600));
    expect(borne.expire).toBe(false);
    expect(vivant(enfant.pid)).toBe(true);
    enfant.kill();
    await ferme;
  });
});
