// electron/chemin-sur.test.ts — Ouvrir un fichier recu ne doit pas lancer un programme.
//
// CE QUE CES CAS EMPECHENT, ET LA CHAINE ETAIT COMPLETE le 2026-10-25. `fichier:ecrire` ecrit a
// n'importe quel chemin sans validation ; `fichier:ouvrir-chemin` appelait `shell.openPath`, qui
// sous Windows LANCE le fichier avec son programme associe ; et un noeud installe s'evalue par
// `new Function` dans le contexte principal de l'interface, ou `window.api` reste joignable — le
// commentaire « Sans window » y etait faux, `new Function` ne cree aucun bac a sable.
//
// « Ecrire un script puis l'ouvrir » etait donc un enchainement complet a partir d'un fichier recu.
// Ces cas gardent le dernier maillon coupe.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { EXECUTABLES, extensionDe, ouvertureAutorisee, ecritureAutorisee,
  armerJournal, inscrireChemin } = require("./chemin-sur.cjs");

describe("ce que l'ouverture refuse", () => {
  it("REFUSE CE QUI S'EXECUTE, et dit pourquoi", () => {
    // LE MOTIF A CHANGE AVEC LA REGLE, et c'est la seule chose qui a change ici. La barriere etait
    // une liste de REFUS, et son message disait « lancerait un programme » ; elle est devenue une
    // liste d'AUTORISATION, et le refus nomme desormais ce qui est permis. Les executables sont
    // toujours refuses — et ils le sont maintenant comme tout le reste, sans avoir ete prevus.
    for (const nom of ["x.bat", "C:/tmp/x.cmd", "/home/x.sh", "a.exe", "r.ps1", "s.vbs", "i.msi"]) {
      const v = ouvertureAutorisee(nom);
      expect(v.ok, nom).toBe(false);
      expect(v.raison, "un refus muet enverrait chercher la panne ailleurs").toMatch(/n'est pas prevu/);
    }
  });

  it("ET CE QUI MANQUAIT A LA LISTE DE REFUS EST REFUSE SANS AVOIR ETE PREVU", () => {
    // VOILA POURQUOI LA LISTE A CHANGE DE SENS. Une revue a releve que `.dll`, `.cpl`, `.msc` et
    // `.chm` manquaient a la liste de refus — et personne ne peut jurer qu'il n'en manque plus.
    // Une liste d'autorisation n'a pas ce defaut : ce qui n'y est pas est refuse.
    for (const nom of ["a.dll", "b.cpl", "c.msc", "d.chm", "e.scf", "f.inf", "g.settingcontent-ms",
      "h.appref-ms", "i.application", "j.iso", "k.vhd"]) {
      expect(ouvertureAutorisee(nom).ok, nom).toBe(false);
    }
  });

  it("UN RACCOURCI AUSSI, parce qu'il designe une cible arbitraire", () => {
    expect(ouvertureAutorisee("piege.lnk").ok).toBe(false);
    expect(ouvertureAutorisee("piege.url").ok).toBe(false);
  });

  it("ET LES ESPACES DE FIN NE LE DEGUISENT PAS : « x.bat » et « x.bat  » sont le meme fichier", () => {
    // Sous Windows, un nom suivi d'espaces ou de points designe le meme fichier, et une extension
    // lue naivement differe. C'est le contournement le plus court qu'on puisse imaginer.
    expect(ouvertureAutorisee("x.bat ").ok).toBe(false);
    expect(ouvertureAutorisee("x.bat   ").ok).toBe(false);
    expect(ouvertureAutorisee("x.bat.").ok).toBe(false);
    expect(ouvertureAutorisee("x.bat..  ").ok).toBe(false);
  });

  it("et la casse ne le deguise pas davantage", () => {
    for (const nom of ["X.BAT", "x.Exe", "s.PS1"]) expect(ouvertureAutorisee(nom).ok, nom).toBe(false);
  });

  it("LAISSE PASSER CE QUE L'APPLICATION OUVRE VRAIMENT, mesure avant d'ecrire la regle", () => {
    // Les TROIS appelants legitimes d'`ouvrirChemin` ouvrent un `index.html` genere — les vues
    // cartes et images —, et les trois sources qui l'ecrivent produisent toutes
    // `${dossierSortie}/index.html`. Une barriere qui les casserait serait une barriere qu'on
    // retirerait.
    for (const nom of ["C:/tmp/carte.html", "/tmp/vue.html", "D:/sortie/index.HTML"]) {
      expect(ouvertureAutorisee(nom).ok, nom).toBe(true);
    }
  });

  it("ET CE QUI PASSAIT FAUTE D'AVOIR ETE REFUSE NE PASSE PLUS", () => {
    // CE CAS ENCODAIT L'ANCIENNE REGLE : un `.wav`, un `.json`, un `.txt` passaient, non parce
    // qu'un appelant les ouvrait, mais parce qu'aucune liste ne les refusait. Aucun des trois
    // appelants ne les demande, et les ouvrir lance le programme associe de la machine.
    for (const nom of ["son.wav", "projet.json", "note.txt", "image.png", "dossier"]) {
      const v = ouvertureAutorisee(nom);
      expect(v.ok, nom).toBe(false);
      expect(v.raison, "le refus nomme ce qui est permis").toMatch(/\.html/);
    }
  });

  it("un chemin vide se refuse plutot que de partir au systeme", () => {
    for (const nom of ["", "   ", null, undefined]) {
      expect(ouvertureAutorisee(nom as unknown as string).ok, String(nom)).toBe(false);
    }
  });
});

// ═══ ET L'ECRITURE, QUI EST LE PREMIER MAILLON ═══
//
// Refuser l'ouverture ne suffisait pas : un fichier hostile peut deja etre la, ou etre lance
// autrement — un raccourci depose dans le dossier de demarrage de Windows s'execute a la session
// suivante sans que personne ne l'ouvre.
describe("ce que l'ecriture refuse", () => {
  it("REFUSE DE DEPOSER UN EXECUTABLE, et dit pourquoi", () => {
    for (const nom of ["C:/Users/x/Startup/p.bat", "a.exe", "r.ps1", "s.vbs", "l.lnk", "w.hta"]) {
      const v = ecritureAutorisee(nom);
      expect(v.ok, nom).toBe(false);
      expect(v.raison).toMatch(/executable/);
    }
  });

  it("ET UN SCRIPT D'INTERPRETEUR NON PLUS, depuis que sa justification a ete verifiee", () => {
    // ═══ CE CAS AFFIRMAIT LE CONTRAIRE, ET IL AVAIT TORT ═══
    //
    // Il disait : « python-processor et julia-processor materialisent de vrais scripts, donc un
    // .py doit pouvoir s'ECRIRE ». Ils en materialisent, mais PAS PAR CE PONT — `python:executer`
    // et `julia:executer` ecrivent eux-memes leur script dans le dossier temporaire, et ne passent
    // jamais par `fichier:ecrire`. Le script temporaire date du commit INITIAL, l'exemption est
    // arrivee bien plus tard : elle etait fausse quand on l'a ecrite.
    //
    // CE QU'ELLE LAISSAIT PASSER : un `.py` deposable dans le dossier de demarrage de Windows, ou
    // il s'execute a la session suivante. Aucune ecriture du pont ne produit un tel fichier.
    for (const nom of ["travail.py", "travail.jl", "x.sh", "y.rb", "z.jar"]) {
      expect(ecritureAutorisee(nom).ok, nom).toBe(false);
      expect(ouvertureAutorisee(nom).ok, `${nom} ne doit pas s'ouvrir non plus`).toBe(false);
    }
  });

  it("ET CE QUE L'APPLICATION ECRIT VRAIMENT PASSE : relevé sur les quinze écrivains du pont", () => {
    for (const nom of ["carte.html", "son.wav", "vue.svg", "image.png", "banque.sfz",
      "sous.srt", "film.mp4", "projet.json", "notes.txt", "piste.mid"]) {
      expect(ecritureAutorisee(nom).ok, nom).toBe(true);
    }
  });

  it("et les espaces de fin ne deguisent pas davantage une ecriture", () => {
    expect(ecritureAutorisee("p.bat  ").ok).toBe(false);
    expect(ecritureAutorisee("p.BAT.").ok).toBe(false);
    expect(ecritureAutorisee("").ok).toBe(false);
  });

  // ═══ LE FLUX NTFS, RELEVE PAR UNE REVUE LE 2026-12-22 ═══
  //
  // `piege.bat::$DATA` designe le contenu de `piege.bat`, et son extension lue, `.bat::$data`,
  // n'etait dans aucune liste. MESURE sous Node 26 sur deux volumes NTFS : `copyFileSync` et
  // `writeFileSync` vers ce nom creent `piege.bat`. La plateforme est nommee dans chaque cas, pour
  // que la regle soit eprouvee de la meme facon sur la machine de developpement et sur la CI.
  it("SOUS WINDOWS, UN NOM QUI PORTE « : » NE S'ECRIT PAS : il designe un flux, et `x.bat::$DATA` ecrit `x.bat`", () => {
    for (const nom of ["D:\\Sons\\piege.bat::$DATA", "D:/Sons/piege.bat::$DATA", "piege.bat::$DATA",
      "piege.bat::$data  ", "D:\\Sons\\note.txt:cache", "D:\\Sons\\son.wav:Zone.Identifier",
      "D:\\Sons:flux\\son.wav", "C:piege.bat", "\\\\?\\D:\\Sons\\piege.cmd::$DATA"]) {
      const v = ecritureAutorisee(nom, "win32");
      expect(v.ok, nom).toBe(false);
      expect(v.raison, "un refus muet enverrait chercher la panne ailleurs").toMatch(/flux/);
    }
  });

  it("ET LA LETTRE D'UN LECTEUR N'EST PAS UN FLUX : ce que l'application ecrit passe encore", () => {
    for (const nom of ["D:\\Sons\\son.wav", "d:/Sons/son.wav", "\\\\?\\D:\\Sons\\son.wav",
      "\\\\serveur\\partage\\son.wav", "son.wav", "C:\\Users\\u\\Documents\\Attic\\projet.json"]) {
      expect(ecritureAutorisee(nom, "win32").ok, nom).toBe(true);
    }
  });

  it("HORS DE WINDOWS, « : » EST UN CARACTERE COMME UN AUTRE, et le refuser casserait un nom legitime", () => {
    for (const plateforme of ["linux", "darwin"]) {
      expect(ecritureAutorisee("/home/u/Sons/prise 12:30:05.wav", plateforme).ok, plateforme).toBe(true);
      // Et la liste de refus y tient toujours : sans flux, l'extension se lit comme avant.
      expect(ecritureAutorisee("/home/u/Sons/prise 12:30.sh", plateforme).ok, plateforme).toBe(false);
    }
  });

  it("SANS PLATEFORME NOMMEE, C'EST CELLE DU PROCESSUS QUI DECIDE", () => {
    // Hors de Windows, ce nom est celui d'un fichier ordinaire, dont l'extension n'est dans aucune liste.
    expect(ecritureAutorisee("piege.bat::$DATA").ok, "la plateforme du processus n'a pas ete lue")
      .toBe(process.platform !== "win32");
  });

  it("ET CE QUI MANQUAIT A LA LISTE DE REFUS DE L'ECRITURE Y EST", () => {
    // La liste de l'OUVERTURE est devenue une liste d'autorisation le 2026-10-26 ; celle de
    // l'ECRITURE etait restee telle quelle, sans ces formes. Une `.dll` posee a cote d'un programme
    // se charge a sa place ; un `.scf` agit des que l'Explorateur affiche son dossier.
    for (const nom of ["a.dll", "a.ocx", "b.cpl", "c.msc", "d.chm", "e.scf", "f.inf", "g.settingcontent-ms",
      "h.appref-ms", "i.application", "j.library-ms", "k.searchConnector-ms", "l.desktop", "M.DLL"]) {
      const v = ecritureAutorisee(nom, "win32");
      expect(v.ok, nom).toBe(false);
      expect(v.raison, nom).toMatch(/executable/);
    }
  });
});

// ═══ LE RELEVE N'EST PAS UNE BARRIERE, ET IL EST INERTE QUAND ON NE LE DEMANDE PAS ═══
describe("le journal des chemins", () => {
  it("NE S'ARME PAS SANS `ATTIC_JOURNAL_CHEMINS=1`", () => {
    // Un journal sur chaque ecriture serait un cout permanent pour une mesure ponctuelle, et une
    // ligne de plus sur le disque de quelqu'un qui ne l'a pas demandee.
    const avant = process.env.ATTIC_JOURNAL_CHEMINS;
    delete process.env.ATTIC_JOURNAL_CHEMINS;
    expect(armerJournal(tmpdir())).toBeNull();
    // Et inscrire sans journal arme ne fait rien, sans lever.
    expect(() => inscrireChemin("ecrire", "C:/x/y.wav", true)).not.toThrow();
    if (avant !== undefined) process.env.ATTIC_JOURNAL_CHEMINS = avant;
  });

  it("ET IL INSCRIT CE QU'IL VOIT, refus compris, en une ligne par evenement", () => {
    // UNE LIGNE PAR EVENEMENT, EN JSONL : un releve qui se relit en cours de route ne doit pas
    // dependre d'une fermeture propre, l'application pouvant etre tuee.
    const avant = process.env.ATTIC_JOURNAL_CHEMINS;
    const dossier = mkdtempSync(join(tmpdir(), "attic-journal-"));
    process.env.ATTIC_JOURNAL_CHEMINS = "1";
    try {
      const chemin = armerJournal(dossier);
      expect(chemin).toBeTruthy();
      inscrireChemin("ecrire", "C:/choisi/son.wav", true);
      inscrireChemin("ouvrir", "C:/piege/x.bat", false);
      const lignes = readFileSync(chemin as string, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      // TROIS LIGNES : l'armement, puis les deux evenements. L'armement s'ecrit TOUT DE SUITE, et
      // c'est le signal observable — un premier jet ne signalait l'armement que par un
      // `console.log`, invisible sous Windows pour le processus principal d'Electron : on pouvait
      // armer le releve, ne rien voir, et conclure qu'il ne tournait pas.
      expect(lignes).toHaveLength(3);
      expect(lignes[0], "le fichier existe des l'armement, meme sans aucun evenement")
        .toMatchObject({ quoi: "arme" });
      expect(lignes[1]).toMatchObject({ quoi: "ecrire", chemin: "C:/choisi/son.wav", accepte: true });
      expect(lignes[2]).toMatchObject({ quoi: "ouvrir", accepte: false });
      expect(lignes[1].t, "l'horodatage dit quand, pour recouper avec un parcours").toBeTruthy();
    } finally {
      if (avant === undefined) delete process.env.ATTIC_JOURNAL_CHEMINS;
      else process.env.ATTIC_JOURNAL_CHEMINS = avant;
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});

describe("lire une extension", () => {
  it("SE LIT APRES LE DERNIER SEPARATEUR, sinon un dossier nomme `v1.2` en fabrique une", () => {
    expect(extensionDe("C:/depot/v1.2/fichier")).toBe("");
    expect(extensionDe("C:/depot/v1.2/fichier.wav")).toBe(".wav");
    expect(extensionDe("/a/b.c/d")).toBe("");
  });

  it("et un fichier cache n'a pas d'extension pour autant", () => {
    expect(extensionDe(".gitignore")).toBe("");
    expect(extensionDe("/home/u/.bashrc")).toBe("");
  });

  it("la liste des executables porte les formes de Windows qui comptent", () => {
    for (const e of [".bat", ".cmd", ".exe", ".ps1", ".vbs", ".lnk", ".msi", ".hta"]) {
      expect(EXECUTABLES.has(e), e).toBe(true);
    }
  });
});
