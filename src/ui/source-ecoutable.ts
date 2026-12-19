// ui/source-ecoutable.ts — Faire entendre une source que l'élément audio du navigateur refuse.
//
// POURQUOI. L'« Entrée audio » montre, une fois calculée, un lecteur sur le FICHIER qu'on lui a donné,
// et non sur un résultat qu'Attic aurait écrit. Depuis que l'AIFF se décode (`audio/aiff.ts`), le nœud
// se calculait et son lecteur restait muet : MESURÉ le 2026-12-19 dans Electron 43.9.2 sur quatre AIFF
// écrits par libsndfile, `<audio>` répond l'erreur 4, « DEMUXER_ERROR_COULD_NOT_OPEN ».
//
// SUR L'ERREUR, ET NON D'AVANCE : lire les premiers octets de chaque source coûterait une lecture à
// tous les lecteurs de l'application pour un format rare. Le navigateur refuse, et le domaine dit alors
// s'il sait faire mieux (`versionEcoutable` de `ui/services-apercu.ts`).

import { useCallback, useEffect, useRef, useState } from "react";

import { servicesApercu } from "./services-apercu";

/** Le code d'erreur d'un élément audio devant une source qu'il ne sait pas lire. */
export const SOURCE_REFUSEE = 4;

/**
 * L'adresse à jouer pour `src`, et de quoi la remplacer quand le navigateur refuse la sienne.
 *
 * `tenter` rend faux quand il n'y a plus rien à tenter ; sinon la conversion part, et `rate` est
 * appelé si le domaine n'a rien de mieux à donner. L'adresse neuve est tenue ici, et révoquée quand la
 * source change ou que le lecteur disparaît.
 */
export function useSourceEcoutable(src: string | undefined): { source: string | undefined; tenter: (rate: () => void) => boolean } {
  const [faite, setFaite] = useState<{ de: string; url: string } | null>(null);
  const tentee = useRef<string | null>(null);
  const vivante = useRef<string | undefined>(src);
  useEffect(() => {
    vivante.current = src;
    return () => { vivante.current = undefined; tentee.current = null; setFaite(null); };
  }, [src]);
  useEffect(() => () => { if (faite) URL.revokeObjectURL(faite.url); }, [faite]);

  const tenter = useCallback((rate: () => void): boolean => {
    if (!src || tentee.current === src) return false;
    tentee.current = src;
    fetch(src).then((r) => r.arrayBuffer()).then((octets) => servicesApercu().versionEcoutable(octets)).then((version) => {
      if (!version) { rate(); return; }
      if (vivante.current === src) setFaite({ de: src, url: URL.createObjectURL(version) });
    }).catch((e) => { console.warn("[audio player] source non convertie pour l'écoute", e); rate(); });
    return true;
  }, [src]);

  return { source: faite && faite.de === src ? faite.url : src, tenter };
}
