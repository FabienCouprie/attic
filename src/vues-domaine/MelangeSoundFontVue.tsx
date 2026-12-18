// vues-domaine/MelangeSoundFontVue.tsx — Le triangle de « Mélange SoundFont », sur le nœud.
//
// Trois points jaunes fixes et un point rouge mobile. Le dessin suit le geste à chaque mouvement ;
// les poids correspondants filent vers les gains du lecteur vivant, sans attendre le relâchement.
// Le relâchement écrit une seule fois le réglage caché « Position » par le geste commun, ce qui
// périme la sortie du nœud sans toucher aux couches gardées dans `designe`.
import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as EvenementPointeur } from "react";
import "./melange-soundfont-vue.css";
import { useI18n } from "../i18n";
import { useGestes } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { designeDe } from "./lire-canaux";
import type { DesigneMelangeSoundFont } from "../plugins/formes-des-canaux";
import {
  POINTS_MELANGE, TEXTE_POSITION_CENTRE, arrondirCoordonnee, formaterPosition, lirePosition,
  poidsMelange, reglagesDesCouchesAJour, SONS_MELANGE_PAR_DEFAUT, VOLUME_MELANGE_PAR_DEFAUT,
} from "../audio/melange-soundfont";
import { useEcouteMelange } from "./hooks/useEcouteMelange";

const nombreDe = (valeur: unknown, defaut: number): number => {
  const n = Number(valeur);
  return Number.isFinite(n) ? n : defaut;
};

export function MelangeSoundFontVue({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  const params = data.parametres ?? {};
  const texteParam = String(params.Position ?? TEXTE_POSITION_CENTRE);
  const [position, setPosition] = useState(() => lirePosition(texteParam));
  const positionRef = useRef(position);
  positionRef.current = position;
  const texteRef = useRef(texteParam);
  const glisse = useRef(false);
  const zoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (glisse.current || texteParam === texteRef.current) return;
    texteRef.current = texteParam;
    const suivante = lirePosition(texteParam);
    positionRef.current = suivante;
    setPosition(suivante);
  }, [texteParam]);

  const designe = designeDe<DesigneMelangeSoundFont>(data);
  const sons = [
    nombreDe(params["Son 1"], SONS_MELANGE_PAR_DEFAUT[0]),
    nombreDe(params["Son 2"], SONS_MELANGE_PAR_DEFAUT[1]),
    nombreDe(params["Son 3"], SONS_MELANGE_PAR_DEFAUT[2]),
  ];
  const volume = nombreDe(params.Volume, VOLUME_MELANGE_PAR_DEFAUT);
  const aJour = reglagesDesCouchesAJour(designe?.reglages, sons, volume);
  const poids = useMemo(() => poidsMelange(position), [position]);
  const ecoute = useEcouteMelange(aJour ? designe?.couches : undefined, aJour ? designe?.signature : undefined, poids);
  const etat = ecoute.prete ? "prete" : designe ? "perimees" : "aLancer";

  const positionDepuisPointeur = (e: EvenementPointeur<HTMLDivElement>): { x: number; y: number } | null => {
    const rect = zoneRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: arrondirCoordonnee(((e.clientX - rect.left) / rect.width) * 100),
      y: arrondirCoordonnee(((e.clientY - rect.top) / rect.height) * 100),
    };
  };
  const appliquer = (e: EvenementPointeur<HTMLDivElement>) => {
    const suivante = positionDepuisPointeur(e);
    if (!suivante) return;
    positionRef.current = suivante;
    setPosition(suivante);
  };
  const surPointerDown = (e: EvenementPointeur<HTMLDivElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    glisse.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    appliquer(e);
  };
  const surPointerMove = (e: EvenementPointeur<HTMLDivElement>) => {
    if (!glisse.current) return;
    e.stopPropagation();
    appliquer(e);
  };
  const terminerGlisse = (e: EvenementPointeur<HTMLDivElement>) => {
    if (!glisse.current) return;
    e.stopPropagation();
    glisse.current = false;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const texte = formaterPosition(positionRef.current);
    if (texte === texteRef.current) return;
    texteRef.current = texte;
    gestes.onChangerParametre(id, "Position", texte);
  };

  return (
    <div
      className="melange-soundfont-vue nodrag"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        ref={zoneRef}
        className="melange-soundfont-zone"
        role="application"
        aria-label={t("melange_soundfont.graphe")}
        onPointerDown={surPointerDown}
        onPointerMove={surPointerMove}
        onPointerUp={terminerGlisse}
        onPointerCancel={terminerGlisse}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {POINTS_MELANGE.map((point, rang) => (
            <circle key={rang} cx={point.x} cy={point.y} r={3.4} className="melange-soundfont-jaune" />
          ))}
        </svg>
        <span
          className="melange-soundfont-rouge"
          style={{ left: `${position.x}%`, top: `${position.y}%` }}
        />
      </div>
      <div className="melange-soundfont-transport">
        <button
          type="button"
          className="melange-soundfont-ecouter"
          disabled={!ecoute.prete}
          onClick={ecoute.basculer}
        >
          {ecoute.enLecture ? t("btn.arreter") : t("btn.ecouter")}
        </button>
        {etat !== "prete" && (
          <span className="melange-soundfont-indice">
            {etat === "aLancer" ? t("melange_soundfont.aLancer") : t("melange_soundfont.perimees")}
          </span>
        )}
      </div>
    </div>
  );
}
