// electron/liens-externes.test.ts — Le navigateur du système ne s'ouvre, sans question, que sur les hôtes
// que cite Attic.
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// `window.open`, un lien `target=_blank` cliqué par script et `location.href` faisaient appeler
// `shell.openExternal` avec l'adresse entière, pour tout hôte et sans geste : une page où tournerait du
// script pouvait faire sortir ce qu'elle lit.
//
// ═══ LA RÈGLE (D12-A, décision de Fabien du 2026-12-14) ═══
//
// Les hôtes que citent les sources s'ouvrent sans question ; tout autre passe par la boîte d'Attic ; un
// autre schéma ne s'ouvre jamais. `tests-e2e/liens-externes-dans-application.spec.ts` tient la même
// règle dans l'application construite.
import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { HOTES_CITES, decisionLien, installerLiensExternes } = require("./liens-externes.cjs");

describe("la décision, pure", () => {
  it("un hôte cité s'ouvre sans question, quelle que soit la casse", () => {
    expect(decisionLien("https://github.com/FabienCouprie/attic/wiki")).toMatchObject({ action: "ouvrir", hote: "github.com" });
    expect(decisionLien("HTTPS://HuggingFace.co/x")).toMatchObject({ action: "ouvrir", hote: "huggingface.co" });
  });

  it("tout autre hôte se demande, y compris ceux qui imitent un hôte cité", () => {
    for (const adresse of [
      "https://sonde.invalid/?d=CANARI", "http://127.0.0.1:8080/", "https://github.com.sonde.invalid/",
      "https://sonde.invalid/?u=https://github.com/", "https://user@github.com/", "https://u:p@github.com/",
      "https://www.github.com/", "https://raw.githubusercontent.com/x", "https://huggingface.co/spaces/qui/x?d=CANARI",
      "https://HuggingFace.co/Spaces/qui/x",
    ]) expect(decisionLien(adresse).action, adresse).toBe("demander");
  });

  it("un autre schéma, ou une adresse illisible, est refusé", () => {
    for (const adresse of ["javascript:alert(1)", "file:///C:/Windows/win.ini", "attic-res://oonx/x", "mailto:a@b.c", "data:text/html,x", "", "pas une adresse"]) {
      expect(decisionLien(adresse).action, adresse).toBe("refuser");
    }
  });
});

// ─── LA LISTE ET LES SOURCES ───
//
// UN HÔTE CITÉ PAR `src/` ENTRE DANS `HOTES_CITES`, ou dans les exclusions ci-dessous avec sa raison.
// Une exclusion qui n'est plus citée se retire : la liste reste celle des sources, ni plus ni moins.
const EXCLUS: Record<string, string> = {
  "127.0.0.1": "l'adresse locale d'Ollama, jamais un lien",
  "cdn.jsdelivr.net": "source de code, où n'importe qui publie : jamais ouvert sans question",
};
const RACINE_SRC = join(__dirname, "..", "src");
const EXTENSIONS = /\.(ts|tsx|js|json|css|html)$/;
const ADRESSE = /https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) return fichiers(chemin);
    return EXTENSIONS.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : [];
  });
}

describe("la liste des hôtes cités suit les sources", () => {
  const cites = new Map<string, string>();
  for (const f of fichiers(RACINE_SRC)) {
    for (const m of readFileSync(f, "utf8").matchAll(ADRESSE)) {
      const hote = m[1].toLowerCase();
      if (!cites.has(hote)) cites.set(hote, relative(RACINE_SRC, f));
    }
  }

  it("elle lit bien les sources", () => {
    expect(cites.size, "aucune adresse lue : la recherche est cassée").toBeGreaterThan(20);
  });

  it("chaque hôte que cite `src/` est dans `HOTES_CITES` ou dans les exclusions", () => {
    const manquants = [...cites].filter(([h]) => !HOTES_CITES.includes(h) && !(h in EXCLUS)).map(([h, f]) => `${h} (${f})`);
    expect(manquants, [
      "", "Une adresse neuve est citée dans src/. Ajouter son hôte à HOTES_CITES de electron/liens-externes.cjs",
      "pour qu'il s'ouvre sans question, ou à EXCLUS de ce fichier avec sa raison (D12-A).", "",
    ].join("\n")).toEqual([]);
  });

  it("chaque hôte de `HOTES_CITES` et des exclusions est encore cité", () => {
    const orphelins = [...HOTES_CITES, ...Object.keys(EXCLUS)].filter((h) => !cites.has(h));
    expect(orphelins, "un hôte n'est plus cité dans src/ : le retirer de la liste").toEqual([]);
  });

  it("aucun hôte exclu n'est ouvert sans question", () => {
    expect(HOTES_CITES.filter((h: string) => h in EXCLUS)).toEqual([]);
  });
});

describe("ouvrir", () => {
  const preparer = (reponse = 1) => {
    const shell = { openExternal: vi.fn(async () => {}) };
    const journal = { warn: vi.fn() };
    let liberer: (() => void) | null = null;
    const boite = { showMessageBox: vi.fn((_p: unknown, _o?: unknown) => new Promise((ok) => { liberer = () => ok({ response: reponse }); })) };
    const liens = installerLiensExternes({ shell, journal });
    liens.brancherBoite({ boite, langue: () => "fr" });
    return { shell, journal, boite, liens, repondre: () => liberer?.() };
  };

  it("un hôte cité s'ouvre sans boîte", async () => {
    const { shell, boite, liens } = preparer();
    expect(await liens.ouvrir("https://github.com/x")).toBe(true);
    expect(shell.openExternal).toHaveBeenCalledWith("https://github.com/x");
    expect(boite.showMessageBox).not.toHaveBeenCalled();
  });

  it("un autre hôte attend la boîte : « Annuler » n'ouvre rien, « Ouvrir » ouvre", async () => {
    const non = preparer(1);
    const p = non.liens.ouvrir("https://sonde.invalid/?d=CANARI");
    await vi.waitFor(() => expect(non.boite.showMessageBox).toHaveBeenCalledTimes(1));
    const options = non.boite.showMessageBox.mock.calls[0][0] as { detail: string; buttons: string[]; cancelId: number; defaultId: number };
    expect(options.detail).toMatch(/^sonde\.invalid\n/);
    expect(options).toMatchObject({ buttons: ["Ouvrir", "Annuler"], cancelId: 1, defaultId: 1 });
    non.repondre();
    expect(await p).toBe(false);
    expect(non.shell.openExternal).not.toHaveBeenCalled();

    const oui = preparer(0);
    const q = oui.liens.ouvrir("https://sonde.invalid/?d=CANARI");
    await vi.waitFor(() => expect(oui.boite.showMessageBox).toHaveBeenCalled());
    oui.repondre();
    expect(await q).toBe(true);
    expect(oui.shell.openExternal).toHaveBeenCalledWith("https://sonde.invalid/?d=CANARI");
  });

  it("une seule boîte à la fois : la demande suivante est refusée sans boîte", async () => {
    const { shell, boite, liens, repondre } = preparer(0);
    const premiere = liens.ouvrir("https://une.invalid/");
    await vi.waitFor(() => expect(boite.showMessageBox).toHaveBeenCalledTimes(1));
    expect(await liens.ouvrir("https://deux.invalid/")).toBe(false);
    expect(await liens.commeShell.openExternal("https://trois.invalid/")).toBe(false);
    expect(boite.showMessageBox).toHaveBeenCalledTimes(1);
    repondre();
    await premiere;
    expect(shell.openExternal.mock.calls).toEqual([["https://une.invalid/"]]);
  });

  it("un autre schéma n'ouvre rien et ne demande rien ; sans boîte branchée, un hôte non cité est refusé", async () => {
    const { shell, boite, liens } = preparer(0);
    expect(await liens.ouvrir("file:///C:/Windows/win.ini")).toBe(false);
    expect(boite.showMessageBox).not.toHaveBeenCalled();
    const seul = installerLiensExternes({ shell, journal: { warn: vi.fn() } });
    expect(await seul.ouvrir("https://sonde.invalid/")).toBe(false);
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("le journal ne note que l'hôte, jamais ce que porte l'adresse", async () => {
    const { journal, liens, repondre } = preparer(1);
    const p = liens.ouvrir("https://sonde.invalid/chemin?d=CANARI");
    await vi.waitFor(() => expect(journal.warn).not.toHaveBeenCalled());
    repondre();
    await p;
    await liens.ouvrir("javascript:CANARI");
    const lignes = journal.warn.mock.calls.flat().join("\n");
    expect(lignes).toMatch(/sonde\.invalid/);
    expect(lignes).not.toMatch(/CANARI|chemin/);
  });
});

describe("un échec ne lève jamais", () => {
  it("le système qui refuse d'ouvrir, ou une boîte qui échoue, vaut « non ouvert », et libère la boîte", async () => {
    const shell = { openExternal: vi.fn(async () => { throw new Error("aucun navigateur"); }) };
    const journal = { warn: vi.fn() };
    const liens = installerLiensExternes({ shell, journal });
    expect(await liens.ouvrir("https://github.com/x")).toBe(false);
    liens.brancherBoite({ boite: { showMessageBox: vi.fn(async () => { throw new Error("boîte morte"); }) } });
    expect(await liens.ouvrir("https://sonde.invalid/")).toBe(false);
    liens.brancherBoite({ boite: { showMessageBox: vi.fn(async () => ({ response: 0 })) } });
    expect(await liens.ouvrir("https://sonde.invalid/")).toBe(false);
    expect(shell.openExternal).toHaveBeenCalledTimes(2);
    expect(journal.warn.mock.calls.flat().join("\n")).toMatch(/le système ne l'a pas ouvert/);
  });
});

describe("les trois voies passent par les liens externes", () => {
  const lire = (nom: string) => readFileSync(join(__dirname, nom), "utf8");
  it("seuls `liens-externes.cjs` et la garde de navigation, qui reçoit `commeShell`, appellent `openExternal`", () => {
    const appelants = readdirSync(__dirname).filter((f) => f.endsWith(".cjs") && /\.openExternal\s*\(/.test(lire(f)));
    expect(appelants.sort()).toEqual(["liens-externes.cjs", "navigation-et-pont.cjs"]);
    const principal = lire("main.cjs");
    expect(principal).toMatch(/installerNavigationEtPont\(\{\s*app, ipcMain, shell: liensExternes\.commeShell,/);
    expect(principal).toMatch(/setWindowOpenHandler\(\(\{ url \}\) => \{\s*void liensExternes\.ouvrir\(url, f\);/);
    expect(principal).toMatch(/if \(!\(await liensExternes\.ouvrir\(URL_DOC\)\)\) return \{ ok: false,/);
    expect(principal).toMatch(/liensExternes\.brancherBoite\(\{ boite: plantages\.boite,/);
  });
});
