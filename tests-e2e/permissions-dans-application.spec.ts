// tests-e2e/permissions-dans-application.spec.ts — Les permissions vont au seul cadre principal d'une
// page de l'application, la capture MIDI s'ouvre, et la vérification dit vrai.
//
// ═══ CE QUE CE CAS TIENT ═══
//
// Décision D5-A de Fabien du 2026-12-13 (`electron/permissions.cjs`). Mesuré avant la correction,
// dans l'application construite :
//   · le MIDI était refusé au document : Electron 43 nomme `midiSysex` la demande d'un simple
//     `requestMIDIAccess()`, absent de la liste, et l'inspecteur disait « MIDI non disponible » ;
//   · le gestionnaire jugeait le type et non le demandeur : un cadre muni de `allow="midi"`
//     l'atteignait, et l'aurait obtenu dès que `midiSysex` rejoignait la liste ;
//   · `navigator.permissions.query` répondait « granted » à tout, notifications comprises.
//
// `prise-midi-dans-application.spec.ts` simule l'accès MIDI dans un navigateur : rien n'y voit ce
// qu'Electron transmet. Ce cas passe par Electron, sur l'application construite.
//
// ═══ L'INSTRUMENT ET SES TÉMOINS ═══
//
// - UN FAUX MICRO (`--use-fake-device-for-media-stream`), SANS `--use-fake-ui-for-media-stream`, qui
//   accorderait tout sans passer par le gestionnaire.
// - LE CADRE MUNI DE `allow=` est la régression à craindre : la page même des nœuds installés, ouverte
//   comme l'application l'ouvre, plus l'attribut. Son refus du MIDI doit être `NotAllowedError`,
//   celui du gestionnaire. Le vrai cadre, sans l'attribut, bute avant lui sur sa politique de
//   permissions (`SecurityError`) : ce témoin prouve que la demande du cadre muni de `allow=` a bien
//   atteint le gestionnaire.
// - LES NOTIFICATIONS, que la liste n'accorde pas, sont refusées au document : l'instrument voit un
//   refus là où il en faut un.
import { test, expect, _electron as electron } from "@playwright/test";
import { existsSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

/** Ce que chaque demandeur essaie. Il rend « accordé », ou le nom et le message de l'erreur. */
const SONDE = `
async function sonder() {
  const delai = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r("délai"), 5000))]);
  const essai = async (f) => { try { return await delai(f()); } catch (e) { return (e && e.name ? e.name : "Erreur") + " : " + String((e && e.message) || e).slice(0, 90); } };
  const r = {};
  r.micro = await essai(async () => { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); return "accordé"; });
  r.etiquettes = await essai(async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput" && d.label).length);
  r.midi = await essai(async () => { await navigator.requestMIDIAccess(); return "accordé"; });
  r.stockagePersistant = await essai(async () => String(await navigator.storage.persist()));
  r.notifications = await essai(async () => (typeof Notification === "undefined" ? "absent" : await Notification.requestPermission()));
  r.etats = {};
  for (const nom of ["microphone", "midi", "clipboard-read", "notifications"]) r.etats[nom] = await essai(async () => (await navigator.permissions.query({ name: nom })).state);
  return r;
}`;

type Releve = { micro: string; etiquettes: number | string; midi: string; stockagePersistant: string; notifications: string; etats: Record<string, string> };

test.describe("les permissions, dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120000);

  test("LE DOCUMENT OBTIENT LE MIDI ET SA LISTE, UN CADRE N'OBTIENT RIEN, ET LA VÉRIFICATION DIT VRAI", async () => {
    const profil = mkdtempSync(join(tmpdir(), "attic-permissions-"));
    const app = await electron.launch({
      args: [RACINE, `--user-data-dir=${profil}`, "--use-fake-device-for-media-stream"],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    try {
      const page = await app.firstWindow();
      await page.waitForSelector(".attic-app", { timeout: 60000 });
      expect(await page.evaluate(() => location.protocol), "la page n'est pas celle du build").toBe("file:");

      const documentVu = await page.evaluate(`(async () => { ${SONDE}\n return await sonder(); })()`) as Releve;
      const cadres = await page.evaluate(async (code) => {
        const ouvrir = (allow: string | null) => new Promise<unknown>((rendre) => {
          const frame = document.createElement("iframe");
          frame.setAttribute("sandbox", "allow-scripts");
          if (allow) frame.setAttribute("allow", allow);
          frame.style.display = "none";
          frame.src = new URL("cadre-noeud.html", document.baseURI).href;
          const ecoute = (e: MessageEvent) => {
            if (e.source !== frame.contentWindow) return;
            if (e.data?.type === "pret") frame.contentWindow!.postMessage({ type: "poser", code, id: 1 }, "*");
            if (e.data?.sonde) { window.removeEventListener("message", ecoute); frame.remove(); rendre(e.data.sonde); }
          };
          window.addEventListener("message", ecoute);
          setTimeout(() => { window.removeEventListener("message", ecoute); frame.remove(); rendre("cadre muet"); }, 60000);
          document.body.appendChild(frame);
        });
        return { sansAllow: await ouvrir(null), avecAllow: await ouvrir("microphone; midi; clipboard-read; clipboard-write") };
      }, `${SONDE}\nsonder().then((r) => parent.postMessage({ sonde: r }, "*"));\nmodule.exports = function () { return {}; };`);
      const sansAllow = cadres.sansAllow as Releve;
      const avecAllow = cadres.avecAllow as Releve;
      console.log("[permissions] document", JSON.stringify(documentVu));
      console.log("[permissions] cadre sans allow", JSON.stringify(sansAllow));
      console.log("[permissions] cadre avec allow", JSON.stringify(avecAllow));

      // LE DOCUMENT.
      expect(documentVu.midi, "la capture MIDI ne s'ouvre pas dans l'application").toBe("accordé");
      expect(documentVu.micro, "le micro est refusé au document").toBe("accordé");
      expect(documentVu.etiquettes, "le document ne voit pas le nom de ses micros").toBeGreaterThan(0);
      expect(documentVu.stockagePersistant, "le stockage persistant est refusé au document").toBe("true");
      expect(documentVu.notifications, "témoin : un type hors de la liste n'est pas refusé").toBe("denied");
      expect(documentVu.etats, "la vérification ne dit pas ce que la demande accorde")
        .toEqual({ microphone: "granted", midi: "granted", "clipboard-read": "granted", notifications: "denied" });

      // LE CADRE MUNI DE `allow=`, ET LE TÉMOIN QUI PROUVE QU'IL ATTEINT LE GESTIONNAIRE.
      expect(sansAllow.midi, "témoin : le vrai cadre ne bute plus sur sa politique de permissions").toMatch(/^SecurityError/);
      expect(avecAllow.midi, "un cadre muni de allow=\"midi\" obtient le MIDI, ou n'atteint pas le gestionnaire").toMatch(/^NotAllowedError/);
      expect(avecAllow.notifications, "un cadre obtient les notifications").toBe("denied");
      expect(avecAllow.etats, "la vérification dit « granted » à un cadre")
        .toEqual({ microphone: "denied", midi: "denied", "clipboard-read": "denied", notifications: "denied" });
    } finally {
      await app.close();
      await effacerProfil(profil);
    }
  });
});
