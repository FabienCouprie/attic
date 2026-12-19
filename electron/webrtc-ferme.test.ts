// electron/webrtc-ferme.test.ts — WebRTC ne sort pas de la machine (D14-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// WebRTC n'est pas une requête HTTP : ni la politique, ni le filtre de la session, ni le hors-ligne
// strict ne le voyaient. STUN, TURN par TCP et un pair distant sortaient vers toute adresse, depuis le
// document, le cadre des nœuds et un cadre fils `srcdoc` de celui-ci.
//
// ═══ CE QUE CES CAS TIENNENT ═══
//
// Le frein sur chaque contenu, présent et à venir ; un mandataire mort, sur la machine, que seule la
// liste des sorties de D13 contourne ; les deux posés et attendus avant la première fenêtre ; et
// aucun autre module qui règle le mandataire ou le frein. `tests-e2e/webrtc-dans-application.spec.ts`
// tient la même règle dans l'application construite, avec un témoin.
import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require_ = createRequire(import.meta.url);
const { SORTIES, contournementsDuMandataire } = require_("./sorties-de-la-page.cjs");
const { FREIN, MANDATAIRE_MORT, reglageDuMandataire, fermerWebRTC } = require_("./webrtc-ferme.cjs");

type Contenu = { setWebRTCIPHandlingPolicy: (p: string) => void; politique?: string };
const contenu = (): Contenu => {
  const c: Contenu = { setWebRTCIPHandlingPolicy: (p) => { c.politique = p; } };
  return c;
};

/** Une application, des contenus et une session simulés, qui notent ce qu'on leur fait. */
function simuler(presents: Contenu[] = []) {
  const ecouteurs: Record<string, (e: unknown, c: Contenu) => void> = {};
  const ordre: string[] = [];
  return {
    ordre,
    nouveau: (c: Contenu) => ecouteurs["web-contents-created"]?.({}, c),
    app: { on: (nom: string, f: (e: unknown, c: Contenu) => void) => { ordre.push(`app.on ${nom}`); ecouteurs[nom] = f; } },
    webContents: { getAllWebContents: () => presents },
    session: {
      setProxy: vi.fn(async (r: unknown) => { ordre.push(`setProxy ${JSON.stringify(r)}`); }),
      closeAllConnections: vi.fn(async () => { ordre.push("closeAllConnections"); }),
    },
  };
}

describe("le mandataire mort", () => {
  it("ne laisse passer que la liste des sorties de D13, une règle par entrée", () => {
    expect(contournementsDuMandataire()).toBe("huggingface.co,*.huggingface.co,*.hf.co,cdn.jsdelivr.net");
    const regles = contournementsDuMandataire().split(",");
    for (const s of SORTIES) expect(regles, JSON.stringify(s)).toContain(s.domaine ? `*.${s.domaine}` : s.hote);
    expect(regles.length).toBe(new Set(SORTIES.map((s: { hote?: string; domaine?: string }) => s.domaine ? `*.${s.domaine}` : s.hote)).size);
  });

  it("est sur la machine, et vaut pour tout schéma", () => {
    expect(MANDATAIRE_MORT).toBe("127.0.0.1:9");
    expect(reglageDuMandataire()).toEqual({ mode: "fixed_servers", proxyRules: "127.0.0.1:9", proxyBypassRules: contournementsDuMandataire() });
  });
});

describe("fermerWebRTC", () => {
  it("freine les contenus présents et ceux à venir, puis pose le mandataire et ferme les connexions ouvertes", async () => {
    const present = contenu();
    const s = simuler([present]);
    await fermerWebRTC(s);
    expect(present.politique).toBe(FREIN);
    expect(FREIN).toBe("disable_non_proxied_udp");
    const neuf = contenu();
    s.nouveau(neuf);
    expect(neuf.politique).toBe("disable_non_proxied_udp");
    expect(s.session.setProxy).toHaveBeenCalledWith(reglageDuMandataire());
    expect(s.ordre.at(-1)).toBe("closeAllConnections");
  });

  it("arme le frein des contenus à venir avant de rendre la main, sans attendre le mandataire", () => {
    const s = simuler();
    const promesse = fermerWebRTC(s);
    expect(s.ordre[0]).toBe("app.on web-contents-created");
    return promesse;
  });
});

describe("main.cjs", () => {
  const main = readFileSync(join(__dirname, "main.cjs"), "utf8");
  const pret = main.slice(main.indexOf("app.whenReady().then("));

  it("ferme WebRTC sur la session par défaut, et l'attend avant la première fenêtre", () => {
    expect(pret.startsWith("app.whenReady().then(async () => {")).toBe(true);
    const appel = pret.indexOf("fermerWebRTC({ app, webContents, session: session.defaultSession })");
    const attente = pret.indexOf("await webrtcFerme;");
    const fenetre = pret.indexOf("\n  creerFenetre();");
    expect(appel).toBeGreaterThan(0);
    expect(attente).toBeGreaterThan(appel);
    expect(fenetre).toBeGreaterThan(attente);
  });

  it("aucun autre module du principal ne règle le mandataire ni le frein", () => {
    const fautifs = readdirSync(__dirname)
      .filter((f) => f.endsWith(".cjs") && f !== "webrtc-ferme.cjs")
      .filter((f) => /\.setProxy\(|setWebRTCIPHandlingPolicy\(|setWebRTCUDPPortRange\(/.test(readFileSync(join(__dirname, f), "utf8")));
    expect(fautifs).toEqual([]);
  });
});
