// vues-domaine/hooks/useContexteDeClavier.ts — Le contexte audio d'un clavier jouable : ouvert à la première note, fermé avec la vue.
//
// UN CONTEXTE SUSPENDU SE REPREND À LA NOTE SUIVANTE (D15-A, décision de Fabien du 2026-12-12). La mort du
// service audio de Chromium suspend un contexte ouvert, et rien d'autre ne reprend celui d'un clavier : il
// restait muet jusqu'au remontage de la vue. La décision n'avait été posée que dans « Clavier isomorphe ».
// MESURÉ LE 2026-12-20 dans Electron, service tué : « Clavier mélodie » ne sonnait plus, son contexte suspendu
// note après note. Les trois claviers prennent donc le leur ici.

import { useCallback, useEffect, useRef } from "react";

/** Rend le contexte du clavier, prêt à sonner. À appeler à chaque note, jamais au rendu. */
export function useContexteDeClavier(): () => AudioContext {
  const ref = useRef<AudioContext | null>(null);
  useEffect(() => () => { void ref.current?.close(); ref.current = null; }, []);
  return useCallback(() => {
    ref.current ??= new AudioContext();
    if (ref.current.state === "suspended") void ref.current.resume();
    return ref.current;
  }, []);
}
