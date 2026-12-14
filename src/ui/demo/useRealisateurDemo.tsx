// ui/demo/useRealisateurDemo.tsx — Filmer l'application pendant qu'elle construit puis joue un graphe.
//
// Le scénario (`scenario.ts`, pur et testé) dit quoi montrer ; ce module le JOUE dans la vraie
// interface et enregistre la vraie fenêtre. Rien n'est redessiné : le canevas, la palette,
// l'inspecteur et les nœuds filmés sont ceux de l'application, pilotés pas à pas. Un curseur
// dessiné et des légendes sont posés par-dessus, dans la fenêtre, pour être filmés avec elle.
//
// COMMENT LA CONSTRUCTION EST RENDUE. Tous les nœuds sont d'abord posés CACHÉS (`hidden` de React
// Flow), puis la caméra est cadrée sur le graphe entier : chaque nœud apparaît donc à sa place
// définitive, et la vue ne bouge pas pendant la construction. Les câbles apparaissent de même.
//
// LE GRAPHE EST RENDU TEL QU'IL ÉTAIT. Une copie des nœuds, des arêtes, de la vue et de la sélection
// est prise au départ et reposée à la fin, que le film aille au bout, soit interrompu (Échap) ou
// échoue. Seuls restent les résultats du run, comme après un « Lancer » ordinaire.
//
// PENDANT LE FILM, C'EST CETTE COPIE QU'ON ÉCRIT, ET LE FILM FINIT TOUJOURS (D33-B, décision de Fabien
// du 2026-12-13). Deux défauts, MESURÉS dans Electron :
// - le décor était pris pour le projet : la sauvegarde automatique, l'en-cours et la fermeture
//   écrivaient le graphe sans le nœud du film. La copie est mise de côté par `ui/graphe-mis-de-cote.ts`.
// - Échap pressé pendant l'attente de la première image laissait le film en cours pour toujours : la
//   fin attendait l'arrêt d'un enregistreur qui n'avait jamais démarré. Le graphe restait caché, le
//   nœud du film retiré, et la sauvegarde automatique l'écrivait ainsi. La fin n'attend désormais
//   l'enregistreur que s'il a démarré, et une erreur pendant la préparation referme la capture.

import { useCallback, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";

import { langueCourante, traduire } from "../../i18n";
import { scenarioDemo, type ActionDemo } from "./scenario";
import { effacerResultats, resultatDe } from "../resultats";
import { registreUI } from "../registre-actif";
import { useRacineDesUrls } from "../hooks/useUrlsMedias";
import { creerUrlMedia } from "../urls-medias";
import { mettreDeCote, reprendreLeGraphe } from "../graphe-mis-de-cote";
import { alerter } from "../boite-attic";

export const EVENEMENT_FILMER = "attic:filmer-demo";

interface Params {
  noeudsRef: MutableRefObject<any[]>;
  aretesRef: MutableRefObject<any[]>;
  setNodes: (f: (n: any[]) => any[]) => void;
  setEdges: (f: (e: any[]) => any[]) => void;
  rfInstanceRef: MutableRefObject<any>;
  setSel: (n: any) => void;
  lancerRef: MutableRefObject<any>;
  audioCtxRef: MutableRefObject<AudioContext | null>;
  resumeAudio: () => Promise<void>;
}

interface Curseur { x: number; y: number; ms: number; visible: boolean; appui: boolean }

function attendre(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((ok, echec) => {
    if (signal.aborted) return echec(new DOMException("Annulé", "AbortError"));
    const t = setTimeout(ok, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); echec(new DOMException("Annulé", "AbortError")); }, { once: true });
  });
}

// Deux images, ou 120 ms au plus : une fenêtre masquée par une autre ne peint plus, et une attente
// d'image sans borne y suspendait le film entier.
const image = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, 120);
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); ok(); }));
});

async function ouvrirCapture(): Promise<MediaStream> {
  const api = (window as any).api;
  if (api) {
    if (!api.captureMaFenetre) throw new Error(traduire("demoApp.redemarrer"));
    const id = await api.captureMaFenetre();
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: id, maxFrameRate: 30, maxWidth: 3840, maxHeight: 2160 } } as any,
    });
  }
  // Hors Electron : l'onglet courant, que le navigateur demande à l'utilisateur de partager.
  return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include" } as any);
}

/**
 * Attend la première image que la capture livre vraiment. Le temps zéro d'un enregistrement est
 * sa première image, et une capture peut mettre plusieurs secondes à en livrer une : sans cette
 * attente, le début du scénario se jouait avant que rien ne soit filmé — constaté, la construction
 * entière manquait au film. L'attente est BORNÉE : une fenêtre que rien ne repeint (masquée par une
 * autre) ne livre aucune image, et le film restait suspendu, le graphe caché — constaté.
 */
async function premiereImage(flux: MediaStream, signal: AbortSignal, limiteMs = 3000): Promise<number> {
  // UN ÉCHAP DÉJÀ PRESSÉ ARRÊTE ICI : un signal levé ne prévient plus ceux qui l'écoutent ensuite, et
  // l'enregistreur démarrait alors pour un film de 400 ms.
  if (signal.aborted) throw new DOMException("Annulé", "AbortError");
  const t0 = performance.now();
  const v = document.createElement("video");
  v.muted = true;
  v.srcObject = flux;
  await v.play().catch(() => {});
  await new Promise<void>((ok, echec) => {
    const abandon = () => echec(new DOMException("Annulé", "AbortError"));
    signal.addEventListener("abort", abandon, { once: true });
    setTimeout(ok, limiteMs);
    const rvfc = (v as any).requestVideoFrameCallback?.bind(v);
    if (rvfc) rvfc(() => ok());
    else v.addEventListener("playing", () => ok(), { once: true });
  });
  v.pause();
  v.srcObject = null;
  return performance.now() - t0;
}

/** MediaRecorder n'écrit ni la durée ni l'index d'un WebM : on le recopie, sans réencoder, pour qu'il se parcoure. */
async function reindexer(brut: Blob): Promise<Blob> {
  try {
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(brut), formats: mb.ALL_FORMATS });
    const cible = new mb.BufferTarget();
    const output = new mb.Output({ format: new mb.WebMOutputFormat(), target: cible });
    const conversion = await mb.Conversion.init({ input, output });
    await conversion.execute();
    return cible.buffer ? new Blob([cible.buffer], { type: "video/webm" }) : brut;
  } catch (e) {
    console.warn("[attic] Démonstration : réindexation impossible, vidéo brute conservée.", e);
    return brut;
  }
}

/**
 * La prise de son et l'enregistreur du film, faits sur la capture ouverte. Ce qui échoue ici laissait
 * le film en cours pour toujours, et la capture ouverte (lu, D33-B) : le silence déjà lancé est
 * arrêté, et l'appelant referme la capture.
 */
async function preparerPrise(flux: MediaStream, resumeAudio: () => Promise<void>, ctxRef: MutableRefObject<AudioContext | null>) {
  let silence: ConstantSourceNode | null = null;
  try {
    await resumeAudio();
    const ctx = ctxRef.current!;
    const sortieSon = ctx.createMediaStreamDestination();
    // UN SILENCE CONTINU SUR LA PISTE SON. Tant qu'aucun son n'y passe, la destination ne livre
    // rien, et l'enregistreur de Chromium retient la vidéo en attendant l'audio — en jetant les
    // images les plus anciennes. Constaté : tout ce qui précédait le premier résultat entendu, soit
    // la construction entière, manquait au film.
    silence = ctx.createConstantSource();
    silence.offset.value = 0;
    silence.connect(sortieSon);
    silence.start();
    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "video/webm";
    const enregistreur = new MediaRecorder(new MediaStream([...flux.getVideoTracks(), ...sortieSon.stream.getAudioTracks()]), { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    return { ctx, sortieSon, silence, enregistreur };
  } catch (e) {
    if (silence) { try { silence.stop(); } catch { /* déjà arrêté */ } silence.disconnect(); }
    throw e;
  }
}

export function useRealisateurDemo(params: Params): { calque: ReactNode; enCours: boolean } {
  // Les parametres changent a chaque rendu ; le film en cours lit toujours les derniers.
  const pRef = useRef(params);
  pRef.current = params;
  const [enCours, setEnCours] = useState(false);
  const [legende, setLegende] = useState("");
  const [titre, setTitre] = useState("");
  const [curseur, setCurseur] = useState<Curseur>({ x: 0, y: 0, ms: 0, visible: false, appui: false });
  const curseurRef = useRef(curseur);
  curseurRef.current = curseur;
  const abandonRef = useRef<AbortController | null>(null);
  // LE GRAPHE MIS DE CÔTÉ PENDANT LE FILM TIENT SES URL DE MÉDIAS : il revient à la fin, lecteurs
  // compris, même si une scène a retiré un nœud entre-temps. Voir `ui/urls-medias.ts`.
  const copieEnCoursRef = useRef<unknown>(null);
  useRacineDesUrls("démonstration", () => copieEnCoursRef.current);

  const filmer = useCallback(async (demoId: string) => {
    const p = pRef.current;
    if (abandonRef.current) return;
    const rf = p.rfInstanceRef.current;
    const demo = p.noeudsRef.current.find((n) => n.id === demoId);
    if (!rf || !demo) return;
    const parametres = (demo.data?.parametres ?? {}) as Record<string, unknown>;
    const dureeParNoeud = typeof parametres["Durée par nœud"] === "number" ? (parametres["Durée par nœud"] as number) : 6;
    const titreDemo = typeof parametres["Titre"] === "string" ? (parametres["Titre"] as string) : "";

    const copieNoeuds = p.noeudsRef.current;
    copieEnCoursRef.current = copieNoeuds;
    const copieAretes = p.aretesRef.current;
    const copieVue = rf.getViewport();
    // Ce qu'on écrit pendant le film : le graphe tel qu'il était, et non le décor (D33-B). MIS DE CÔTÉ
    // DÈS SA COPIE, avant d'ouvrir la capture : un projet ouvert dans l'intervalle serait remplacé par
    // cette copie au départ du tournage, puis à sa fin. Tant qu'il y est, aucun projet ne s'ouvre
    // (D37-A) : voir `ui/graphe-mis-de-cote.ts`.
    mettreDeCote({ nodes: copieNoeuds, edges: copieAretes, vue: copieVue });
    const autres = copieNoeuds.filter((n) => n.id !== demoId);
    // Les nœuds qui fabriquent une vidéo du graphe ne sont pas ce que la vidéo montre.
    const FICHES_VIDEO = new Set(["demonstration", "film-application"]);
    const actions = scenarioDemo(
      autres.filter((n) => !FICHES_VIDEO.has(String(n.data?.ficheId))).map((n) => ({ id: n.id, ficheId: String(n.data?.ficheId ?? ""), label: n.data?.label })),
      copieAretes.map((a) => ({ id: a.id, source: a.source, target: a.target })),
      (ficheId) => {
        const def = registreUI().trouverDef(ficheId);
        if (!def) return null;
        const en = langueCourante() === "en";
        return {
          nom: (en && def.nomEn) || def.nom,
          chemin: `${traduire(`univers.${def.univers}`)} › ${traduire(`famille.${def.famille}`)}`,
          reglable: def.parametres.some((q: any) => !q.modulationDe),
        };
      },
      {
        ajouter: traduire("demoApp.ajouter"), relier: traduire("demoApp.relier"), regler: traduire("demoApp.regler"),
        lancer: traduire("demoApp.lancer"), ecouter: traduire("demoApp.ecouter"), fin: traduire("demoApp.fin"),
      },
      { titre: titreDemo, dureeParNoeud },
    );

    let flux: MediaStream;
    try {
      flux = await ouvrirCapture();
    } catch (e: any) {
      reprendreLeGraphe();
      void alerter(`${traduire("demoApp.captureRefusee")}${e?.message ? ` (${e.message})` : ""}`);
      return;
    }
    const abandon = new AbortController();
    abandonRef.current = abandon;
    const signal = abandon.signal;
    setEnCours(true);

    let prise: Awaited<ReturnType<typeof preparerPrise>>;
    try {
      prise = await preparerPrise(flux, p.resumeAudio, p.audioCtxRef);
    } catch (e: any) {
      // Le film n'a pas commencé : la capture se referme, et un autre film peut partir.
      flux.getTracks().forEach((t) => t.stop());
      reprendreLeGraphe();
      abandonRef.current = null;
      setEnCours(false);
      console.error("[attic] Démonstration filmée :", e);
      void alerter(`${traduire("demoApp.captureRefusee")}${e?.message ? ` (${e.message})` : ""}`);
      return;
    }
    const { ctx, sortieSon, silence, enregistreur } = prise;
    const morceaux: Blob[] = [];
    enregistreur.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
    const fini = new Promise<void>((ok) => { enregistreur.onstop = () => ok(); });
    let demarre = false;
    // Une interruption par l'utilisateur, ou la fin du partage d'écran, arrête le film.
    flux.getVideoTracks()[0]?.addEventListener("ended", () => abandon.abort());

    const deplacer = async (x: number, y: number, ms: number) => {
      setCurseur({ x, y, ms, visible: true, appui: false });
      await attendre(ms, signal);
    };
    const appuyer = async () => {
      setCurseur({ ...curseurRef.current, ms: 0, appui: true });
      await attendre(160, signal);
      setCurseur({ ...curseurRef.current, ms: 0, appui: false });
    };
    const centreDe = (el: Element | null | undefined) => {
      const r = el?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    };
    const elementNoeud = (id: string) => document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
    const montrerNoeud = (id: string) => p.setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, hidden: false } : n)));
    const montrerArete = (id: string) => p.setEdges((eds) => eds.map((e) => (e.id === id ? { ...e, hidden: false } : e)));

    const jouerAction = async (a: ActionDemo) => {
      const t0 = performance.now();
      const reste = async () => { const ms = a.duree * 1000 - (performance.now() - t0); if (ms > 0) await attendre(ms, signal); };
      if (a.genre === "titre") {
        setLegende(""); setTitre(a.legende);
        await reste();
        setTitre("");
        return;
      }
      setLegende(a.legende);
      if (a.genre === "ajouter") {
        const n = p.noeudsRef.current.find((x) => x.id === a.id);
        const depart = centreDe(document.querySelector(".palette-recherche"));
        if (depart && !curseurRef.current.visible) await deplacer(depart.x, depart.y, 0);
        else if (depart) await deplacer(depart.x, depart.y, 350);
        const pos = rf.flowToScreenPosition({ x: n.position.x + ((n.width ?? 220) / 2), y: n.position.y + 24 });
        await deplacer(pos.x, pos.y, 650);
        montrerNoeud(a.id);
        await appuyer();
      } else if (a.genre === "relier") {
        const arete = p.aretesRef.current.find((e) => e.id === a.arete);
        const poignee = (id: string, handle: string | undefined, sens: "source" | "target") =>
          (handle ? document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] .react-flow__handle[data-handleid="${CSS.escape(handle)}"]`) : null)
          ?? document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] .react-flow__handle.${sens}`);
        const de = centreDe(poignee(a.source, arete?.sourceHandle, "source"));
        const vers = centreDe(poignee(a.target, arete?.targetHandle, "target"));
        if (de && vers) {
          await deplacer(de.x, de.y, 400);
          setCurseur({ ...curseurRef.current, appui: true });
          await deplacer(vers.x, vers.y, 600);
          setCurseur({ ...curseurRef.current, appui: false });
        }
        montrerArete(a.arete);
      } else if (a.genre === "regler") {
        const c = centreDe(elementNoeud(a.id)?.querySelector(".attic-node-titre, .attic-node-entete") ?? elementNoeud(a.id));
        if (c) await deplacer(c.x, c.y, 450);
        await appuyer();
        const n = p.noeudsRef.current.find((x) => x.id === a.id);
        if (n) p.setSel(n);
      } else if (a.genre === "lancer") {
        p.setSel(null);
        const c = centreDe(document.querySelector(".attic-btn-lancer"));
        if (c) await deplacer(c.x, c.y, 600);
        await appuyer();
        p.setNodes((nds) => nds.map((n) => (n.hidden ? { ...n, hidden: false } : n)));
        p.setEdges((eds) => eds.map((e) => (e.hidden ? { ...e, hidden: false } : e)));
        await image();
        await p.lancerRef.current?.();
        setCurseur({ ...curseurRef.current, visible: false });
      } else if (a.genre === "ecouter") {
        const n = p.noeudsRef.current.find((x) => x.id === a.id);
        // CE QU'UN RUN A PRODUIT SE LIT DANS SON MAGASIN, et non dans les données du nœud : un
        // résultat n'y vit plus. Voir `ui/resultats.ts`.
        const d = resultatDe(a.id) as Record<string, unknown>;
        const son = d.audioResultatBuffer instanceof AudioBuffer ? (d.audioResultatBuffer as AudioBuffer) : null;
        const visible = !!(son || d.imageResultatUrl || d.apercuCourbe || d.scriptGenere);
        if (!n || !visible) return; // rien à écouter ni à voir : on passe
        const el = elementNoeud(a.id);
        const r = el?.getBoundingClientRect();
        const zoom = rf.getViewport().zoom;
        const w = r ? r.width / zoom : (n.width ?? 220), h = r ? r.height / zoom : (n.height ?? 160);
        rf.setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom: Math.max(0.6, Math.min(1.2, zoom * 1.5)), duration: 700 });
        await attendre(750, signal);
        p.setSel(n);
        if (son) {
          const src = ctx.createBufferSource();
          src.buffer = son;
          src.connect(ctx.destination);
          src.connect(sortieSon);
          src.start();
          try {
            await attendre(Math.min(a.duree, son.duration + 0.6) * 1000, signal);
          } finally {
            try { src.stop(); } catch { /* déjà fini */ }
            src.disconnect();
          }
        } else {
          await attendre(Math.min(a.duree, 3) * 1000, signal);
        }
        return;
      } else if (a.genre === "fin") {
        p.setSel(null);
        rf.fitView({ duration: 800, padding: 0.2 });
      }
      await reste();
    };

    let video: Blob | null = null;
    try {
      // Le graphe, vierge et caché, cadré en entier : chaque nœud apparaîtra à sa place.
      p.setSel(null);
      // LE GRAPHE REPART VIERGE, ET UN RÉSULTAT S'EFFACE DANS SON MAGASIN. Il était retiré de
      // `data` champ par champ ; il n'y est plus. Voir `ui/resultats.ts`.
      effacerResultats(autres.map((n) => n.id));
      p.setNodes(() => autres.map((n) => ({
        ...n,
        hidden: !["comment", "frame"].includes(String(n.data?.ficheId)), selected: false,
      })));
      // L'état de React arrive quelques images plus tard, et un rendu intermédiaire peut reposer
      // l'ancien : on attend que les nœuds soient VRAIMENT cachés avant de cadrer, en insistant.
      const decoratif = (n: any) => ["comment", "frame"].includes(String(n.data?.ficheId));
      for (let essai = 0; essai < 30; essai++) {
        await image();
        const courants = p.noeudsRef.current;
        if (!courants.some((n) => n.id === demoId) && courants.every((n) => n.hidden || decoratif(n))) break;
        p.setNodes((nds) => nds.filter((n) => n.id !== demoId).map((n) => (decoratif(n) ? n : { ...n, hidden: true })));
      }
      p.setEdges(() => copieAretes.map((e) => ({ ...e, hidden: true, selected: false })));
      await image();
      rf.fitView({ includeHiddenNodes: true, padding: 0.2, duration: 0 });
      await image();
      await premiereImage(flux, signal);
      enregistreur.start();
      demarre = true;
      await attendre(400, signal);
      for (const a of actions) await jouerAction(a);
      await attendre(300, signal);
    } catch (e: any) {
      if (e?.name !== "AbortError") console.error("[attic] Démonstration filmée :", e);
    } finally {
      // UN ENREGISTREUR QUI N'A PAS DÉMARRÉ NE S'ARRÊTERA JAMAIS : la fin ne l'attend que s'il a démarré.
      if (demarre) {
        if (enregistreur.state !== "inactive") enregistreur.stop();
        await fini;
      }
      flux.getTracks().forEach((t) => t.stop());
      try { silence.stop(); } catch { /* déjà arrêté */ }
      silence.disconnect();
      setLegende(""); setTitre(""); setCurseur((c) => ({ ...c, visible: false }));
      if (morceaux.length) video = await reindexer(new Blob(morceaux, { type: "video/webm" }));
      // Le graphe tel qu'il était, avec les résultats du run ; la démonstration porte son film.
      // LE FILM NAÎT PAR LE REGISTRE, point A6 de la revue du 2026-10-31. Celui qu'il remplace était
      // révoqué ici, alors qu'une entrée d'annulation pouvait le tenir encore : un Ctrl+Z rendait la
      // démonstration sur un film mort. Le registre le révoque quand plus rien ne le tient. Voir
      // `ui/urls-medias.ts`.
      const url = video ? creerUrlMedia(video) : null;
      const apres = new Map(p.noeudsRef.current.map((n) => [n.id, n]));
      p.setNodes(() => copieNoeuds.map((n) => {
        const courant = apres.get(n.id);
        const base = courant ? { ...courant, hidden: false } : n;
        if (n.id !== demoId || !url) return base;
        return { ...n, data: { ...n.data, _demoAppVideoUrl: url, _demoAppVideoTaille: video!.size } };
      }));
      p.setEdges(() => copieAretes);
      copieEnCoursRef.current = null;
      rf.setViewport(copieVue);
      // LE GRAPHE MIS DE CÔTÉ RESTE CE QU'ON ÉCRIT jusqu'à ce que le canevas l'ait repris : l'état de
      // React arrive quelques images plus tard, et une écriture entre-temps lirait encore le décor.
      for (let essai = 0; essai < 30 && !p.noeudsRef.current.some((n) => n.id === demoId); essai++) await image();
      reprendreLeGraphe();
      abandonRef.current = null;
      setEnCours(false);
    }
  }, []);

  useEffect(() => {
    const surDemande = (e: Event) => { void filmer(String((e as CustomEvent).detail?.id ?? "")); };
    const surTouche = (e: KeyboardEvent) => { if (e.key === "Escape") abandonRef.current?.abort(); };
    window.addEventListener(EVENEMENT_FILMER, surDemande);
    window.addEventListener("keydown", surTouche);
    return () => { window.removeEventListener(EVENEMENT_FILMER, surDemande); window.removeEventListener("keydown", surTouche); };
  }, [filmer]);

  const calque = enCours ? (
    <div className="demo-calque" aria-hidden="true">
      {titre && <div className="demo-titre"><span>{titre}</span></div>}
      {legende && <div className="demo-legende">{legende}</div>}
      {curseur.visible && (
        <div className={`demo-curseur${curseur.appui ? " demo-curseur-appui" : ""}`}
          style={{ transform: `translate(${curseur.x}px, ${curseur.y}px)`, transitionDuration: `${curseur.ms}ms` }}>
          <svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2 L4 19 L8.5 14.8 L11.6 21.5 L14.4 20.3 L11.3 13.7 L17.5 13.4 Z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" /></svg>
        </div>
      )}
    </div>
  ) : null;

  return { calque, enCours };
}
