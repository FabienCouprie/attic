// ui/InspecteurCaptures.tsx — Les trois captures de l'inspecteur : le micro, le son du système, le MIDI.
//
// Sorties d'`Inspector.tsx` le 2026-12-13 avec la décision D21-C de Fabien : LA PRISE NE VIT PLUS DANS
// LE PANNEAU. Elle vivait dans son état et ses refs, et le panneau démonté la laissait tourner sans
// bouton pour l'arrêter, ou la prêtait à un autre enregistreur (mesuré, voir
// `ui/captures-en-cours.ts`). Le panneau montre désormais la prise de SON nœud, tenue par
// `captures-en-cours.ts`, et la commence ou l'arrête ; elle s'écrit au fil (`ui/prise-au-fil.ts`).
// L'acquisition du flux et l'affichage sont ceux d'avant, à l'identique.
import { useEffect, useState, useSyncExternalStore } from "react";

import { useI18n } from "../i18n";
import { LecteurAudio } from "./lecteur-audio";
import { messageDuRejet } from "./rejets-non-tenus";
import {
  abonnerAuxCaptures, captureDuNoeud, commencerCaptureMidi, commencerCaptureSon, versionDesCaptures,
  type CaptureEnCours, type EntreeMidi, type NoteCapturee, type SorteDeCapture,
} from "./captures-en-cours";
import type { EcrivainDePrise } from "./prise-au-fil";
import { alerter } from "./boite-attic";
import { AnimationEnregistreur } from "./AnimationEnregistreur";

type Noeud = { id: string; data: Record<string, unknown> };

/** Ouvre l'écriture au fil d'une prise du nœud ; `avant` est le chemin qu'il garde (`useChargementMedias`). */
export type OuvrirPrise = (id: string, sorte: SorteDeCapture, avant: string | null) => EcrivainDePrise;

/** Sans pont pour l'écriture au fil : la prise s'écrira à l'arrêt, comme avant. */
const SANS_ECRITURE: EcrivainDePrise = { ajouter() {}, remplacer() {}, terminer: async () => null, abandonner: async () => {} };

const cheminDAvant = (noeud: Noeud, champ: string) => (noeud.data[champ] as string | undefined) ?? null;

/** La prise en cours de ce nœud, redessinée à chaque changement du registre. */
function useCapture(id: string): CaptureEnCours | undefined {
  useSyncExternalStore(abonnerAuxCaptures, versionDesCaptures);
  return captureDuNoeud(id);
}

/** Les secondes écoulées depuis le départ, recomptées chaque seconde tant que le panneau est là. */
function useDuree(capture: CaptureEnCours | undefined): number {
  const [, battre] = useState(0);
  useEffect(() => {
    if (!capture) return;
    const t = setInterval(() => battre((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [capture]);
  return capture ? Math.floor((Date.now() - capture.debut) / 1000) : 0;
}

interface PropsSon {
  noeud: Noeud;
  onEnregistrer?: (id: string, blob: Blob, ecrite?: string | null) => void;
  onOuvrirPrise?: OuvrirPrise;
}

function commencerSon({ noeud, onOuvrirPrise, onEnregistrer }: PropsSon, sorte: "micro" | "systeme", flux: MediaStream) {
  const { id } = noeud;
  commencerCaptureSon({
    id, sorte, flux,
    ecrivain: onOuvrirPrise?.(id, sorte, cheminDAvant(noeud, "enregistrementChemin")) ?? SANS_ECRITURE,
    livrer: (blob, ecrite) => onEnregistrer?.(id, blob, ecrite),
  });
}

/**
 * UNE PRISE QUE LE DISQUE REFUSE LE DIT AUSSITÔT (D47-A, décidée par Fabien le 2026-12-13). MESURÉ
 * ce jour-là, la clé du dossier de travail retirée pendant la prise : le compteur et « Arrêter »
 * continuaient comme si de rien n'était, et rien ne disait que plus un octet ne s'écrivait. La ligne
 * part d'elle-même quand l'écriture reprend (D48-A, `ui/prise-au-fil.ts`).
 */
function EcritureInterrompue({ capture }: { capture: CaptureEnCours }) {
  const { t } = useI18n();
  return capture.ecritureInterrompue
    ? <p className="inspecteur-param-doc" role="status">{t("prise.ecritureInterrompue")}</p>
    : null;
}

/** « Enregistrer », la prise en cours et « Arrêter », puis la prise rendue et « Réenregistrer ». */
function BlocDePrise({ noeud, demarrer }: { noeud: Noeud; demarrer: () => void }) {
  const { t } = useI18n();
  const capture = useCapture(noeud.id);
  const duree = useDuree(capture);
  const enregistrementUrl = noeud.data.enregistrementUrl as string | undefined;
  return (
    <>
      <div className="inspecteur-param-ligne"><label>{t("btn.record")}</label></div>
      {!capture && <button className="attic-node-btn-record" onClick={demarrer}>● {t("btn.record")}</button>}
      {capture && (
        <>
          <div className="attic-node-rec-indicator"><span className="attic-node-rec-pulse" /> {duree}s</div>
          <EcritureInterrompue capture={capture} />
          <button className="attic-node-btn-stop" onClick={() => void capture.arreter()}>■ {t("btn.stop")}</button>
        </>
      )}
      {enregistrementUrl && !capture && (
        <>
          <LecteurAudio src={enregistrementUrl} className="attic-node-audio" style={{ marginTop: 8 }} />
          <button className="attic-node-btn-record" onClick={demarrer} style={{ marginTop: 4 }}>● {t("btn.rerecord")}</button>
        </>
      )}
    </>
  );
}

export function EnregistreurInspecteur(props: PropsSon & { onChangerParametre?: (nom: string, val: number | string) => void }) {
  const { onChangerParametre, ...p } = props;
  const { t } = useI18n();
  const [peripheriques, setPeripheriques] = useState<MediaDeviceInfo[]>([]);
  const params = p.noeud.data.parametres as Record<string, string | number> | undefined;
  const capture = useCapture(p.noeud.id);

  useEffect(() => {
    // Demander la permission d'abord, puis lister les périphériques
    // (les labels ne sont disponibles qu'après autorisation)
    navigator.mediaDevices?.getUserMedia({ audio: true }).then((stream) => {
      stream.getTracks().forEach((t) => t.stop());
      return navigator.mediaDevices?.enumerateDevices();
    }).then((d) => {
      if (d) setPeripheriques(d.filter((x) => x.kind === "audioinput"));
    }).catch(() => {
      // Permission refusée : lister quand même (labels vides)
      navigator.mediaDevices?.enumerateDevices().then((d) => {
        if (d) setPeripheriques(d.filter((x) => x.kind === "audioinput"));
      });
    });
  }, []);

  // UN MICRO QUI NE S'OUVRE PAS LE DIT (D29-C, 2026-12-13). Le refus de l'accès, un micro tenu par
  // un autre programme, le « Périphérique » d'un projet ouvert sur une autre machine : le rejet
  // n'était attendu par personne, et le bouton semblait mort. La capture du système, à côté, le
  // disait déjà. Un flux ouvert dont la capture ne démarre pas est refermé : le micro ne reste pas
  // allumé pour rien.
  const demarrer = async () => {
    const deviceId = params?.["Périphérique"] as string | undefined;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
      commencerSon(p, "micro", stream);
    } catch (e) {
      stream?.getTracks().forEach((piste) => piste.stop());
      console.error("[attic] micro non ouvert", e);
      void alerter((e as { name?: unknown })?.name === "OverconstrainedError" && deviceId
        ? t("msg.microAbsent") : t("msg.microIndisponible").replace("{message}", messageDuRejet(e)));
    }
  };

  return (
    <div className="inspecteur-param">
      <BlocDePrise noeud={p.noeud} demarrer={() => void demarrer()} />
      {peripheriques.length > 0 && !capture && (
        <div style={{ marginTop: 8 }}>
          <div className="inspecteur-param-ligne"><label>{t("btn.device")}</label></div>
          <select className="attic-node-select" value={String(params?.["Périphérique"] ?? "")}
            onChange={(e) => onChangerParametre?.("Périphérique", e.target.value)}>
            {peripheriques.map((x) => <option key={x.deviceId} value={x.deviceId}>{x.label || x.deviceId.slice(0, 8)}</option>)}
          </select>
        </div>
      )}
      <AnimationEnregistreur actif={!!capture} />
    </div>
  );
}

export function CaptureSystemeInspecteur(p: PropsSon) {
  const { t } = useI18n();
  const capture = useCapture(p.noeud.id);

  const demarrer = async () => {
    try {
      const api = (window as any).api;
      // En Electron : utiliser desktopCapturer via IPC
      if (api?.captureSources) {
        const sources = await api.captureSources();
        if (!sources || sources.length === 0) {
          void alerter(t("msg.captureAucuneSource"));
          return;
        }
        // Utiliser getDisplayMedia avec l'ID de la première source (écran)
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { mandatory: { chromeMediaSource: "desktop" } } as any,
          video: {
            mandatory: {
              chromeMediaSource: "desktop",
              chromeMediaSourceId: sources[0].id,
              minWidth: 1, maxWidth: 1, minHeight: 1, maxHeight: 1,
            },
          } as any,
        });
        stream.getVideoTracks().forEach((t) => t.stop());
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length === 0) {
          void alerter(t("msg.captureAucunFlux"));
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        commencerSon(p, "systeme", new MediaStream(audioTracks));
        return;
      }
      // Mode navigateur : getDisplayMedia standard
      const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
      stream.getVideoTracks().forEach((t) => t.stop());
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        void alerter(t("msg.captureSelectionnerAudio"));
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      commencerSon(p, "systeme", new MediaStream(audioTracks));
    } catch {
      void alerter(t("msg.captureAnnulee"));
    }
  };

  return (
    <div className="inspecteur-param">
      <BlocDePrise noeud={p.noeud} demarrer={() => void demarrer()} />
      <AnimationEnregistreur actif={!!capture} />
    </div>
  );
}

/** Les notes en fichier .mid. LA PRISE COMMENCE À LA PREMIÈRE TOUCHE, et non à la pression du
 *  bouton : l'attente entre les deux n'est pas de la musique (2026-11-21). */
async function notesEnFichier(notes: NoteCapturee[]): Promise<File> {
  const { notesVersFichierMidi, recalerSurPremiereNote } = await import("../audio");
  return notesVersFichierMidi(recalerSurPremiereNote(notes), 120, 0);
}

// Capture d'une performance MIDI matérielle (Web MIDI API). Même patron que
// EnregistreurInspecteur (bouton Enregistrer/Arrêter + sélecteur de
// périphérique) mais aucun flux audio ici : les notes jouées deviennent un .mid,
// réécrit au fil et rendu à l'arrêt (`commencerCaptureMidi`).
export function CaptureMidiInspecteur({ noeud, onEnregistrerMidi, onOuvrirPrise, onChangerParametre }: {
  noeud: Noeud;
  onEnregistrerMidi?: (id: string, fichier: File, ecrite?: string | null) => void;
  onOuvrirPrise?: OuvrirPrise;
  onChangerParametre?: (nom: string, val: number | string) => void;
}) {
  const { t } = useI18n();
  const capture = useCapture(noeud.id);
  const duree = useDuree(capture);
  const [peripheriques, setPeripheriques] = useState<{ id: string; nom: string }[]>([]);
  const [erreurAcces, setErreurAcces] = useState(false);
  const [acces, setAcces] = useState<any>(null);
  const params = noeud.data.parametres as Record<string, string | number> | undefined;

  useEffect(() => {
    const nav = navigator as any;
    if (!nav.requestMIDIAccess) { setErreurAcces(true); return; }
    let a: any = null;
    nav.requestMIDIAccess().then((recu: any) => {
      a = recu;
      setAcces(recu);
      const lister = () => {
        const liste: { id: string; nom: string }[] = [];
        recu.inputs.forEach((entree: any) => liste.push({ id: entree.id, nom: entree.name || entree.id }));
        setPeripheriques(liste);
      };
      lister();
      // La liste des périphériques peut changer après montage (branchement à chaud).
      recu.onstatechange = lister;
    }).catch(() => setErreurAcces(true));
    return () => { if (a) a.onstatechange = null; };
  }, []);

  const demarrer = () => {
    if (!acces) return;
    const idChoisi = params?.["Périphérique"] as string | undefined;
    let entree: EntreeMidi | undefined = idChoisi ? acces.inputs.get(idChoisi) : undefined;
    if (!entree) entree = acces.inputs.values().next().value; // repli : le premier périphérique
    if (!entree) { void alerter(t("msg.aucunPeripheriqueMidi")); return; }
    commencerCaptureMidi({
      id: noeud.id, entree, versFichier: notesEnFichier,
      ecrivain: onOuvrirPrise?.(noeud.id, "midi", cheminDAvant(noeud, "midiChemin")) ?? SANS_ECRITURE,
      livrer: (fichier, ecrite) => onEnregistrerMidi?.(noeud.id, fichier, ecrite),
    });
  };

  const midiNom = noeud.data.midiNom as string | undefined;

  return (
    <div className="inspecteur-param">
      <div className="inspecteur-param-ligne"><label>{t("btn.record")}</label></div>
      {erreurAcces && <p className="inspecteur-param-doc">{t("msg.midiIndisponible")}</p>}
      {!erreurAcces && !capture && (
        <button className="attic-node-btn-record" onClick={demarrer} disabled={peripheriques.length === 0}>● {t("btn.record")}</button>
      )}
      {capture && (
        <>
          <div className="attic-node-rec-indicator"><span className="attic-node-rec-pulse" /> {duree}s · {capture.notes} {t("btn.notes")}</div>
          <EcritureInterrompue capture={capture} />
          <button className="attic-node-btn-stop" onClick={() => void capture.arreter()}>■ {t("btn.stop")}</button>
        </>
      )}
      {midiNom && !capture && (
        <>
          <div className="attic-node-fichier-nom" style={{ marginTop: 8 }}>🎹 {midiNom}</div>
          <button className="attic-node-btn-record" onClick={demarrer} style={{ marginTop: 4 }} disabled={peripheriques.length === 0}>● {t("btn.rerecord")}</button>
        </>
      )}
      {peripheriques.length > 0 && !capture && (
        <div style={{ marginTop: 8 }}>
          <div className="inspecteur-param-ligne"><label>{t("btn.device")}</label></div>
          <select className="attic-node-select" value={String(params?.["Périphérique"] ?? "")}
            onChange={(e) => onChangerParametre?.("Périphérique", e.target.value)}>
            {peripheriques.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
          </select>
        </div>
      )}
      {!erreurAcces && peripheriques.length === 0 && !capture && (
        <p className="inspecteur-param-doc">{t("msg.aucunPeripheriqueMidi")}</p>
      )}
    </div>
  );
}
