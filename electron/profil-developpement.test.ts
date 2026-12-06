// electron/profil-developpement.test.ts — Le développement sur son propre profil, et le drapeau qui
// l'emporte.
//
// Ce que ces tests protègent : le développement ne démarre plus sur le profil de l'application
// installée, dont il effaçait le stockage (voir l'en-tête du module), et un `--user-data-dir` donné
// n'est jamais écrasé par `setPath`. Le dernier cas lit `main.cjs` : un `getPath("userData")` placé
// avant la pose lirait encore le profil installé, et rien d'autre ne le verrait au chargement.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const { profilDeDeveloppement, poserProfilDeDeveloppement } = require_("./profil-developpement.cjs");

const INSTALLE = join("/u", "AppData", "Roaming", "attic");

describe("profilDeDeveloppement", () => {
  it("rend le voisin suffixé de -dev en développement", () => {
    expect(profilDeDeveloppement({ dev: true, drapeau: false, userData: INSTALLE }))
      .toBe(join("/u", "AppData", "Roaming", "attic-dev"));
  });

  it("laisse le profil d'Electron hors du développement", () => {
    expect(profilDeDeveloppement({ dev: false, drapeau: false, userData: INSTALLE })).toBeNull();
  });

  it("laisse le profil du drapeau --user-data-dir, même en développement", () => {
    expect(profilDeDeveloppement({ dev: true, drapeau: true, userData: INSTALLE })).toBeNull();
  });

  it("ne fabrique rien sans profil d'origine", () => {
    expect(profilDeDeveloppement({ dev: true, drapeau: false, userData: "" })).toBeNull();
    expect(profilDeDeveloppement({ dev: true, drapeau: false })).toBeNull();
  });
});

/** Une application d'Electron réduite à ce que la pose lit et écrit. */
function application({ drapeau }: { drapeau: boolean }) {
  const poses: [string, string][] = [];
  let userData = INSTALLE;
  return {
    poses,
    app: {
      getPath: (nom: string) => { expect(nom).toBe("userData"); return userData; },
      setPath: (nom: string, valeur: string) => { poses.push([nom, valeur]); userData = valeur; },
      commandLine: { hasSwitch: (nom: string) => nom === "user-data-dir" && drapeau },
    },
  };
}

describe("poserProfilDeDeveloppement", () => {
  it("pose le profil du développement, une fois, et rend celui qu'Electron avait choisi", () => {
    const { app, poses } = application({ drapeau: false });
    const r = poserProfilDeDeveloppement({ app, dev: true });
    expect(poses).toEqual([["userData", join("/u", "AppData", "Roaming", "attic-dev")]]);
    expect(r).toEqual({ profil: join("/u", "AppData", "Roaming", "attic-dev"), profilElectron: INSTALLE });
  });

  it("ne touche à rien quand --user-data-dir est donné", () => {
    const { app, poses } = application({ drapeau: true });
    expect(poserProfilDeDeveloppement({ app, dev: true })).toEqual({ profil: null, profilElectron: INSTALLE });
    expect(poses).toEqual([]);
  });

  it("ne touche à rien hors du développement", () => {
    const { app, poses } = application({ drapeau: false });
    expect(poserProfilDeDeveloppement({ app, dev: false })).toEqual({ profil: null, profilElectron: INSTALLE });
    expect(poses).toEqual([]);
  });
});

describe("main.cjs pose le profil avant de lire userData", () => {
  /** Le code seul : un `getPath("userData")` cité en commentaire n'est pas une lecture. */
  const code = readFileSync(new URL("./main.cjs", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/(\s)\/\/.*$/, "$1")).join("\n");

  it("aucun getPath(\"userData\") ne précède la pose", () => {
    const pose = code.indexOf("poserProfilDeDeveloppement(");
    const lecture = code.search(/getPath\(\s*["']userData["']\s*\)/);
    expect(pose, "main.cjs n'appelle pas poserProfilDeDeveloppement").toBeGreaterThan(-1);
    expect(lecture, "main.cjs ne lit plus userData : ce cas ne garde plus rien").toBeGreaterThan(-1);
    expect(pose, "un getPath(\"userData\") précède la pose du profil du développement").toBeLessThan(lecture);
  });

  it("DEV est connu avant la pose", () => {
    const dev = code.search(/const DEV\s*=/);
    expect(dev).toBeGreaterThan(-1);
    expect(dev).toBeLessThan(code.indexOf("poserProfilDeDeveloppement("));
  });
});
