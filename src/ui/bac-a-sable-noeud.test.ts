// @vitest-environment jsdom
// ui/bac-a-sable-noeud.test.ts — Quel cadre reçoit quel code, et ce que devient ce qui l'attendait.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// Le cadre d'un nœud installé se retrouvait par le seul identifiant du nœud, et son code n'y est
// posé qu'une fois. Un composant réimporté sous le même identifiant gardait donc le cadre de son
// ancienne version : c'est l'ancien code qui tournait, jusqu'au prochain lancement d'Attic.
//
// CE QUE CES CAS TIENNENT, ET CE QU'ILS NE TIENNENT PAS. jsdom n'a ni origine opaque ni page de cadre :
// l'isolation se mesure dans un vrai navigateur, par `tests-e2e/bac-a-sable-noeud.spec.ts`, qui porte
// aussi le cas du nœud réimporté. Ici, le cadre est un TÉMOIN qui suit le protocole de
// `public/cadre-noeud.html` (une pose par cadre, la seconde refusée), et ce qui est jugé est la tenue
// des comptes du côté de l'application : combien de cadres, lequel a quel code, et qu'aucune attente
// ne reste sans fin.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BAC_A_SABLE } from "./bac-a-sable-noeud";

interface CadreTemoin {
  code: string | null;
  poses: number;
  /** Les exécutions reçues, que le cas termine quand il veut. */
  attentes: { id: number; finir: (resultat: Record<string, unknown>) => void }[];
}

let temoins: CadreTemoin[] = [];
/** Vrai : les cadres ouverts ne s'annoncent jamais prêts, comme une page qui ne se charge pas. */
let muets = false;
const proprieteDOrigine = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");

beforeEach(() => {
  temoins = [];
  muets = false;
  const fenetres = new WeakMap<HTMLIFrameElement, { postMessage: (m: Record<string, unknown>) => void }>();
  Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
    configurable: true,
    get(this: HTMLIFrameElement) {
      // UN CADRE RETIRÉ N'A PLUS DE FENÊTRE, comme dans un navigateur.
      if (!this.isConnected) return null;
      let fenetre = fenetres.get(this);
      if (!fenetre) {
        const temoin: CadreTemoin = { code: null, poses: 0, attentes: [] };
        temoins.push(temoin);
        // L'ÉVÉNEMENT EST BÂTI À LA MAIN : sa source est le témoin, que le constructeur de
        // `MessageEvent` n'a pas à tenir pour une fenêtre.
        const repondre = (data: Record<string, unknown>) => {
          const e = new Event("message");
          Object.defineProperties(e, { data: { value: data }, source: { value: fenetre } });
          window.dispatchEvent(e);
        };
        fenetre = {
          postMessage: (m) => queueMicrotask(() => {
            if (m.type === "poser") {
              temoin.poses++;
              if (temoin.code !== null) { repondre({ id: m.id, type: "erreur", message: "code deja pose dans ce cadre" }); return; }
              if (String(m.code).includes("FAUTE")) { repondre({ id: m.id, type: "erreur", message: "Unexpected end of input" }); return; }
              temoin.code = String(m.code);
              repondre({ id: m.id, type: "pose" });
            } else if (m.type === "executer") {
              temoin.attentes.push({ id: Number(m.id), finir: (resultat) => repondre({ id: m.id, type: "fini", resultat }) });
            }
          }),
        };
        fenetres.set(this, fenetre);
        if (!muets) queueMicrotask(() => repondre({ type: "pret" }));
      }
      return fenetre;
    },
  });
});

afterEach(() => {
  for (const cle of ["n", "m", "lent"]) BAC_A_SABLE.oublier(cle);
  if (proprieteDOrigine) Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", proprieteDOrigine);
});

const cadresOuverts = () => document.querySelectorAll("iframe[sandbox='allow-scripts']").length;
/**
 * Laisse passer un tour, et CHARGE les cadres posés : la page d'un cadre s'annonce prête d'elle-même
 * dans un navigateur, et le témoin ne le fait qu'à la première lecture de sa fenêtre.
 */
const tour = async () => {
  for (const cadre of Array.from(document.querySelectorAll("iframe"))) void cadre.contentWindow;
  await new Promise((r) => setTimeout(r, 0));
};

/** Lance une exécution, et la termine dès que le témoin l'a reçue : rend le code qui l'a servie. */
async function passe(cle: string, code: string): Promise<string | null> {
  let finie = false;
  // L'ISSUE EST ÉCOUTÉE TOUT DE SUITE : un refus qui arrive pendant la boucle ne reste pas sans lecteur.
  const issue = BAC_A_SABLE.executer(cle, code, {}, () => {}).then(
    (r) => { finie = true; return r.servi as string | null; },
    (e) => { finie = true; return `REFUS:${(e as Error).message}`; });
  for (let i = 0; i < 50 && !finie; i++) {
    await tour();
    // LE DERNIER CADRE OUVERT D'ABORD : un cadre fermé peut garder une exécution que personne n'écoute plus.
    const t = [...temoins].reverse().find((x) => x.attentes.length > 0);
    if (t) t.attentes.shift()!.finir({ servi: t.code });
  }
  return finie ? issue : "SANS RÉPONSE";
}

describe("le cadre d'un nœud installé", () => {
  it("LE MÊME CODE GARDE SON CADRE, et n'y est posé qu'une fois", async () => {
    expect(await passe("n", "code 1")).toBe("code 1");
    expect(await passe("n", "code 1")).toBe("code 1");
    expect(cadresOuverts()).toBe(1);
    expect(temoins.map((t) => t.poses)).toEqual([1]);
  });

  it("UN CODE NEUF OUVRE UN CADRE NEUF, ET FERME L'ANCIEN : le nœud réimporté tourne sous son code", async () => {
    expect(await passe("n", "code 1")).toBe("code 1");
    expect(await passe("n", "code 2"), "l'ancien code a servi la passe du code neuf").toBe("code 2");
    expect(cadresOuverts(), "l'ancien cadre est resté ouvert").toBe(1);
    expect(temoins.map((t) => [t.code, t.poses]), "une seconde pose a été tentée dans l'ancien cadre").toEqual([["code 1", 1], ["code 2", 1]]);
    // ET LE RETOUR À L'ANCIEN CODE EST UN CODE NEUF AUSSI : aucun cadre n'est gardé de côté.
    expect(await passe("n", "code 1")).toBe("code 1");
    expect(temoins).toHaveLength(3);
    expect(cadresOuverts()).toBe(1);
  });

  it("UN CODE QUI NE SE POSAIT PAS SE POSE UNE FOIS CORRIGÉ", async () => {
    expect(await passe("n", "FAUTE")).toBe("REFUS:Unexpected end of input");
    expect(await passe("n", "FAUTE"), "le refus se redit tant que le code est le même").toBe("REFUS:Unexpected end of input");
    expect(await passe("n", "code corrigé")).toBe("code corrigé");
    expect(cadresOuverts()).toBe(1);
  });

  it("DEUX NŒUDS ONT CHACUN LE LEUR : le code neuf de l'un ne ferme pas le cadre de l'autre", async () => {
    expect(await passe("n", "code de n")).toBe("code de n");
    expect(await passe("m", "code de m")).toBe("code de m");
    expect(await passe("n", "code de n, version 2")).toBe("code de n, version 2");
    expect(await passe("m", "code de m")).toBe("code de m");
    expect(cadresOuverts()).toBe(2);
    expect(temoins).toHaveLength(3);
  });

  it("UNE EXÉCUTION EN VOL DANS UN CADRE FERMÉ EST RENDUE, par un refus qui dit pourquoi", async () => {
    const enVol = BAC_A_SABLE.executer("lent", "code 1", {}, () => {}).then(() => "FINIE", (e) => `REFUS:${(e as Error).message}`);
    for (let i = 0; i < 20 && !temoins[0]?.attentes.length; i++) await tour();
    expect(temoins[0]?.attentes, "l'exécution n'est pas partie : le cas ne prouverait rien").toHaveLength(1);
    expect(await passe("lent", "code 2")).toBe("code 2");
    expect(await enVol).toMatch(/^REFUS:Le cadre de ce composant installé a été fermé.* — The frame of this installed component was closed/);
  });

  it("ET UNE EXÉCUTION QUI ATTENDAIT ENCORE SON CADRE AUSSI : rien ne reste sans fin", async () => {
    muets = true;
    const attente = BAC_A_SABLE.executer("lent", "code 1", {}, () => {}).then(() => "FINIE", (e) => `REFUS:${(e as Error).message}`);
    await tour();
    expect(cadresOuverts()).toBe(1);
    BAC_A_SABLE.oublier("lent");
    expect(await attente).toMatch(/^REFUS:Le cadre de ce composant installé a été fermé/);
    expect(cadresOuverts()).toBe(0);
  });
});
