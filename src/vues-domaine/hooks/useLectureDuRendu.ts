// vues-domaine/hooks/useLectureDuRendu.ts — Jouer dans une vue le son qu'un nœud a rendu, et savoir où l'on en est.
//
// POURQUOI CE CROCHET. Le sélecteur multi-zones MIDI s'écoute dans sa vue depuis le lot 4 (D11 B de
// l'étude, Fabien, 2026-12-12) : un bouton, et une tête de lecture qui suit le son sur le rouleau.
// Le sélecteur audio fait la même chose, mais dans un fichier qui dépasse la norme de taille et ne
// peut plus grossir ; la mécanique est donc écrite ici à part, et la vue ne fait que la brancher.
//
// L'ÉLÉMENT DIT S'IL JOUE, jamais l'interface : un `<audio>` dont on change la source s'arrête sans
// émettre `pause`. Le bouton décide donc par `actionBoutonLecture`, comme celui du sélecteur audio.
//
// LA POSITION SE LIT À CHAQUE IMAGE pendant la lecture, et seulement pendant : à l'arrêt, elle ne
// bouge que par `allerA`.

import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject, SyntheticEvent } from "react";
import { ouvrirAuNiveauDEcoute } from "../../ui/niveau-ecoute";
import { actionBoutonLecture } from "../lecteur-onde";

export interface LectureDuRendu {
  /** À poser sur l'élément `<audio>` caché de la vue, avec la source. */
  audio: {
    ref: RefObject<HTMLAudioElement | null>;
    onPlay: () => void;
    onPause: () => void;
    onEnded: () => void;
  };
  /**
   * À poser aussi sur l'élément, mais en clair dans le JSX : il ouvre la lecture au niveau d'écoute,
   * et `ui/niveau-ecoute.test.ts` le cherche sur chaque `<audio>` d'une vue, où un `{...}` le cacherait.
   */
  onLoadedMetadata: (e: SyntheticEvent<HTMLAudioElement>) => void;
  enLecture: boolean;
  /** La tête de lecture, en secondes. */
  position: number;
  basculer: () => void;
  allerA: (instant: number) => void;
}

/** La lecture du son à `url` : un autre son remet la tête au début et arrête la lecture. */
export function useLectureDuRendu(url: string | undefined): LectureDuRendu {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [enLecture, setEnLecture] = useState(false);
  const [position, setPosition] = useState(0);
  const positionRef = useRef(0);

  useEffect(() => {
    ref.current?.pause();
    setEnLecture(false);
    setPosition(0);
    positionRef.current = 0;
  }, [url]);

  useEffect(() => {
    if (!enLecture) return;
    let image = 0;
    const suivre = () => {
      const el = ref.current;
      if (el) { positionRef.current = el.currentTime; setPosition(el.currentTime); }
      image = requestAnimationFrame(suivre);
    };
    image = requestAnimationFrame(suivre);
    return () => cancelAnimationFrame(image);
  }, [enLecture]);

  const allerA = useCallback((instant: number) => {
    const t = Math.max(0, instant);
    positionRef.current = t;
    setPosition(t);
    if (ref.current) ref.current.currentTime = t;
  }, []);

  const basculer = useCallback(() => {
    const el = ref.current;
    const action = actionBoutonLecture(el?.paused, enLecture);
    if (action === "lire") void el?.play();
    else if (action === "pause") el?.pause();
  }, [enLecture]);

  return {
    audio: {
      ref,
      onPlay: () => setEnLecture(true),
      onPause: () => setEnLecture(false),
      onEnded: () => { setEnLecture(false); positionRef.current = 0; setPosition(0); },
    },
    onLoadedMetadata: (e) => {
      ouvrirAuNiveauDEcoute(e);
      e.currentTarget.currentTime = positionRef.current;
    },
    enLecture,
    position,
    basculer,
    allerA,
  };
}
