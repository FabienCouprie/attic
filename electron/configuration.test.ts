// electron/configuration.test.ts — Le fichier de configuration, sous Windows et sous Linux injectés.
//
// CE QUI DOIT ÊTRE TENU, chaque règle de `configuration.cjs` par un cas :
//   - un fichier absent ou vide rend les défauts, sans problème ;
//   - le BOM est retiré, les fins de ligne CRLF passent, une erreur de syntaxe donne sa ligne ;
//   - la section de ce système complète la partie commune et l'emporte sur elle ; celle de l'autre
//     système est ignorée sans un mot ;
//   - une clé inconnue, du mauvais type, hors de ses bornes ou propre à l'autre système est nommée,
//     et le défaut s'applique ;
//   - un chemin Windows s'écrit avec des barres obliques, `~/` désigne le dossier personnel, et un
//     chemin qui n'est pas absolu pour ce système est refusé ;
//   - l'environnement l'emporte sur le fichier, et une liste s'y sépare comme un `PATH` ;
//   - sous Linux, un fichier inscriptible par le groupe ou par tous n'est pas appliqué ;
//   - un fichier absent, illisible ou refusé ne fait jamais échouer le chargement.
// Le système est INJECTÉ : la CI tourne sous Windows, et les cas Linux doivent y passer aussi.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { posix, win32 } from "node:path";

const require_ = createRequire(import.meta.url);
const {
  SCHEMA, BUDGET_REFERENCE_GIO, budgetDeLaMachine, lireConfiguration, chargerConfiguration, fichierAppliquable, formulerProbleme, proposition,
} = require_("./configuration.cjs");
const { dossierRessourcesVoulu } = require_("./dossier-ressources.cjs");

/**
 * Un schéma d'essai : un exemple de chaque type, une variable d'environnement, une clé propre à
 * Linux, et un chemin dont le défaut se calcule depuis ce que l'installeur a posé.
 */
const SCHEMA_ESSAI = {
  plafond: { type: "nombre", defaut: 1, min: 0.25, max: 3.5, env: "ATTIC_PLAFOND" },
  modeles: { type: "chemin", defaut: null },
  outils: { type: "chemin", defaut: (c: { systeme: string; ressources: string }) => (c.systeme === "windows" ? win32 : posix).join(c.ressources, "bin") },
  racines: { type: "chemins", defaut: [], env: "ATTIC_RACINES" },
  affichage: { type: "choix", valeurs: ["auto", "x11", "wayland"], defaut: "auto", systemes: ["linux"] },
  horsLigne: { type: "booleen", defaut: false, env: "ATTIC_HORS_LIGNE" },
};
/** Les deux machines cibles, avec ce que l'installeur y pose : un NSIS par personne, un AppImage monté. */
const WINDOWS = {
  plateforme: "win32", home: "C:\\Users\\f", userData: "C:\\Users\\f\\AppData\\Roaming\\attic",
  ressources: "C:\\Users\\f\\AppData\\Local\\Programs\\attic\\resources", schema: SCHEMA_ESSAI,
};
const LINUX = {
  plateforme: "linux", home: "/home/f", userData: "/home/f/.config/attic",
  ressources: "/tmp/.mount_atticX1/resources", schema: SCHEMA_ESSAI,
};
const codes = (r: { problemes: { code: string; cle?: string }[] }) => r.problemes.map((p) => (p.cle ? `${p.code}:${p.cle}` : p.code));

describe("le fichier de configuration, sous Windows et sous Linux", () => {
  it("LE SCHÉMA PORTE LES CLÉS DES PIÈCES LIVRÉES, et seulement elles", () => {
    // C0 n'en portait aucune ; C1 ajoute le plafond du paquet, C2 le budget mémoire, C3 le dossier des
    // modèles, C4 les variables d'environnement absorbées, C5 le sens d'« Automatique », C6 l'affichage
    // sous Linux, C7 le mode hors ligne strict ; D80-C, les fichiers temporaires.
    expect(Object.keys(SCHEMA)).toEqual(["plafondPaquetMio", "budgetMemoireGio", "dossierModeles", "racines", "python", "julia", "ollama", "calcul", "affichage", "horsLigne", "dossierTemporaire", "temporairesLaisses"]);
  });

  it("LES VARIABLES D'ENVIRONNEMENT ABSORBÉES GARDENT LEUR NOM ET L'EMPORTENT SUR LE FICHIER", () => {
    const vu = (machine: Record<string, unknown>, texte: string, env: Record<string, string> = {}) =>
      lireConfiguration({ ...machine, texte, env, schema: SCHEMA });
    // SANS RIEN : aucune racine, l'interprète cherché par l'application, l'adresse d'Ollama d'avant.
    expect(vu(WINDOWS, "").valeurs).toMatchObject({ racines: [], python: null, julia: null, ollama: "http://127.0.0.1:11434" });
    // LE FICHIER, dans la section de son système.
    const fichier = JSON.stringify({
      ollama: "http://serveur:11434/",
      windows: { racines: ["E:/sons"], python: "C:/Python313/python.exe" },
      linux: { racines: ["~/sons"], julia: "/opt/julia/bin/julia" },
    });
    expect(vu(WINDOWS, fichier).valeurs).toMatchObject({ racines: ["E:\\sons"], python: "C:\\Python313\\python.exe", ollama: "http://serveur:11434" });
    expect(vu(LINUX, fichier).valeurs).toMatchObject({ racines: ["/home/f/sons"], julia: "/opt/julia/bin/julia", python: null });
    // LES VARIABLES L'EMPORTENT, chacune sous son nom d'avant.
    const env = { ATTIC_RACINES: "F:\\a;G:/b", ATTIC_PYTHON: "D:\\py\\python.exe", ATTIC_JULIA: "D:\\jl\\julia.exe", ATTIC_OLLAMA_URL: "https://ia.local:8443" };
    const w = vu(WINDOWS, fichier, env);
    expect(w.valeurs).toMatchObject({ racines: ["F:\\a", "G:\\b"], python: "D:\\py\\python.exe", julia: "D:\\jl\\julia.exe", ollama: "https://ia.local:8443" });
    expect(w.sources).toMatchObject({ racines: "environnement", python: "environnement", julia: "environnement", ollama: "environnement" });
    expect(vu(LINUX, "", { ATTIC_RACINES: "/srv/a:/srv/b" }).valeurs.racines).toEqual(["/srv/a", "/srv/b"]);
  });

  it("UNE ADRESSE EST EN HTTP OU HTTPS, sans quoi l'adresse d'avant s'applique et le journal le dit", () => {
    const vu = (ollama: unknown) => lireConfiguration({ ...WINDOWS, texte: JSON.stringify({ ollama }), schema: SCHEMA });
    for (const faux of ["file:///etc/passwd", "127.0.0.1:11434", "javascript:alert(1)", ""]) {
      expect(codes(vu(faux)), faux).toEqual(["adresse:ollama"]);
      expect(vu(faux).valeurs.ollama).toBe("http://127.0.0.1:11434");
    }
    expect(codes(vu(11434))).toEqual(["type:ollama"]);
    expect(formulerProbleme({ code: "adresse", cle: "ollama" })).toMatch(/n'est pas une adresse http ou https/);
    expect(codes(lireConfiguration({ ...WINDOWS, env: { ATTIC_OLLAMA_URL: "ftp://x" }, schema: SCHEMA }))).toEqual(["adresse:ollama"]);
  });

  it("LE DOSSIER DES MODÈLES PAR DÉFAUT EST CELUI QUE L'APPLICATION SERT, et un dossier écrit le remplace", () => {
    const vu = (machine: Record<string, unknown>, texte = "") => lireConfiguration({ ...machine, texte, schema: SCHEMA });
    // LE MÊME CALCUL QUE `main.cjs` FAISAIT SEUL : `userData\ressources`, `$XDG_DATA_HOME/attic/ressources`.
    expect(vu(WINDOWS).valeurs.dossierModeles).toBe("C:\\Users\\f\\AppData\\Roaming\\attic\\ressources");
    expect(vu(WINDOWS).valeurs.dossierModeles).toBe(win32.normalize(dossierRessourcesVoulu({ plateforme: "win32", userData: WINDOWS.userData, home: WINDOWS.home })));
    expect(vu(LINUX).valeurs.dossierModeles).toBe("/home/f/.local/share/attic/ressources");
    expect(vu({ ...LINUX, env: { XDG_DATA_HOME: "/data/f" } }).valeurs.dossierModeles).toBe("/data/f/attic/ressources");
    expect(vu({ ...LINUX, env: { XDG_DATA_HOME: "relatif" } }).valeurs.dossierModeles, "XDG relatif ignoré").toBe("/home/f/.local/share/attic/ressources");
    // ÉCRIT DANS SA SECTION, il l'emporte ; une barre oblique Windows est acceptée, un chemin relatif refusé.
    expect(vu(WINDOWS, JSON.stringify({ windows: { dossierModeles: "E:/modeles" } })).valeurs.dossierModeles).toBe("E:\\modeles");
    expect(vu(LINUX, JSON.stringify({ linux: { dossierModeles: "~/modeles" } })).valeurs.dossierModeles).toBe("/home/f/modeles");
    const relatif = vu(WINDOWS, JSON.stringify({ dossierModeles: "modeles" }));
    expect(codes(relatif)).toEqual(["chemin:dossierModeles"]);
    expect(relatif.valeurs.dossierModeles).toBe("C:\\Users\\f\\AppData\\Roaming\\attic\\ressources");
    // SANS `userData` (un contexte incomplet), aucun défaut, et le fichier proposé ne l'écrit pas.
    expect(lireConfiguration({ plateforme: "win32", schema: SCHEMA }).valeurs.dossierModeles).toBeNull();
  });

  it("LES TEMPORAIRES VONT PAR DÉFAUT DANS LE DOSSIER DU SYSTÈME, et ce qu'une séance morte laisse se garde", () => {
    const vu = (machine: Record<string, unknown>, texte = "") => lireConfiguration({ ...machine, texte, schema: SCHEMA });
    const w = { ...WINDOWS, temporaire: "C:\\Users\\f\\AppData\\Local\\Temp" }, l = { ...LINUX, temporaire: "/tmp" };
    expect(vu(w).valeurs).toMatchObject({ dossierTemporaire: w.temporaire, temporairesLaisses: "garder" });
    expect(vu(l).valeurs).toMatchObject({ dossierTemporaire: "/tmp", temporairesLaisses: "garder" });
    // UN MÊME FICHIER POUR LES DEUX SYSTÈMES : l'action en commun, chaque dossier dans sa section.
    const fichier = JSON.stringify({ temporairesLaisses: "effacer", windows: { dossierTemporaire: "E:/attic-temp" }, linux: { dossierTemporaire: "~/temp" } });
    expect(vu(w, fichier).valeurs).toMatchObject({ dossierTemporaire: "E:\\attic-temp", temporairesLaisses: "effacer" });
    expect(vu(l, fichier).valeurs).toMatchObject({ dossierTemporaire: "/home/f/temp", temporairesLaisses: "effacer" });
    // UNE VALEUR FAUSSE EST NOMMÉE, et n'efface rien.
    const faux = vu(w, JSON.stringify({ temporairesLaisses: "supprimer", dossierTemporaire: "temp" }));
    expect(codes(faux)).toEqual(["choix:temporairesLaisses", "chemin:dossierTemporaire"]);
    expect(faux.valeurs).toMatchObject({ dossierTemporaire: w.temporaire, temporairesLaisses: "garder" });
  });

  it("LE BUDGET PAR DÉFAUT EST LA MÉMOIRE DE LA MACHINE, et sous Linux la limite de son groupe de contrôle si elle est plus basse", () => {
    const Gio = 1024 ** 3;
    // Relevé le 2026-11-19 sur la machine de Fabien : 63,79 Gio, `constrainedMemory` à 0.
    const machine = { totale: 63.79 * Gio, contrainte: 0 };
    expect(budgetDeLaMachine({ systeme: "windows", memoire: machine })).toBe(63.7);
    expect(budgetDeLaMachine({ systeme: "linux", memoire: machine }), "sans contrainte, la machine").toBe(63.7);
    expect(budgetDeLaMachine({ systeme: "linux", memoire: { ...machine, contrainte: 8 * Gio } }), "un conteneur de 8 Gio").toBe(8);
    expect(budgetDeLaMachine({ systeme: "linux", memoire: { ...machine, contrainte: 2 ** 62 } }), "une limite immense ne compte pas").toBe(63.7);
    expect(budgetDeLaMachine({ systeme: "windows", memoire: { ...machine, contrainte: 8 * Gio } }), "sous Windows, la contrainte n'est pas lue").toBe(63.7);
    expect(budgetDeLaMachine({ systeme: "windows", memoire: { totale: 1 * Gio } }), "dans ses bornes").toBe(2);
    expect(budgetDeLaMachine({ systeme: "windows" }), "sans mesure, la machine de référence").toBe(BUDGET_REFERENCE_GIO);
    // PAR LE CHARGEMENT, comme `main.cjs` l'appelle : le défaut, puis le fichier qui l'emporte.
    const charge = (lire: () => string) => chargerConfiguration({
      chemin: "C:\\Users\\f\\AppData\\Roaming\\attic\\config.json", plateforme: "win32", memoire: machine,
      statut: () => ({ mode: 0o100644 }), lire,
    });
    expect(charge(() => "{}")).toMatchObject({ systeme: "windows", valeurs: { budgetMemoireGio: 63.7 }, sources: { budgetMemoireGio: "defaut" } });
    expect(charge(() => JSON.stringify({ budgetMemoireGio: 16 }))).toMatchObject({ valeurs: { budgetMemoireGio: 16 }, sources: { budgetMemoireGio: "fichier" } });
    expect(codes(charge(() => JSON.stringify({ budgetMemoireGio: 1 }))), "sous 2 Gio, le défaut").toEqual(["bornes:budgetMemoireGio"]);
  });

  it("UN FICHIER ABSENT OU VIDE REND LES DÉFAUTS, sans problème", () => {
    for (const systeme of [WINDOWS, LINUX]) {
      for (const texte of [undefined, "", "  \n"]) {
        const r = lireConfiguration({ ...systeme, texte });
        expect(r.valeurs).toMatchObject({ plafond: 1, modeles: null, racines: [], affichage: "auto", horsLigne: false });
        expect(new Set(Object.values(r.sources))).toEqual(new Set(["defaut"]));
        expect(r.problemes).toEqual([]);
      }
    }
  });

  it("LE BOM EST RETIRÉ, LE CRLF PASSE, et une erreur de syntaxe donne sa ligne", () => {
    const r = lireConfiguration({ ...WINDOWS, texte: "\uFEFF{\r\n  \"plafond\": 2\r\n}\r\n" });
    expect(r.problemes).toEqual([]);
    expect(r.valeurs.plafond).toBe(2);
    const faux = lireConfiguration({ ...LINUX, texte: "{\n  \"plafond\": 2,\n  \"horsLigne\" true\n}" });
    expect(faux.problemes[0]).toMatchObject({ code: "syntaxe", ligne: 3 });
    expect(faux.valeurs.plafond, "un fichier illisible n'applique rien de lui").toBe(1);
    expect(codes(lireConfiguration({ ...LINUX, texte: "[1, 2]" }))).toEqual(["racine"]);
  });

  it("LA SECTION DE CE SYSTÈME L'EMPORTE SUR LA PARTIE COMMUNE, et celle de l'autre est ignorée sans un mot", () => {
    const texte = JSON.stringify({
      plafond: 1.5,
      windows: { plafond: 2, modeles: "E:/modeles" },
      linux: { plafond: 3, modeles: "/mnt/modeles", affichage: "x11" },
    });
    const w = lireConfiguration({ ...WINDOWS, texte });
    expect(w.problemes).toEqual([]);
    expect(w.valeurs).toMatchObject({ plafond: 2, modeles: "E:\\modeles", affichage: "auto" });
    const l = lireConfiguration({ ...LINUX, texte });
    expect(l.problemes).toEqual([]);
    expect(l.valeurs).toMatchObject({ plafond: 3, modeles: "/mnt/modeles", affichage: "x11" });
    expect(codes(lireConfiguration({ ...LINUX, texte: JSON.stringify({ linux: [1] }) }))).toEqual(["section:linux"]);
  });

  it("UNE CLÉ INCONNUE, FAUSSE OU PROPRE À L'AUTRE SYSTÈME EST NOMMÉE, et le défaut s'applique", () => {
    const texte = JSON.stringify({ plafon: 2, plafond: 9, horsLigne: "oui", affichage: "x11", windows: { mystere: 1 } });
    const w = lireConfiguration({ ...WINDOWS, texte });
    expect(codes(w)).toEqual(["inconnue:plafon", "bornes:plafond", "type:horsLigne", "autre-systeme:affichage", "inconnue:mystere"]);
    expect(w.valeurs).toMatchObject({ plafond: 1, horsLigne: false, affichage: "auto" });
    const l = lireConfiguration({ ...LINUX, texte: JSON.stringify({ affichage: "mir" }) });
    expect(codes(l)).toEqual(["choix:affichage"]);
  });

  it("UN CHEMIN EST ABSOLU POUR CE SYSTÈME : barres obliques sous Windows, `~/` partout, et rien d'autre", () => {
    const w = (modeles: string) => lireConfiguration({ ...WINDOWS, texte: JSON.stringify({ modeles }) });
    expect(w("E:/modeles/attic").valeurs.modeles).toBe("E:\\modeles\\attic");
    expect(w("E:\\modeles").valeurs.modeles).toBe("E:\\modeles");
    expect(w("~/modeles").valeurs.modeles).toBe("C:\\Users\\f\\modeles");
    expect(w("\\\\serveur\\partage\\modeles").valeurs.modeles).toBe("\\\\serveur\\partage\\modeles");
    // `\modeles` serait « absolu » pour `path.win32`, mais résolu contre le lecteur courant.
    for (const faux of ["\\modeles", "modeles", "E:modeles", "/home/f/modeles"]) expect(codes(w(faux)), faux).toEqual(["chemin:modeles"]);
    const l = (modeles: string) => lireConfiguration({ ...LINUX, texte: JSON.stringify({ modeles }) });
    expect(l("/mnt/donnees/../modeles").valeurs.modeles).toBe("/mnt/modeles");
    expect(l("~/modeles").valeurs.modeles).toBe("/home/f/modeles");
    for (const faux of ["modeles", "E:/modeles", ""]) expect(codes(l(faux)), faux).toEqual(["chemin:modeles"]);
  });

  it("L'ENVIRONNEMENT L'EMPORTE SUR LE FICHIER, et une liste s'y sépare comme un `PATH`", () => {
    const texte = JSON.stringify({ plafond: 2, racines: ["E:/a"] });
    const w = lireConfiguration({ ...WINDOWS, texte, env: { ATTIC_PLAFOND: "3", ATTIC_RACINES: "E:\\x;F:/y", ATTIC_HORS_LIGNE: "1" } });
    expect(w.valeurs).toMatchObject({ plafond: 3, racines: ["E:\\x", "F:\\y"], horsLigne: true });
    expect(w.sources).toMatchObject({ plafond: "environnement", racines: "environnement", modeles: "defaut" });
    const l = lireConfiguration({ ...LINUX, env: { ATTIC_RACINES: "/srv/a:/srv/b" } });
    expect(l.valeurs.racines).toEqual(["/srv/a", "/srv/b"]);
    // UNE VARIABLE FAUSSE EST NOMMÉE, et la valeur du fichier reste.
    const faux = lireConfiguration({ ...LINUX, texte: JSON.stringify({ plafond: 2 }), env: { ATTIC_PLAFOND: "beaucoup" } });
    expect(faux.problemes).toEqual([{ code: "type", cle: "plafond", section: "environnement", detail: "ATTIC_PLAFOND" }]);
    expect(faux.valeurs.plafond).toBe(2);
  });

  it("SOUS LINUX, UN FICHIER INSCRIPTIBLE PAR LE GROUPE OU PAR TOUS N'EST PAS APPLIQUÉ", () => {
    expect(fichierAppliquable({ plateforme: "linux", mode: 0o100644 })).toBe(true);
    expect(fichierAppliquable({ plateforme: "linux", mode: 0o100600 })).toBe(true);
    expect(fichierAppliquable({ plateforme: "linux", mode: 0o100664 })).toBe(false);
    expect(fichierAppliquable({ plateforme: "linux", mode: 0o100646 })).toBe(false);
    expect(fichierAppliquable({ plateforme: "win32", mode: 0o100666 }), "sous Windows, le profil en tient lieu").toBe(true);
  });

  it("LE CHARGEMENT N'ÉCHOUE JAMAIS : absent, illisible ou refusé, il rend les défauts et l'environnement", () => {
    const absent = Object.assign(new Error("absent"), { code: "ENOENT" });
    const charge = (o: Record<string, unknown>) => chargerConfiguration({ chemin: "/home/f/.config/attic/config.json", ...LINUX, ...o });
    const a = charge({ statut: () => { throw absent; }, lire: () => "" });
    expect(a).toMatchObject({ fichier: "absent", problemes: [] });
    const i = charge({ statut: () => { throw Object.assign(new Error("x"), { code: "EACCES" }); }, lire: () => "" });
    expect(i.fichier).toBe("illisible");
    expect(codes(i)).toEqual(["illisible"]);
    const r = charge({ statut: () => ({ mode: 0o100666 }), lire: () => JSON.stringify({ plafond: 3 }), env: { ATTIC_HORS_LIGNE: "1" } });
    expect(r.fichier).toBe("refuse");
    expect(r.problemes[0]).toEqual({ code: "mode", detail: "666" });
    expect(r.valeurs, "le fichier refusé n'applique rien ; l'environnement, si").toMatchObject({ plafond: 1, horsLigne: true });
    const lu = charge({ statut: () => ({ mode: 0o100644 }), lire: () => JSON.stringify({ plafond: 3 }) });
    expect(lu).toMatchObject({ fichier: "lu", problemes: [] });
    expect(lu.valeurs.plafond).toBe(3);
  });

  it("UN DÉFAUT DE CHEMIN EST CELUI DE CETTE MACHINE, calculé depuis ce que l'installeur a posé", () => {
    expect(lireConfiguration(WINDOWS).valeurs.outils).toBe("C:\\Users\\f\\AppData\\Local\\Programs\\attic\\resources\\bin");
    expect(lireConfiguration(LINUX).valeurs.outils).toBe("/tmp/.mount_atticX1/resources/bin");
    // L'AppImage se monte ailleurs au lancement suivant : le défaut suit, rien n'est figé.
    expect(lireConfiguration({ ...LINUX, ressources: "/tmp/.mount_atticY2/resources" }).valeurs.outils).toBe("/tmp/.mount_atticY2/resources/bin");
  });

  it("LE FICHIER PROPOSÉ PORTE LES VALEURS EN VIGUEUR DE CE SYSTÈME, ET SE RELIT SANS UN PROBLÈME", () => {
    for (const systeme of [WINDOWS, LINUX]) {
      const texte = JSON.stringify(systeme === WINDOWS
        ? { plafond: 2, windows: { modeles: "E:/modeles" } }
        : { plafond: 2, linux: { modeles: "/mnt/modeles", affichage: "x11" } });
      const enVigueur = lireConfiguration({ ...systeme, texte });
      const propose = proposition({ valeurs: enVigueur.valeurs, plateforme: systeme.plateforme, schema: SCHEMA_ESSAI });
      const nom = systeme === WINDOWS ? "windows" : "linux";
      expect(Object.keys(propose), "une seule section, celle de ce système").toEqual([nom]);
      if (systeme === WINDOWS) expect("affichage" in propose.windows, "une clé propre à Linux n'est pas proposée sous Windows").toBe(false);
      const relu = lireConfiguration({ ...systeme, texte: JSON.stringify(propose) });
      expect(relu.problemes).toEqual([]);
      expect(relu.valeurs).toEqual(enVigueur.valeurs);
    }
    // UNE VALEUR ABSENTE N'EST PAS ÉCRITE : `null` serait du mauvais type à la relecture.
    expect("modeles" in proposition({ valeurs: lireConfiguration(LINUX).valeurs, plateforme: "linux", schema: SCHEMA_ESSAI }).linux).toBe(false);
  });

  it("CHAQUE PROBLÈME SE DIT EN UNE PHRASE, pour le journal du processus principal", () => {
    const tous = [
      ...lireConfiguration({ ...WINDOWS, texte: "{ faux" }).problemes,
      ...lireConfiguration({ ...WINDOWS, texte: "[]" }).problemes,
      ...lireConfiguration({ ...WINDOWS, texte: JSON.stringify({ x: 1, plafond: 9, horsLigne: 2, affichage: "x11", modeles: "a", windows: 3 }) }).problemes,
      ...lireConfiguration({ ...LINUX, texte: JSON.stringify({ affichage: "mir" }) }).problemes,
      { code: "illisible", detail: "EACCES" }, { code: "mode", detail: "666" }, { code: "schema", cle: "k" },
    ];
    expect(new Set(tous.map((p) => p.code))).toEqual(new Set(["syntaxe", "racine", "inconnue", "bornes", "type", "autre-systeme", "chemin", "section", "choix", "illisible", "mode", "schema"]));
    for (const p of tous) expect(formulerProbleme(p), p.code).not.toMatch(/^problème /);
    expect(formulerProbleme({ code: "jamais-vu" })).toBe("problème jamais-vu");
  });
});
