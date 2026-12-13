// ui/prises-sous-la-chute.tsx — L'écran d'une chute dit les prises qui tournent encore, et les arrête.
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION LE 2026-12-13. L'atelier tombé pendant une prise au micro,
// l'écran de la frontière globale ne montrait que « Réessayer » : la prise continuait, micro ouvert
// (14,9 s puis 21,2 s vues sous l'écran), sans un bouton pour l'arrêter, et rien ne le disait.
//
// CE QUE FABIEN A DÉCIDÉ (D46-A, présentée sous le numéro D38, déjà pris ; pour les trois captures :
// micro, son du système, MIDI) : l'écran dit chaque prise qui tourne, le nœud qui enregistre et sa durée, et offre « Arrêter la prise », qui
// l'arrête et l'écrit. JUSQUE-LÀ ELLE CONTINUE : une prise ne s'arrête pas parce que l'interface est
// tombée. Arrêtée, elle dit où elle est écrite. L'atelier qui l'aurait reçue n'est plus là : c'est sa
// note (`ui/prises-notees.ts`) qui la rendra à son nœud, au rechargement comme au lancement suivant.
import { useEffect, useState, useSyncExternalStore } from "react";

// `traduire` et non le crochet : cet écran remplace l'application entière, son contexte compris.
import { traduire } from "../i18n";
import { abonnerAuxCaptures, capturesEnCours, versionDesCaptures, type CaptureEnCours } from "./captures-en-cours";
import { demarrage } from "./fenetre";
import { nomDuNoeud } from "./ouvrir-pendant-une-prise";
import { prisesNotees } from "./prises-notees";

const STYLE_BOUTON = { marginLeft: 12, padding: "4px 12px", fontSize: 13, cursor: "pointer",
  border: "1px solid #e44", borderRadius: 4, background: "transparent", color: "#e44" } as const;

/** Une prise arrêtée depuis cet écran, et le chemin où elle est tout entière écrite, ou `null`. */
interface Arretee { id: string; chemin: string | null }

/** Le chemin que la note de la prise de ce nœud dit complet ; `null` si aucune note ne le garde. */
const cheminEcrit = (id: string): string | null =>
  prisesNotees().find((n) => n.id === id && n.fenetre === demarrage().id && n.complete)?.chemin ?? null;

/** Les secondes de chaque prise, recomptées chaque seconde tant qu'une prise tourne. */
function useBattement(tourne: boolean): void {
  const [, battre] = useState(0);
  useEffect(() => {
    if (!tourne) return;
    const t = setInterval(() => battre((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [tourne]);
}

export function PrisesSousLaChute() {
  useSyncExternalStore(abonnerAuxCaptures, versionDesCaptures);
  const prises = capturesEnCours();
  const [enArret, setEnArret] = useState<ReadonlySet<string>>(new Set());
  const [arretees, setArretees] = useState<Arretee[]>([]);
  useBattement(prises.length > 0);
  if (!prises.length && !arretees.length) return null;

  const arreter = async (c: CaptureEnCours) => {
    setEnArret((s) => new Set(s).add(c.id));
    await c.arreter().catch(() => {});
    setArretees((a) => [...a, { id: c.id, chemin: cheminEcrit(c.id) }]);
  };
  return (
    <div role="status" style={{ margin: "16px 0", color: "#eee" }}>
      {prises.map((c) => (
        <p key={c.id}>
          {traduire("chute.priseEnCours", nomDuNoeud(c.sorte), Math.floor((Date.now() - c.debut) / 1000))}
          <button onClick={() => void arreter(c)} disabled={enArret.has(c.id)} style={STYLE_BOUTON}>
            {traduire("chute.arreterLaPrise")}
          </button>
        </p>
      ))}
      {arretees.map((a) => (
        <p key={a.id}>{a.chemin ? traduire("chute.priseEcrite", a.chemin) : traduire("chute.priseSansFichier")}</p>
      ))}
    </div>
  );
}
