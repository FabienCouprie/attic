// vues-domaine/CourbeLibreVue.tsx — Le tracé d'une courbe libre, déformé à la souris.
//
// LE TEXTE EST LA SOURCE DE VÉRITÉ, LE DESSIN L'ÉCRIT : les points vivent dans le réglage caché
// « Points », sous la forme canonique de `audio/courbe-libre.ts`. La vue ne fait que les relire,
// les déplacer pendant le geste, puis écrire le texte au relâchement. Elle ne tient donc aucun
// état qui survivrait à une copie, une annulation ou une réouverture du projet.
//
// Le tracé affiché appelle la MÊME fonction d'interpolation que le composant : ce qu'on voit est
// exactement ce qui sortira sur la sortie « Courbe ».
import {
  useCallback, useEffect, useMemo, useRef, useState,
  type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent,
} from "react";

import {
  TEXTE_POINTS_PAR_DEFAUT, arrondirPoint, evaluerCourbeLibre, formaterPoints, lirePoints,
  type PointCourbe,
} from "../audio/courbe-libre";
import { useI18n } from "../i18n";
import { useGestes } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";

const COTE = 100;

/** Le tracé SVG échantillonné aux mêmes points que l'interpolation du composant. */
function traceDe(points: readonly PointCourbe[]): string {
  const morceaux: string[] = [];
  for (let i = 0; i <= COTE; i++) {
    const x = i / COTE;
    const y = evaluerCourbeLibre(points, x);
    morceaux.push(`${i === 0 ? "M" : "L"}${(x * COTE).toFixed(2)} ${((1 - y) * COTE).toFixed(2)}`);
  }
  return morceaux.join(" ");
}

export function CourbeLibreVue({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  const texte = String(data.parametres?.Points ?? TEXTE_POINTS_PAR_DEFAUT);
  const [points, setPoints] = useState<PointCourbe[]>(() => lirePoints(texte));
  const pointsRef = useRef(points);
  const texteRef = useRef(texte);
  const zoneRef = useRef<HTMLDivElement>(null);
  const glisse = useRef<{ index: number; deplace: boolean } | null>(null);

  const remplacer = useCallback((suivants: PointCourbe[]) => {
    pointsRef.current = suivants;
    setPoints(suivants);
  }, []);

  useEffect(() => {
    if (glisse.current || texte === texteRef.current) return;
    texteRef.current = texte;
    remplacer(lirePoints(texte));
  }, [texte, remplacer]);

  const ecrire = useCallback((suivants: PointCourbe[]) => {
    const valeur = formaterPoints(suivants);
    texteRef.current = valeur;
    gestes.onChangerParametre(id, "Points", valeur);
  }, [gestes, id]);

  const surPointerDownPoint = (index: number) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    glisse.current = { index, deplace: false };
    if (typeof e.currentTarget.setPointerCapture === "function") {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const surPointerMovePoint = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const g = glisse.current, zone = zoneRef.current;
    if (!g || !zone) return;
    e.stopPropagation();
    // Les coordonnées du pointeur sont à l'écran : on lit donc la boîte visuelle, transformée par
    // le zoom du canevas, et non `clientHeight`, qui reste à l'échelle du composant.
    const rect = zone.getBoundingClientRect();
    if (rect.height <= 0) return;
    const y = 1 - (e.clientY - rect.top) / rect.height;
    g.deplace = true;
    remplacer(pointsRef.current.map((p, i) => (i === g.index ? { ...p, y: arrondirPoint(y) } : p)));
  };

  const terminerGlisse = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const g = glisse.current;
    if (!g) return;
    e.stopPropagation();
    glisse.current = null;
    if (typeof e.currentTarget.hasPointerCapture === "function"
      && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (g.deplace) ecrire(pointsRef.current);
  };

  const surClicZone = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.detail > 1) return;
    const zone = zoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    if (pointsRef.current.some((p) => Math.abs(p.x - x) < 0.02)) return;
    const brute = [...pointsRef.current, { x: arrondirPoint(x), y: evaluerCourbeLibre(pointsRef.current, x) }]
      .sort((a, b) => a.x - b.x);
    const suivants = lirePoints(formaterPoints(brute));
    remplacer(suivants);
    ecrire(suivants);
  };

  const surDoubleClicPoint = (index: number) => (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (index <= 0 || index >= pointsRef.current.length - 1) return;
    const suivants = pointsRef.current.filter((_, i) => i !== index);
    remplacer(suivants);
    ecrire(suivants);
  };

  const aplatir = () => {
    const suivants = lirePoints(TEXTE_POINTS_PAR_DEFAUT);
    remplacer(suivants);
    ecrire(suivants);
  };

  const trace = useMemo(() => traceDe(points), [points]);

  return (
    <div
      className="courbe-libre-vue nodrag"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ padding: "2px 8px 4px", userSelect: "none" }}
    >
      <div style={{ display: "flex", justifyContent: "flex-end", height: 16, alignItems: "center" }}>
        <button
          type="button"
          className="courbe-libre-aplatir"
          title={t("courbe_libre.aplatir")}
          aria-label={t("courbe_libre.aplatir")}
          onClick={aplatir}
          style={{
            border: "1px solid var(--border)", background: "var(--bg-surface-alt)",
            color: "var(--text-secondary)", borderRadius: 3, fontSize: 10, lineHeight: "12px",
            padding: "1px 5px", cursor: "pointer",
          }}
        >↺</button>
      </div>
      <div
        ref={zoneRef}
        className="courbe-libre-zone"
        onClick={surClicZone}
        style={{
          position: "relative", height: COTE, background: "var(--bg-input)",
          border: "1px solid var(--border)", borderRadius: 4, cursor: "crosshair",
          touchAction: "none", margin: "2px 2px 0",
        }}
      >
        <svg
          viewBox={`0 0 ${COTE} ${COTE}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            position: "absolute", inset: 0, width: "100%", height: "100%",
            overflow: "visible", pointerEvents: "none",
          }}
        >
          <line x1="0" y1="33.33" x2={COTE} y2="33.33" className="attic-node-courbe-repere" />
          <line x1="0" y1="66.67" x2={COTE} y2="66.67" className="attic-node-courbe-repere" />
          <path d={trace} className="attic-node-courbe-trace" />
        </svg>
        {points.map((p, i) => (
          <button
            key={`${i}:${p.x}`}
            type="button"
            className="courbe-libre-point"
            data-index={i}
            aria-label={t("courbe_libre.point")
              .replace("{__VAR_0__}", String(i + 1))
              .replace("{__VAR_1__}", p.y.toFixed(2))}
            title={`${p.x.toFixed(2)} · ${p.y.toFixed(2)}`}
            onPointerDown={surPointerDownPoint(i)}
            onPointerMove={surPointerMovePoint}
            onPointerUp={terminerGlisse}
            onPointerCancel={terminerGlisse}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={surDoubleClicPoint(i)}
            style={{
              position: "absolute", left: `${p.x * 100}%`, top: `${(1 - p.y) * 100}%`,
              width: 10, height: 10, marginLeft: -5, marginTop: -5, padding: 0,
              boxSizing: "border-box", borderRadius: "50%", border: "1px solid var(--bg-surface)",
              background: "var(--accent)", cursor: "ns-resize", touchAction: "none",
            }}
          />
        ))}
      </div>
    </div>
  );
}
