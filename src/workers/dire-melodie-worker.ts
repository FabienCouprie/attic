// src/workers/dire-melodie-worker.ts — La voix de « Dire une mélodie », hors du fil de l'interface.
//
// LE CALCUL EST DANS `audio/parole-melodie/`. Ce fichier va chercher les trois fichiers du paquet
// Kokoro, phonémise le texte, et tient le dialogue des autres voix : une demande, des avancements, puis
// `done` ou `error`. Il vit entre deux demandes et garde le modèle prêt ; la page le termine à l'arrêt.
//
// LE MODÈLE VIENT PAR LE MÊME RELAIS QUE LES DEUX AUTRES VOIX KOKORO (`kokoro-local.js`) : le disque
// d'abord, Hugging Face à défaut. Il ne passe pas par `kokoro-js`, qui ouvre le modèle entier sans
// laisser donner ni durée ni hauteur ; seul son cache est partagé, pour qu'un modèle pris au réseau
// par « TTS Français » ne se télécharge pas une seconde fois.
import createEphone, { roa, type ephoneModule } from "ephone";
import { AMONT, installerMiroirKokoro } from "./kokoro-local.js";
import { direSurMelodie, FREQUENCE, preparerParleur, type DemandeDire, type Parleur } from "../audio/parole-melodie/moteur";

const VOIX = "ff_siwis";
/** Le cache où Transformers.js range ce qu'il prend chez Hugging Face, chaque fichier sous son adresse. */
const CACHE = "transformers-cache";

let parleur: Parleur | null = null;
let ephone: ephoneModule | null = null;

/** Un fichier du paquet. Rangé dans le cache commun quand il est venu du réseau, et de là seulement. */
async function fichier(chemin: string, avancement: (pct: number) => void = () => {}): Promise<ArrayBuffer> {
  const adresse = `${AMONT}${chemin}`;
  const cache = typeof caches === "undefined" ? null : await caches.open(CACHE).catch(() => null);
  const reponse = (await cache?.match(adresse)) ?? await fetch(adresse);
  if (!reponse.ok || !reponse.body) throw new Error(`${chemin} : ${reponse.status}`);
  const distant = reponse.url.startsWith("https:");
  const total = Number(reponse.headers.get("content-length") ?? 0);
  const morceaux: Uint8Array<ArrayBuffer>[] = [];
  let recu = 0;
  for (const lecteur = reponse.body.getReader(); ;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value as Uint8Array<ArrayBuffer>);
    recu += value.length;
    if (total > 0) avancement(Math.min(100, Math.round((100 * recu) / total)));
  }
  const octets = await new Blob(morceaux).arrayBuffer();
  // Un cache plein ne doit pas coûter la voix : le fichier est là, il servira cette fois.
  if (distant && cache) await cache.put(adresse, new Response(octets.slice(0))).catch(() => {});
  return octets;
}

async function chargerParleur(avancement: (pct: number) => void): Promise<Parleur> {
  const [tokeniseur, voix, modele] = await Promise.all([
    fichier("tokenizer.json"), fichier(`voices/${VOIX}.bin`), fichier("onnx/model_quantized.onnx", avancement),
  ]);
  const signes = (JSON.parse(new TextDecoder().decode(tokeniseur)) as { model: { vocab: Record<string, number> } }).model.vocab;
  return preparerParleur(modele, signes, new Float32Array(voix));
}

/** Le texte en phonèmes, ligne par ligne. Le phonémiseur ajoute un point à une ligne qui n'en a pas. */
async function phonemiser(texte: string): Promise<string[]> {
  if (!ephone) {
    ephone = await createEphone(roa);
    ephone.setVoice("fr");
  }
  const e = ephone;
  return texte.split(/\r?\n/u).map((l) => l.trim()).filter(Boolean).map((ligne) => {
    const ipa = e.textToIpa(ligne).trim().replace(/ʲ/gu, "j");
    return /[.!?…,;:][\s»")\]]*$/u.test(ligne) ? ipa : ipa.replace(/\.$/u, "");
  });
}

async function servir(d: DemandeDire): Promise<void> {
  const { requestId } = d;
  const dire = (msg: string) => self.postMessage({ type: "progress", requestId, msg });
  try {
    if (!parleur) {
      const charger = (pct: number) => dire(d.libelles.charger.replace("{__VAR_0__}", String(pct)));
      charger(0);
      await installerMiroirKokoro(d.baseMiroir);
      parleur = await chargerParleur(charger);
    }
    const resultat = await direSurMelodie(
      parleur, { notes: d.notes, duree: d.duree, lignes: await phonemiser(d.texte), rythme: d.rythme },
      (faites, total) => {
        if (faites < total) dire(d.libelles.dire.replace("{__VAR_0__}", String(faites + 1)).replace("{__VAR_1__}", String(total)));
      },
    );
    self.postMessage({ type: "done", requestId, frequence: FREQUENCE, resultat },
      { transfer: resultat.ok ? [resultat.son.buffer as ArrayBuffer] : [] });
  } catch (err) {
    self.postMessage({ type: "error", requestId, msg: String((err as Error)?.message ?? err) });
  }
}

let file: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent<DemandeDire>) => { file = file.then(() => servir(e.data)); };
