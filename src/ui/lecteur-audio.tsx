// ui/lecteur-audio.tsx — Le lecteur audio de l'interface, et le temps écrit à côté.
//
// POURQUOI CE MODULE EXISTE. Le transport du navigateur n'affiche les secondes qu'ENTIÈRES, et il
// les tronque : un son d'une demi-seconde s'y lit « 0:00 / 0:00 », et le temps écoulé d'un son
// d'une seconde reste à zéro d'un bout à l'autre de la lecture. La durée n'est pourtant pas fausse,
// et c'est mesuré : sur cinq sons de 0,5, 1, 1,5, 2 et 5 secondes, l'élément rend exactement ces
// cinq durées. C'est l'affichage qui n'a pas la résolution des sons que ce dépôt fabrique, dont
// beaucoup durent moins de deux secondes. Le transport est laissé tel quel, et le temps est donné
// au centième au-dessous.
//
// ET IL EST ICI PLUTÔT QUE RECOPIÉ. Sept endroits de l'interface posaient le même élément, chacun
// avec ses propres gestionnaires : le relevé y serait devenu sept relevés, qui auraient divergé.

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as PointerEventReact } from "react";

import { ouvrirAuNiveauDEcoute } from "./niveau-ecoute";
import { SOURCE_REFUSEE, useSourceEcoutable } from "./source-ecoutable";

/**
 * L'erreur que lève un lecteur quand c'est le RENDU audio qui tombe, et non sa source (D14, décision
 * de Fabien du 2026-12-12). Mesuré ce jour-là dans Electron : le service audio de Chromium tué pendant
 * une écoute, le lecteur lève `MediaError` code 3 (`MEDIA_ERR_DECODE`), message « PipelineStatus::
 * AUDIO_RENDERER_ERROR: audio render error », et le service est relancé seul en moins de 3 s. La
 * source n'y est pour rien : un blob dont les octets ont disparu lève, lui, les codes 2 et 4.
 */
export function erreurDeRendu(erreur: { code: number; message: string } | null): boolean {
  return erreur !== null && erreur.code === 3 && erreur.message.includes("AUDIO_RENDERER_ERROR");
}

/** Un temps en minutes, secondes et centièmes. Rien d'exploitable se lit « — ». */
export function tempsAuCentieme(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const c = Math.floor((sec % 1) * 100);
  return `${m}:${s.toString().padStart(2, "0")}.${c.toString().padStart(2, "0")}`;
}

interface Props {
  /** La source. Indéfinie, le lecteur reste vide et ne porte pas de relevé, comme avant lui. */
  src?: string;
  /** La classe de l'élément. Certaines vues cherchent le lecteur du nœud par la sienne. */
  className?: string;
  style?: CSSProperties;
  /** L'élément lui-même, pour les vues qui le pilotent ou s'y calent. */
  elementRef?: (el: HTMLAudioElement | null) => void;
  onPointerDown?: (e: PointerEventReact<HTMLAudioElement>) => void;
  /** Les traces de console que les lecteurs de nœud écrivaient déjà. */
  trace?: boolean;
  /**
   * L'élément n'a pas pu lire `src`. L'appelant qui sait refaire la source la remplace : voir
   * `reparerApercu` de `ui/refaire-apercus.ts`, où la perte est relevée et mesurée.
   */
  onSourcePerdue?: (src: string) => void;
}

export function LecteurAudio({
  src, className = "attic-node-audio nodrag", style, elementRef, onPointerDown, trace, onSourcePerdue,
}: Props) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [ou, setOu] = useState(0);
  const [duree, setDuree] = useState(NaN);
  const anim = useRef(0);
  // UNE LECTURE QUE LA PERTE DE LA SOURCE A INTERROMPUE REPREND SUR LA SOURCE NEUVE. Le composant
  // survit au changement d'adresse, seul l'élément est recréé par sa clé : ces deux drapeaux relient
  // le ▶ pressé sur l'ancien élément à la lecture du nouveau. Sans eux, le premier ▶ après la perte
  // ne faisait rien entendre, et il fallait deviner qu'un second clic jouerait.
  const lecture = useRef(false);
  const reprendre = useRef(false);
  // UN RENDU TOMBÉ SE RECHARGE SUR PLACE (D14-A) : le même élément, la même adresse, la position et le
  // volume d'avant, et la lecture reprend si elle jouait. Le prendre pour une source perdue, comme
  // avant, réécrivait l'aperçu entier et reprenait du début. UNE REPRISE PAR CHUTE : si le rendu
  // retombe avant d'avoir rejoué, le lecteur se recharge à l'arrêt et attend le ▶ suivant.
  const surPlace = useRef<{ ou: number; volume: number; jouer: boolean } | null>(null);
  const repriseTentee = useRef(false);
  // Une source neuve n'hérite pas de la position d'un rechargement de l'ancienne.
  useEffect(() => { surPlace.current = null; repriseTentee.current = false; }, [src]);

  // LE RAPPEL DE L'APPELANT EST LU AU MOMENT DE POSER, non capturé à la construction : la fonction
  // qui pose la référence reste donc la même d'un rendu à l'autre, et React cesse de détacher puis
  // rattacher l'élément à chaque fois.
  const rappel = useRef(elementRef);
  rappel.current = elementRef;
  const poser = useCallback((el: HTMLAudioElement | null) => {
    ref.current = el;
    rappel.current?.(el);
  }, []);

  // LE RELEVÉ SUIT LA LECTURE À L'IMAGE, et non par l'événement « timeupdate » : celui-ci ne se
  // déclenche qu'environ quatre fois par seconde, ce qui rendrait le relevé d'un son d'une seconde
  // aussi grossier que le compteur qu'il remplace.
  const suivre = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setOu(el.currentTime);
    if (!el.paused && !el.ended) anim.current = requestAnimationFrame(suivre);
  }, []);

  const arreter = useCallback(() => {
    cancelAnimationFrame(anim.current);
    setOu(ref.current?.currentTime ?? 0);
  }, []);

  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  // UN AIFF S'ÉCOUTE PAR UN WAV FAIT DE LUI, le navigateur refusant le sien : `source-ecoutable.ts`.
  const { source, tenter } = useSourceEcoutable(src);

  return (
    <>
      <audio
        key={source} ref={poser} className={className} controls src={source} style={style}
        onPointerDown={onPointerDown}
        onLoadedMetadata={(e) => {
          ouvrirAuNiveauDEcoute(e);
          const retour = surPlace.current;
          if (retour) {
            surPlace.current = null;
            e.currentTarget.volume = retour.volume;
            e.currentTarget.currentTime = retour.ou;
            if (retour.jouer) void e.currentTarget.play().catch(() => {});
          }
          setDuree(e.currentTarget.duration);
          setOu(e.currentTarget.currentTime);
          if (trace) console.log("[audio player] loadedmetadata", e.currentTarget.duration, e.currentTarget.src);
          if (reprendre.current) { reprendre.current = false; void e.currentTarget.play().catch(() => {}); }
        }}
        onPlay={(e) => { lecture.current = true; suivre(); if (trace) console.log("[audio player] play", e.currentTarget.src); }}
        onPlaying={() => { repriseTentee.current = false; }}
        onPause={(e) => { if (!e.currentTarget.error) lecture.current = false; arreter(); }}
        onEnded={() => { lecture.current = false; arreter(); }}
        onSeeked={arreter}
        onError={(e) => {
          const el = e.currentTarget;
          // LE CODE ET LE MESSAGE, EN TEXTE (D14-B) : l'objet passé tel quel se lisait « [object
          // MediaError] » au journal d'Attic.
          const detail = el.error ? `${el.error.code} ${el.error.message}` : "sans détail";
          const dire = () => console.error("[audio player] error", detail, el.src);
          // Un appelant qui sait refaire sa source l'a écrite lui-même, en WAV : rien à tenter là.
          if (el.error?.code === SOURCE_REFUSEE && !onSourcePerdue && tenter(dire)) return;
          dire();
          if (erreurDeRendu(el.error)) {
            const jouer = lecture.current && !repriseTentee.current;
            repriseTentee.current = true;
            surPlace.current = { ou: el.currentTime, volume: el.volume, jouer };
            if (!jouer) lecture.current = false;
            console.warn(`[audio player] le rendu audio est tombé : le lecteur se recharge à ${tempsAuCentieme(el.currentTime)}${jouer ? " et reprend" : ", à l'arrêt"}`);
            el.load();
            return;
          }
          if (!onSourcePerdue || !src) return;
          reprendre.current = lecture.current;
          lecture.current = false;
          onSourcePerdue(src);
        }}
      />
      {src && (
        <div className="attic-node-duree">{tempsAuCentieme(ou)} / {tempsAuCentieme(duree)}</div>
      )}
    </>
  );
}
