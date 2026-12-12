// vues-domaine/SelecteurZonesMidi.tsx — Le rouleau d'un fichier MIDI, où l'on trace des zones.
//
// LA VUE DU « SÉLECTEUR MULTI-ZONES MIDI » (lot 2, D1 et D3 de l'étude du 2026-12-12). Elle lit ce que
// l'exécuteur a DÉSIGNÉ de son entrée, les notes en secondes et la grille des mesures, et non le
// fichier : seule l'exécution connaît le MIDI branché. Les zones vivent sur le nœud, sous
// `zonesSelectionnees`, et s'écrivent par le geste commun des zones, celui qui remet l'aval à zéro.
//
// UN FICHIER NEUF, ET NON UNE BRANCHE DE `SelecteurMultiZones.tsx` : celui-là dépasse déjà la norme
// de taille, et dessine une onde sur un canevas. Ici, le dessin est un SVG en secondes et en rangées,
// cadré par sa `viewBox` ; toute la géométrie est dans `selecteur-zones-midi-calcul.ts`, avec ses
// tests. Les classes du rouleau de séquence donnent les couleurs ; `selecteur-zones-midi.css` ajoute
// les barres, les zones et la sélection.
//
// AUCUN LECTEUR (D11 A) : on écoute le MIDI en aval. Le nœud ne rend pas de son.
//
// `nowheel` REND LA MOLETTE AU ROULEAU, comme à la ligne de temps : sans cette classe, React Flow la
// saisit et zoome le canevas.

import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as EvenementPointeur } from "react";
import { NodeResizer } from "@xyflow/react";
import "./selecteur-zones-midi.css";

import type { Zone } from "../audio/dosage";
import { AIMANTS, type Aimant } from "../audio/grille-mesures";
import { estSequence } from "../audio/sequence";
import { zonesValides } from "../audio/zones";
import { useI18n } from "../i18n";
import type { DesigneSelecteurMidi } from "../plugins/formes-des-canaux";
import { useGestes } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { curseurDefilement, fractionDepuisZoom, zoomDepuisFraction } from "./axe-temps";
import { designeDe } from "./lire-canaux";
import {
  cadrageApresMolette, cadrageAuZoom, cadrageCentreSur, clavierDe, DUREE_MIN, fenetreDe, instantDuPointeur,
  libelleZone, notesVisibles, secondesDeZone, selectionDeplacee, selectionGlissee, traitsVisibles,
  zonesAvecAjout, type Cadrage,
} from "./selecteur-zones-midi-calcul";

/** Combien de couleurs de voix `atelier.css` déclare ; au-delà, on recommence la série. */
const COULEURS_VOIX = 6;
const SANS_SELECTION: Zone = { debut: 0, duree: 0 };
const DEPART: Cadrage = { pct: 100, defil: 0 };
/** La largeur minimale d'une note, en part de la fenêtre : une note brève reste visible. */
const NOTE_MIN = 0.003;
const CLES_AIMANT: Record<Aimant, string> = {
  mesure: "selecteurZonesMidi.aimant.mesure",
  temps: "selecteurZonesMidi.aimant.temps",
  libre: "selecteurZonesMidi.aimant.libre",
};

/** La fraction de la largeur d'un élément où tombe le pointeur. */
function fractionDans(e: { clientX: number; currentTarget: Element }): number {
  const r = e.currentTarget.getBoundingClientRect();
  return r.width > 0 ? (e.clientX - r.left) / r.width : 0;
}

export function SelecteurZonesMidi({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  const recu = designeDe<DesigneSelecteurMidi>(data);
  const sequence = estSequence(recu?.sequence) ? recu.sequence : null;
  const grille = sequence && recu?.grille ? recu.grille : null;
  const zones = zonesValides(data.zonesSelectionnees);
  const duree = grille?.duree ?? 0;

  const [cadrage, setCadrage] = useState<Cadrage>(DEPART);
  const [aimant, setAimant] = useState<Aimant>("temps");
  const [sel, setSel] = useState<Zone>(SANS_SELECTION);
  const glisse = useRef<{ genre: "tracer" | "deplacer"; point: number } | null>(null);

  // UN AUTRE FICHIER INVALIDE LE CADRAGE ET LA SÉLECTION : une sélection tracée sur un fichier plus
  // long tomberait hors du nouveau. Relancer le même fichier, lui, ne les touche pas : la clé est
  // faite de ce qui le distingue, non de l'identité de l'objet désigné, neuve à chaque lancement.
  const cleFichier = sequence ? `${sequence.notes.length}:${duree}` : "";
  useEffect(() => { setCadrage(DEPART); setSel(SANS_SELECTION); }, [cleFichier]);

  const { f } = fenetreDe(cadrage, duree);
  const clavier = useMemo(() => (sequence ? clavierDe(sequence.notes) : null), [sequence]);
  const visibles = useMemo(
    () => (sequence && clavier ? notesVisibles(sequence.notes, clavier, f.debutVisible, f.finVisible, f.largeurVisible * NOTE_MIN) : null),
    [sequence, clavier, f.debutVisible, f.finVisible, f.largeurVisible],
  );
  const traits = useMemo(() => (grille ? traitsVisibles(grille, f.debutVisible, f.finVisible) : null), [grille, f.debutVisible, f.finVisible]);
  // LES NOTES NE SE REDESSINENT PAS À CHAQUE MOUVEMENT DU POINTEUR : la sélection change, elles non.
  const barres = useMemo(() => visibles?.notes.map((b, i) => (
    <rect key={i} x={b.x} y={b.y} width={b.largeur} height={1}
      className={`rouleau-note voix-${b.voix % COULEURS_VOIX} nuance-${b.nuance}`}>
      <title>{b.titre}</title>
    </rect>
  )), [visibles]);

  const surBas = (e: EvenementPointeur<HTMLDivElement>) => {
    if (!grille || e.button !== 0) return;
    const tp = instantDuPointeur(cadrage, duree, fractionDans(e));
    if (sel.duree > 0 && tp >= sel.debut && tp <= sel.debut + sel.duree) {
      glisse.current = { genre: "deplacer", point: tp - sel.debut };
    } else {
      glisse.current = { genre: "tracer", point: tp };
      setSel(selectionGlissee(tp, tp, grille, aimant));
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const surMouvement = (e: EvenementPointeur<HTMLDivElement>) => {
    const g = glisse.current;
    if (!g || !grille) return;
    if (e.buttons === 0) { glisse.current = null; return; }
    const tp = instantDuPointeur(cadrage, duree, fractionDans(e));
    setSel((s) => (g.genre === "tracer" ? selectionGlissee(g.point, tp, grille, aimant) : selectionDeplacee(s, g.point, tp, grille, aimant)));
  };
  const surHaut = (e: EvenementPointeur<HTMLDivElement>) => {
    glisse.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  // La barre de défilement : un appui ou un glissé centre la vue sur l'instant désigné.
  const surBarre = (e: EvenementPointeur<HTMLDivElement>) => {
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    else if (e.buttons === 0) return;
    const fr = fractionDans(e);
    setCadrage((c) => cadrageCentreSur(c, duree, fr));
  };

  const ajouter = () => {
    const nouvelles = zonesAvecAjout(zones, sel);
    if (!nouvelles) return;
    gestes.onChangerZones(id, nouvelles);
    setSel(SANS_SELECTION);
  };
  const retirer = (i: number) => gestes.onChangerZones(id, zones.filter((_, k) => k !== i));
  const curseur = curseurDefilement(f, duree);

  return (
    <div className="rouleau zones-midi nodrag" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <NodeResizer minWidth={320} minHeight={260} />
      {!sequence || !grille || !clavier || !traits ? (
        <div className="rouleau-vide">{t("selecteurZonesMidi.vide")}</div>
      ) : (
        <>
          <div className="rouleau-entete">
            <span className="rouleau-chiffre">{sequence.notes.length} {t("selecteurZonesMidi.notes")}</span>
            <span className="rouleau-chiffre">{duree.toFixed(2)} s</span>
            <span className="rouleau-chiffre">{grille.mesures.length} {t("selecteurZonesMidi.mesures")}</span>
            <label className="zones-midi-aimant">
              {t("selecteurZonesMidi.aimant")}
              <select value={aimant} onChange={(e) => setAimant(e.target.value as Aimant)}>
                {AIMANTS.map((a) => <option key={a} value={a}>{t(CLES_AIMANT[a])}</option>)}
              </select>
            </label>
          </div>

          <div className="rouleau-corps">
            <div className="rouleau-regle-hauteurs">
              {clavier.dos.map((d) => (
                <span key={d.y} className="rouleau-nom-hauteur" style={{ top: `${((d.y + 0.5) / clavier.rangees) * 100}%` }}>{d.nom}</span>
              ))}
            </div>
            <div className="rouleau-dessin nowheel"
              onPointerDown={surBas} onPointerMove={surMouvement} onPointerUp={surHaut} onPointerCancel={surHaut}
              onWheel={(e) => {
                const fr = fractionDans(e);
                const dx = e.shiftKey ? e.deltaX || e.deltaY : e.deltaX;
                const dy = e.shiftKey ? 0 : e.deltaY;
                setCadrage((c) => cadrageApresMolette(c, duree, fr, dx, dy));
              }}>
              <svg className="rouleau-svg" viewBox={`${f.debutVisible} 0 ${Math.max(f.largeurVisible, 1e-6)} ${clavier.rangees}`}
                preserveAspectRatio="none">
                <rect className="rouleau-fond" x={f.debutVisible} y={0} width={f.largeurVisible} height={clavier.rangees} />
                {clavier.noires.map((y) => (
                  <rect key={`n${y}`} className="rouleau-rangee-noire" x={f.debutVisible} y={y} width={f.largeurVisible} height={1} />
                ))}
                {clavier.dos.map((d) => (
                  <line key={`o${d.y}`} className="rouleau-octave" x1={f.debutVisible} x2={f.finVisible} y1={d.y + 1} y2={d.y + 1} />
                ))}
                {traits.temps.map((x) => <line key={`t${x}`} className="zones-midi-temps" x1={x} x2={x} y1={0} y2={clavier.rangees} />)}
                {traits.mesures.map((m) => <line key={`m${m.numero}`} className="zones-midi-barre" x1={m.t} x2={m.t} y1={0} y2={clavier.rangees} />)}
                {zones.map((z, i) => <rect key={`z${i}`} className="zones-midi-zone" x={z.debut} y={0} width={z.duree} height={clavier.rangees} />)}
                {barres}
                {sel.duree > 0 && <rect className="zones-midi-selection" x={sel.debut} y={0} width={sel.duree} height={clavier.rangees} />}
              </svg>
            </div>
          </div>

          {/* Les numéros de mesure, sous le dessin et alignés sur lui, comme la règle du rouleau. */}
          <div className="rouleau-regle-temps">
            {traits.etiquettes.map((m) => (
              <span key={m.numero} className="rouleau-nom-temps"
                style={{ left: `${((m.t - f.debutVisible) / f.largeurVisible) * 100}%` }}>{m.numero}</span>
            ))}
          </div>
          {f.maxDefilement > 0 && (
            <div className="zones-midi-defilement" onPointerDown={surBarre} onPointerMove={surBarre}>
              <div className="zones-midi-curseur" style={{ left: `${curseur.debut * 100}%`, width: `${curseur.largeur * 100}%` }} />
            </div>
          )}
          <input type="range" min={0} max={1000} step={1} className="attic-node-zoom-slider"
            value={Math.round(fractionDepuisZoom(cadrage.pct) * 1000)} title={t("selecteurZonesMidi.zoom")} aria-label={t("selecteurZonesMidi.zoom")}
            onChange={(e) => { const pct = zoomDepuisFraction(Number(e.target.value) / 1000); setCadrage((c) => cadrageAuZoom(c, duree, pct)); }} />
          <div className="attic-node-onde-infos">
            <span>{sel.duree > DUREE_MIN ? `${libelleZone(sel, grille)} (${secondesDeZone(sel)})` : t("zones.glisser")}</span>
            {visibles && visibles.laissees > 0 && (
              <span className="rouleau-avertissement">{visibles.laissees} {t("selecteurZonesMidi.laissees")}</span>
            )}
          </div>
        </>
      )}
      <div className="attic-node-zones">
        <button className="attic-node-zones-ajouter" onClick={(e) => { e.stopPropagation(); ajouter(); }}
          disabled={!grille || sel.duree <= DUREE_MIN} title={t("zones.memoriser")}>➕ {t("zones.ajouter")}</button>
        <div className="attic-node-zones-liste">
          {zones.length === 0 && <span className="attic-node-zones-vide">{t("zones.aucune")}</span>}
          {zones.map((z, i) => (
            <span key={i} className="attic-node-zones-item" title={secondesDeZone(z)}>
              {grille ? libelleZone(z, grille) : secondesDeZone(z)}
              <button className="attic-node-zones-retirer" onClick={(e) => { e.stopPropagation(); retirer(i); }} title={t("zones.retirer")}>×</button>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
