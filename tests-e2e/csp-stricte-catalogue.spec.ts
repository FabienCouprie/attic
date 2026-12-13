// tests-e2e/csp-stricte-catalogue.spec.ts — Quel composant évalue du code, à l'exécution ?
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// `unsafe-eval` a quitté la politique du document le 2026-10-27. Ce qui l'autorisait se lisait à
// la construction : le cadre des nœuds installés, et `ndarray` sous Magenta, qui fabriquait du code
// dès l'import. Mais une lecture du code livré ne dit pas ce qu'un composant fait QUAND IL TOURNE :
// une bibliothèque peut compiler une fonction au premier appel seulement, sur un chemin que la
// lecture n'a pas suivi. Cela se mesure, composant par composant.
//
// L'INSTRUMENT. Le banc de mesure, sur chaque composant du registre, la réponse du document
// recevant la MÊME politique que l'application (`electron/politique-securite.cjs`, chargé ici et
// non recopié). Toute évaluation refusée lève un `securitypolicyviolation` dans la page et une
// ligne de console ; les deux sont relevés.
//
// LE SCRIPT EN LIGNE AUSSI, depuis le 2026-12-13 (décision D8-A) : le document n'en admet plus. Le
// relevé compte donc aussi les gestionnaires en attribut (`script-src-attr`) et les balises
// `<script>` sans fichier (`script-src-elem`). Ce banc tourne sur le serveur de développement, où
// Vite pose dans la page le préambule de React : LES SCRIPTS EN LIGNE DE LA PAGE SERVIE, et eux
// seuls, sont admis par leur empreinte, comme l'application construite admet son polyfill par son
// fichier. Tout autre script en ligne est refusé et relevé.
//
// CE QU'ELLE NE VOIT PAS, et il faut le dire : les WORKERS. Leur politique vient de la réponse de
// leur propre script, que cette épreuve ne réécrit pas, et leurs violations ne remontent pas au
// document. La lecture du code livré n'y a trouvé que des replis gardés — `Function('return this')`
// derrière un test de `globalThis`, un `eval` d'`inquire` dans un `try`.
//
//   CSP_STRICTE=1 npx playwright test tests-e2e/csp-stricte-catalogue.spec.ts
//   CSP_STRICTE=1 COMPOSANTS=ddsp-tone-transfer,csound npx playwright test tests-e2e/csp-stricte-catalogue.spec.ts
//
// ELLE NE TOURNE QUE SI ON LA DEMANDE : elle parcourt le catalogue entier, ce qui se compte en
// dizaines de minutes, comme la base des graines.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { JSDOM } from "jsdom";

import { mesurerComposant } from "./banc-mesure";
import { serveurDeVerification } from "./serveur-de-developpement";

const exiger = createRequire(import.meta.url);
const { politiquePour, CSP_DOCUMENT, CSP_DOCUMENT_DEVELOPPEMENT } = exiger("../electron/politique-securite.cjs") as {
  politiquePour: (u: string, o?: { developpement?: string }) => string; CSP_DOCUMENT: string; CSP_DOCUMENT_DEVELOPPEMENT: string;
};

/**
 * La politique du document, plus l'empreinte de chaque script en ligne DE CETTE PAGE : le préambule
 * de Vite, que l'application construite n'a pas. Un script injecté plus tard n'a pas d'empreinte.
 */
function avecLesScriptsDeLaPage(politique: string, html: string): string {
  // LUE PAR UN ANALYSEUR HTML, et non par une expression : l'empreinte est celle du texte du script
  // tel que le navigateur l'a lu, et une balise écrite autrement ne passe pas sans la sienne.
  const empreintes = [...new JSDOM(html).window.document.querySelectorAll("script")]
    .filter((s) => !s.hasAttribute("src"))
    .map((s) => `'sha256-${createHash("sha256").update(s.textContent ?? "", "utf8").digest("base64")}'`);
  return empreintes.length ? politique.replace("script-src 'self'", `script-src 'self' ${empreintes.join(" ")}`) : politique;
}

const devUrl = serveurDeVerification(5263);
const COMPOSANTS = process.env.COMPOSANTS
  ? process.env.COMPOSANTS.split(",").map((s) => s.trim()).filter(Boolean) : [];
/** Reprendre le relevé à ce composant, inclus : une passe entière dure plus d'une heure. */
const DEPUIS = process.env.DEPUIS ?? "";
/**
 * LE DÉLAI D'UN COMPOSANT. Sans lui, un composant qui confie une génération à Ollama — relevé le
 * 2026-10-27, un modèle de 24 Go qui tournait sur la machine — bloquait le relevé entier pendant
 * plus de vingt minutes. Un composant trop long est NOMMÉ comme non mesuré : ce n'est pas un refus
 * de la politique, et le compter comme tel, ou le taire, fausserait le relevé dans les deux sens.
 */
const DELAI_MS = 240_000;

test.describe("la politique stricte, sur tout le catalogue", () => {
  test.skip(process.env.CSP_STRICTE !== "1", "Épreuve longue : CSP_STRICTE=1 pour la lancer.");
  test.setTimeout(7_200_000);

  test("AUCUN COMPOSANT N'ÉVALUE DE CODE NI N'EXÉCUTE DE SCRIPT EN LIGNE DANS LE DOCUMENT", async ({ page }) => {
    // LA POLITIQUE EST POSÉE SUR CE QUI EN A UNE À SOI, par l'adresse : la page de l'application,
    // celle du cadre isolé, et le worker de Vosk, chacun la sienne, comme le fait le processus
    // principal. Le worker de Vosk compte : sans politique posée sur sa réponse, il tournerait ici
    // sans aucune, et passerait pour la mauvaise raison.
    await page.route((u) => u.pathname === "/" || u.pathname.endsWith(".html") || u.pathname.endsWith("/vosk-worker.js"), async (route) => {
      const reponse = await route.fetch();
      // LE CADRE ET VOSK N'ONT LA LEUR QU'À LEUR ADRESSE EXACTE (D9-A) : celle du serveur de ce banc.
      // Son document, lui, reçoit la politique STRICTE, et non celle du développement, qui admet le
      // script en ligne : ce banc n'admet que les scripts de la page servie, par leur empreinte.
      const choisie = politiquePour(route.request().url(), { developpement: devUrl });
      const politique = choisie === CSP_DOCUMENT_DEVELOPPEMENT ? CSP_DOCUMENT : choisie;
      if (politique !== CSP_DOCUMENT) {
        await route.fulfill({ response: reponse, headers: { ...reponse.headers(), "content-security-policy": politique } });
        return;
      }
      const corps = await reponse.text();
      await route.fulfill({
        response: reponse, body: corps,
        headers: { ...reponse.headers(), "content-security-policy": avecLesScriptsDeLaPage(politique, corps) },
      });
    });
    const refus: string[] = [];
    let courant = "(démarrage)";
    page.on("console", (m) => {
      const t = m.text();
      if (/unsafe-eval|Refused to evaluate|EvalError|Refused to execute|unsafe-inline/i.test(t)) refus.push(`${courant} · console : ${t.slice(0, 160)}`);
    });
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => {
        if (/script-src/.test(e.effectiveDirective)) {
          const w = window as unknown as { __refusCsp__?: string[] };
          (w.__refusCsp__ ??= []).push(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`);
        }
      });
    });

    await page.goto(devUrl);
    await page.waitForSelector(".attic-app", { timeout: 30000 });
    // L'INSTRUMENT SE MESURE D'ABORD : la politique doit refuser un `eval` posé exprès, sans quoi
    // un relevé vide ne prouverait rien.
    // DIFFÉRÉ D'UNE TÂCHE : évalué dans celle de DevTools, l'appel passerait quoi que dise la
    // politique — c'est ce que ce témoin a d'abord rendu, « passe », sous la politique stricte.
    const temoin = await page.evaluate(() => new Promise<string>((r) => setTimeout(() => {
      try { new Function("return 1")(); r("passe"); } catch (e) { r((e as Error).name); }
    }, 0)));
    expect(temoin, "la politique stricte n'est pas appliquée : le relevé ne vaudrait rien").toBe("EvalError");
    // ET UN GESTIONNAIRE EN ATTRIBUT, posé exprès, doit être refusé : sans quoi le script en ligne ne
    // serait pas relevé. Son refus est le témoin : il est ôté du relevé avant le catalogue.
    const avantTemoin = refus.length;
    const enLigne = await page.evaluate(() => new Promise<string>((r) => setTimeout(() => {
      const w = window as unknown as Record<string, unknown>;
      document.body.insertAdjacentHTML("beforeend",
        "<img id=\"csp-temoin\" src=\"data:,\" onerror=\"window.__csp_temoin__='execute'\" style=\"display:none\">");
      setTimeout(() => { document.getElementById("csp-temoin")?.remove(); r(String(w.__csp_temoin__ ?? "refuse")); }, 300);
    }, 0)));
    expect(enLigne, "le script en ligne passe : le relevé ne le verrait pas").toBe("refuse");
    const vusTemoin = await page.evaluate(() => (window as unknown as { __refusCsp__?: string[] }).__refusCsp__ ?? []);
    expect(vusTemoin.some((v) => v.startsWith("script-src-attr")), "le refus du témoin n'est pas relevé").toBe(true);
    refus.splice(avantTemoin);
    await page.evaluate(() => { (window as unknown as { __refusCsp__?: string[] }).__refusCsp__ = []; });

    const ids = await page.evaluate(async () => {
      const idx = await import("/src/plugins/index.ts") as unknown as {
        chargerToutesLesFiches: () => Promise<{ id: string }[]>;
      };
      return (await idx.chargerToutesLesFiches()).map((f) => f.id).sort();
    });
    const choisis = COMPOSANTS.length > 0 ? ids.filter((i) => COMPOSANTS.includes(i)) : ids;
    const aFaire = DEPUIS ? choisis.filter((i) => i >= DEPUIS) : choisis;
    expect(aFaire.length).toBeGreaterThan(0);

    let mesures = 0;
    const tropLongs: string[] = [];
    for (const [i, id] of aFaire.entries()) {
      courant = id;
      try {
        const m = await Promise.race([
          mesurerComposant(page, devUrl, id, {}),
          new Promise<"TROP LONG">((r) => setTimeout(() => r("TROP LONG"), DELAI_MS)),
        ]);
        if (m === "TROP LONG") {
          tropLongs.push(id);
          // LA PAGE EST ENCORE OCCUPÉE PAR CE COMPOSANT : la suivante la remplace, ce qui l'abandonne.
          await page.goto("about:blank");
          continue;
        }
        mesures++;
        // NOMMÉS UN À UN, ILS DISENT CE QU'ILS ONT RENDU : passer sans refus ne prouve pas d'avoir
        // travaillé — un modèle absent fait aussi finir vite.
        if (COMPOSANTS.length > 0) console.log(`[csp] ${id} · ${m.erreur ? `ERREUR ${m.erreur}` : m.message ?? "(sans message)"}`.slice(0, 240));
        if (m.erreur && /EvalError|unsafe-eval|Refused to evaluate|Refused to execute|unsafe-inline/i.test(m.erreur)) refus.push(`${id} · erreur : ${m.erreur.slice(0, 160)}`);
        const vus = await page.evaluate(() => (window as unknown as { __refusCsp__?: string[] }).__refusCsp__ ?? []);
        for (const v of vus) refus.push(`${id} · violation : ${v}`);
      } catch (e) {
        refus.push(`${id} · le banc a levé : ${String((e as Error).message).slice(0, 120)}`);
      }
      if ((i + 1) % 25 === 0) console.log(`${i + 1}/${aFaire.length} · ${refus.length} refus · dernier : ${id}`);
    }
    console.log(`[csp] ${mesures}/${aFaire.length} composants passés sur le banc sous la politique stricte`);
    if (tropLongs.length) console.log(`[csp] NON MESURÉS, plus de ${DELAI_MS / 1000} s : ${tropLongs.join(", ")}`);
    for (const r of refus) console.log(`  ${r}`);
    expect(refus, "ces composants évaluent du code ou exécutent du script en ligne dans le document, ou le banc a levé").toEqual([]);
  });
});
