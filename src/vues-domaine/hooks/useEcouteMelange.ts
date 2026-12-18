// vues-domaine/hooks/useEcouteMelange.ts — Écouter les trois couches d'un mélange et les régler en direct.
//
// Les règles pures (poids, signature) vivent dans `audio/melange-soundfont.ts`. Ce crochet ne porte
// que ce qui ne se démontre pas sous vitest : le contexte audio, les sources et l'horloge. Il suit
// `hooks/useLectureVive.ts` : un gain maître à `NIVEAU_ECOUTE`, des gains de voix écrits par
// `setTargetAtTime` pour ne pas claquer, et l'arrêt complet au démontage.
//
// Une signature inchangée garde les sources en cours : un nouveau lancement à réglages égaux remplace
// les couches sans couper ce qu'on écoute. Une signature différente, ou l'absence de couches, arrête
// la lecture : les couches en mémoire ne correspondent plus aux réglages.
import { useCallback, useEffect, useRef, useState } from "react";
import { NIVEAU_ECOUTE } from "../../ui/niveau-ecoute";

/** De quoi programmer sans buter sur l'instant courant. */
const MARGE_PROG = 0.02;
/** Le temps que met un poids pour rejoindre sa valeur. */
const GLISSE_POIDS = 0.02;

export interface EcouteMelange {
  /** Vrai quand trois couches utilisables sont disponibles. */
  prete: boolean;
  enLecture: boolean;
  /** Démarre la lecture si elle est arrêtée, l'arrête sinon. */
  basculer: () => void;
}

interface VoixVive {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export function useEcouteMelange(
  couches: readonly AudioBuffer[] | undefined,
  signature: string | undefined,
  poids: readonly number[],
): EcouteMelange {
  const [enLecture, setEnLecture] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const sortieRef = useRef<GainNode | null>(null);
  const voixRef = useRef<VoixVive[]>([]);
  const finRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enLectureRef = useRef(false);
  const signatureRef = useRef<string | undefined>(undefined);
  const couchesRef = useRef<readonly AudioBuffer[] | undefined>(undefined);
  const poidsRef = useRef(poids);
  poidsRef.current = poids;
  const prete = !!signature && !!couches && couches.length === 3;

  const libererVoix = useCallback(() => {
    for (const voix of voixRef.current) {
      try { voix.source.stop(); } catch { /* déjà arrêtée */ }
      voix.source.onended = null;
      voix.source.disconnect();
      voix.gain.disconnect();
    }
    voixRef.current = [];
    if (finRef.current) {
      clearTimeout(finRef.current);
      finRef.current = null;
    }
  }, []);

  const arreter = useCallback(() => {
    libererVoix();
    enLectureRef.current = false;
    setEnLecture(false);
  }, [libererVoix]);

  const demarrer = useCallback(() => {
    const tampons = couchesRef.current;
    if (!tampons || tampons.length !== 3) return;
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    const ctx = ctxRef.current;
    void ctx.resume();
    if (!sortieRef.current) {
      const gain = ctx.createGain();
      gain.gain.value = NIVEAU_ECOUTE;
      gain.connect(ctx.destination);
      sortieRef.current = gain;
    }
    libererVoix();
    const quand = ctx.currentTime + MARGE_PROG;
    for (let i = 0; i < 3; i++) {
      const source = ctx.createBufferSource();
      source.buffer = tampons[i];
      const gain = ctx.createGain();
      gain.gain.value = poidsRef.current[i] ?? 0;
      source.connect(gain).connect(sortieRef.current);
      source.start(quand);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
      voixRef.current.push({ source, gain });
    }
    enLectureRef.current = true;
    setEnLecture(true);
    const duree = Math.max(...tampons.map((tampon) => tampon.duration));
    finRef.current = setTimeout(() => {
      finRef.current = null;
      libererVoix();
      enLectureRef.current = false;
      setEnLecture(false);
    }, (duree + MARGE_PROG) * 1000 + 50);
  }, [libererVoix]);

  const basculer = useCallback(() => {
    if (enLectureRef.current) arreter();
    else demarrer();
  }, [arreter, demarrer]);

  // Les couches et la signature suivent le dernier rendu ; un changement de signature coupe le son.
  useEffect(() => {
    couchesRef.current = couches;
    if (signatureRef.current !== signature) {
      signatureRef.current = signature;
      if (enLectureRef.current) arreter();
    }
  }, [couches, signature, arreter]);

  // Les poids glissent vers leur nouvelle valeur sans reprendre les sources.
  useEffect(() => {
    poidsRef.current = poids;
    if (!enLectureRef.current || !ctxRef.current) return;
    const ctx = ctxRef.current;
    for (let i = 0; i < voixRef.current.length; i++) {
      voixRef.current[i].gain.gain.setTargetAtTime(poids[i] ?? 0, ctx.currentTime, GLISSE_POIDS);
    }
  }, [poids]);

  useEffect(() => () => {
    for (const voix of voixRef.current) {
      try { voix.source.stop(); } catch { /* déjà arrêtée */ }
    }
    voixRef.current = [];
    if (finRef.current) clearTimeout(finRef.current);
    sortieRef.current?.disconnect();
    sortieRef.current = null;
    const ctx = ctxRef.current;
    ctxRef.current = null;
    if (ctx) void ctx.close();
  }, []);

  return { prete, enLecture, basculer };
}
