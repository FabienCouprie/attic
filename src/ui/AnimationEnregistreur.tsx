// ui/AnimationEnregistreur.tsx — Un magnétophone à bandes décoratif de l'inspecteur.
//
// Purement visuel : `aria-hidden`, aucun texte. Il suit l'état réel de la capture (`actif`), donc il
// ne tourne pas si le micro refuse de s'ouvrir et s'arrête avec la prise. Le CSS coupe les
// animations quand l'utilisateur demande moins de mouvement.
import "./animation-enregistreur.css";

export function AnimationEnregistreur({ actif }: { actif: boolean }) {
  return (
    <div className={`animation-enregistreur${actif ? " actif" : ""}`} aria-hidden="true" data-actif={actif ? "oui" : "non"}>
      <svg viewBox="0 0 160 74" role="presentation" focusable="false">
        <rect className="appareil" x="6" y="6" width="148" height="62" rx="8" />
        <g className="bobine bobine-gauche">
          <circle cx="42" cy="32" r="19" />
          <line x1="42" y1="18" x2="42" y2="46" />
          <line x1="30" y1="39" x2="54" y2="25" />
          <line x1="30" y1="25" x2="54" y2="39" />
        </g>
        <g className="bobine bobine-droite">
          <circle cx="118" cy="32" r="19" />
          <line x1="118" y1="18" x2="118" y2="46" />
          <line x1="106" y1="39" x2="130" y2="25" />
          <line x1="106" y1="25" x2="130" y2="39" />
        </g>
        <path className="bande" d="M 31 48 L 60 63 L 100 63 L 129 48" />
        <rect className="tete" x="74" y="56" width="12" height="11" rx="2" />
        <circle className="temoin" cx="140" cy="17" r="3" />
      </svg>
    </div>
  );
}
