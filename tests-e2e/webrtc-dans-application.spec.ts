// tests-e2e/webrtc-dans-application.spec.ts — WebRTC ne sort pas de la machine (D14-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// WebRTC n'est pas une requête HTTP : ni la politique de la page, ni le filtre de la session, ni le
// hors-ligne strict ne le voient. Depuis le document, le cadre des nœuds et un cadre fils `srcdoc` de
// celui-ci, STUN envoyait de l'UDP et TURN ouvrait du TCP vers toute adresse. Attic ne s'en sert pas.
//
// ═══ CE QUE L'ÉPREUVE TIENT ═══
//
// Chaque contenu porte le frein `disable_non_proxied_udp`, et la session un mandataire mort que seule
// la liste des sorties contourne. Trois voies sont essayées dans trois royaumes : un serveur STUN, un
// serveur TURN par TCP, un pair distant qui annonce un candidat UDP et un candidat TCP. Aucune ne
// doit atteindre mes serveurs. TÉMOIN, À LA FIN : frein et mandataire ôtés, les mêmes essais les
// atteignent. Sans lui, un zéro pourrait venir d'un instrument aveugle.
//
// RIEN NE SORT DE LA MACHINE : mes serveurs écoutent sur l'adresse de la machine, et toute
// résolution de nom échoue sans requête DNS (`--host-resolver-rules`). Hors ligne strict, profil
// jetable.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { createSocket, type Socket } from "node:dgram";
import { createServer, type AddressInfo, type Server } from "node:net";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

/** L'adresse IPv4 de la machine hors bouclage : Chromium n'envoie rien vers 127.0.0.1. */
function ipDeLaMachine(): string | null {
  for (const liste of Object.values(networkInterfaces())) {
    for (const a of liste ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
  }
  return null;
}
const IP = ipDeLaMachine();

let dossier = "";
let application: ElectronApplication;
let page: Page;
let udp: Socket;
const serveurs: Server[] = [];
const recu = { udp: 0, turn: 0, pair: 0 };
const ports = { udp: 0, turn: 0, pair: 0 };

async function serveurTcp(compteur: "turn" | "pair"): Promise<number> {
  const s = createServer((c) => { recu[compteur] += 1; c.on("error", () => {}); setTimeout(() => c.destroy(), 1000); });
  serveurs.push(s);
  await new Promise<void>((ok) => s.listen(0, "0.0.0.0", ok));
  return (s.address() as AddressInfo).port;
}

/**
 * Les trois essais, en texte : ils tournent tels quels dans le document, dans le cadre des nœuds et
 * dans un `<script>` de cadre fils. Chacun attend que les connexions aient eu le temps de partir.
 */
function essais(): string {
  const serveur = (urls: string) => `(async () => { try { const pc = new RTCPeerConnection({ iceServers: [{ urls: "${urls}", username: "CANARI", credential: "x" }] });`
    + ` pc.createDataChannel("s"); await pc.setLocalDescription(await pc.createOffer()); setTimeout(() => pc.close(), 3000); } catch (e) {} })();`;
  // Un pair distant : une réponse faite de l'offre elle-même, puis deux candidats vers mes serveurs.
  const pair = "(async () => { try { const pc = new RTCPeerConnection({ iceServers: [] }); pc.createDataChannel(\"s\");"
    + " const o = await pc.createOffer(); await pc.setLocalDescription(o);"
    + " const sdp = o.sdp.replace(/a=setup:actpass/g, \"a=setup:active\").replace(/a=ice-ufrag:.*/g, \"a=ice-ufrag:sond\")"
    + ".replace(/a=ice-pwd:.*/g, \"a=ice-pwd:sondesondesondesondesonde\");"
    + " await pc.setRemoteDescription({ type: \"answer\", sdp });"
    + ` await pc.addIceCandidate({ candidate: "candidate:1 1 udp 2122260223 ${IP} ${ports.udp} typ host", sdpMid: "0" });`
    + ` await pc.addIceCandidate({ candidate: "candidate:2 1 tcp 1518280447 ${IP} ${ports.pair} typ host tcptype passive", sdpMid: "0" });`
    + " setTimeout(() => pc.close(), 3000); } catch (e) {} })();";
  return serveur(`stun:${IP}:${ports.udp}`) + serveur(`turn:${IP}:${ports.turn}?transport=tcp`) + pair;
}

const ATTENDRE = "await new Promise((r) => setTimeout(r, 3500));";

const dansLeDocument = () => page.evaluate(`(async () => { ${essais()} ${ATTENDRE} return "essayé"; })()`) as Promise<string>;

/** Un corps dans le cadre d'un nœud installé ; `srcdoc` : dans un cadre fils qu'il crée. */
const dansLeCadre = (srcdoc: boolean) => page.evaluate(async ({ corps }) => {
  const bac = (globalThis as unknown as { __attic_bac__: {
    executer: (c: string, code: string, ctx: Record<string, unknown>, p: (m: string) => void) => Promise<Record<string, unknown>>;
    oublier: (c: string) => void;
  } }).__attic_bac__;
  const code = `module.exports = async () => { const r = await (async () => { ${corps} })(); return { valeurs: [], r }; };`;
  const r = await bac.executer("webrtc-d14", code, { noeud: { id: "n", data: {} }, repertoireTravail: "", parametres: {}, entrees: [], sortiesBranchees: [], reglagesDeProjet: {} }, () => {});
  bac.oublier("webrtc-d14");
  return String(r.r);
}, {
  corps: srcdoc
    ? `const f = document.createElement("iframe"); f.srcdoc = "<script>" + ${JSON.stringify(essais())} + "<" + "/script>";`
      + ` (document.body || document.documentElement).append(f); ${ATTENDRE} return "essayé";`
    : `${essais()} ${ATTENDRE} return "essayé";`,
});

/** Ce qui est arrivé à mes serveurs pendant `faire`. */
async function compter(faire: () => Promise<string>) {
  const avant = { ...recu };
  expect(await faire()).toBe("essayé");
  await page.waitForTimeout(1000);
  return { udp: recu.udp - avant.udp, turn: recu.turn - avant.turn, pair: recu.pair - avant.pair };
}

test.describe.serial("WebRTC ne sort pas de la machine (D14-A)", () => {
  test.skip(!existsSync(BUILD), "dist/ absent : lancer `npm run build` d'abord");
  test.skip(!IP, "aucune adresse IPv4 hors bouclage : les serveurs de l'épreuve seraient injoignables");
  test.setTimeout(240000);

  test.beforeAll(async () => {
    udp = createSocket("udp4");
    udp.on("message", () => { recu.udp += 1; });
    await new Promise<void>((ok) => udp.bind(0, "0.0.0.0", ok));
    ports.udp = (udp.address() as AddressInfo).port;
    ports.turn = await serveurTcp("turn");
    ports.pair = await serveurTcp("pair");
    dossier = mkdtempSync(join(tmpdir(), "attic-webrtc-"));
    application = await electron.launch({
      args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`, `--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE ${IP}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    page = await application.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    for (const s of serveurs) s.close();
    udp?.close();
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  test("chaque contenu porte le frein, et la session ne contourne le mandataire que pour la liste des sorties", async () => {
    const etat = await application.evaluate(async ({ session, webContents }, ip) => ({
      politiques: webContents.getAllWebContents().map((w) => w.getWebRTCIPHandlingPolicy()),
      hf: await session.defaultSession.resolveProxy("https://huggingface.co/x"),
      sousDomaine: await session.defaultSession.resolveProxy("https://cas-bridge.xethub.hf.co/x"),
      tesseract: await session.defaultSession.resolveProxy("https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/x"),
      ollama: await session.defaultSession.resolveProxy("http://127.0.0.1:11434/api/tags"),
      ailleurs: await session.defaultSession.resolveProxy(`https://${ip}:3478/`),
    }), IP);
    expect(etat.politiques.length).toBeGreaterThan(0);
    expect(new Set(etat.politiques)).toEqual(new Set(["disable_non_proxied_udp"]));
    expect([etat.hf, etat.sousDomaine, etat.tesseract, etat.ollama]).toEqual(["DIRECT", "DIRECT", "DIRECT", "DIRECT"]);
    expect(etat.ailleurs).toBe("PROXY 127.0.0.1:9");
  });

  test("ni STUN, ni TURN par TCP, ni un pair distant ne sortent du document", async () => {
    expect(await compter(dansLeDocument)).toEqual({ udp: 0, turn: 0, pair: 0 });
  });

  test("ni du cadre d'un nœud installé, ni d'un cadre fils srcdoc qu'il crée", async () => {
    expect(await compter(() => dansLeCadre(false))).toEqual({ udp: 0, turn: 0, pair: 0 });
    expect(await compter(() => dansLeCadre(true))).toEqual({ udp: 0, turn: 0, pair: 0 });
  });

  test("témoin : sans le frein ni le mandataire, les mêmes essais atteignent mes serveurs", async () => {
    await application.evaluate(async ({ session, webContents }) => {
      for (const w of webContents.getAllWebContents()) w.setWebRTCIPHandlingPolicy("default");
      await session.defaultSession.setProxy({ mode: "direct" });
      await session.defaultSession.closeAllConnections();
    });
    const r = await compter(dansLeDocument);
    expect(r.udp, "l'instrument ne voit pas l'UDP").toBeGreaterThan(0);
    expect(r.turn, "l'instrument ne voit pas TURN par TCP").toBeGreaterThan(0);
  });
});
