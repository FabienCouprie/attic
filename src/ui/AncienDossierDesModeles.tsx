// ui/AncienDossierDesModeles.tsx — En tête du panneau des modèles : ce qui est resté dans l'ancien dossier, et
// le bouton « Déplacer ».
//
// Changer `dossierModeles` dans `config.json` laisse derrière lui des dizaines de gigaoctets, que le panneau
// proposerait sinon de télécharger une seconde fois. Il dit donc où ils sont, avant la liste. Voir
// `electron/dossier-des-modeles.cjs`.
import { traduire } from "../i18n";
import { formaterOctets } from "../core/octets";
import type { AncienDossier } from "../../types/canaux-des-modeles";

export function AncienDossierDesModeles({ ancien, echec, deplacer }: {
  ancien: AncienDossier;
  /** Ce qui a fait échouer le dernier déplacement, déjà traduit. */
  echec: string | null;
  deplacer: () => void;
}) {
  const poids = formaterOctets(ancien.octets);
  return (
    <div role="status" className="attic-modeles-ancien">
      {/* `anywhere` : un chemin sans espace déborderait du panneau. La couleur est celle du texte : la grise de
          cette classe s'efface, et ceci est à lire. */}
      <div className="attic-modeles-vide" style={{ overflowWrap: "anywhere", color: "var(--text, #ece9e2)" }}>
        {traduire(ancien.sert ? "modeles.ancien.sert" : "modeles.ancien.reste", poids, ancien.dossier, ancien.vers)}
      </div>
      {echec && <div className="attic-modeles-vide" style={{ color: "#e44" }}>{echec}</div>}
      <button className="attic-modeles-tout" onClick={deplacer}>{traduire("modeles.deplacer", poids)}</button>
    </div>
  );
}
