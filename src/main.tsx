// CET IMPORT EST LE PREMIER, ET L'ORDRE EST LA CONDITION DE DÉMARRAGE. Il branche le domaine sur le
// shell, et lance le chargement du catalogue. Le registre, les vues et les services doivent avoir
// été déposés avant que le moindre module les réclame. Les imports étant évalués dans l'ordre du
// source, celui-ci passe en tête. `src/docs/composition.test.ts` le tient, un commentaire ne
// survivant pas au premier trieur d'imports.
import { domainePret } from "./composition";
// LE JOURNAL DE PASSE S'ARME AVANT L'APPLICATION, pour relever aussi ce qu'elle écrit en se
// chargeant. Sans la globale d'une spec, il ne s'abonne à rien. Voir `ui/journal-de-passe.ts`.
import "./ui/journal-de-passe";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "./i18n";
import { ErreurBoundary } from "./ui/ErreurBoundary";
import { FrontiereLocale } from "./ui/FrontiereLocale";
import { MARQUE_FRONTIERE } from "./ui/marque-frontiere";
import { oublierLesAvis, poserLeFilet } from "./ui/rejets-non-tenus";
import { direLesPartagesRefuses } from "./ui/partages-refuses";
import { AvisDesRejets } from "./ui/AvisDesRejets";
import { BoiteAttic } from "./ui/BoiteAttic";
import App from "./ui/App";
import { chargerLeBudget } from "./ui/budget-memoire";
import { demarrerAtelier } from "./ui/demarrage-atelier";
import { reprendreLaCopie, tenirLaCopie } from "./ui/copie-du-stockage";

import { enMo } from "./core/octets";

// La boîte tombée se dit par-dessus l'atelier, sans le décaler : elle est posée avant lui.
const REPLI_DE_LA_BOITE = { position: "fixed", top: 12, left: "50%", transform: "translateX(-50%)", zIndex: 100000 } as const;

// UNE PROMESSE REJETÉE QUE PERSONNE N'ATTEND SE DIT (D29-C) : un avis à l'écran, une erreur au
// journal. Posé avant tout le reste, pour tenir aussi ce qui rejette pendant le chargement. Voir
// `ui/rejets-non-tenus.ts`.
poserLeFilet();
// UN DOSSIER RÉSEAU QUE LE PRINCIPAL N'A PAS JOINT se dit de même (D18-A), avant que l'atelier ne relise
// les fichiers de la séance reprise. Voir `ui/partages-refuses.ts`.
direLesPartagesRefuses();
// Demande le stockage persistant : empêche l'éviction (sous pression disque) du
// cache de modèles IA — les fichiers HuggingFace stockés en Cache Storage. Ainsi
// un modèle n'est téléchargé qu'une fois ; les runs suivants relisent le disque.
// En Electron, la permission est généralement accordée sans invite utilisateur.
if (navigator.storage?.persist) {
  navigator.storage.persist()
    .then(async (accorde) => {
      // Diagnostic complet : « accordé » au sens de la requête, état réellement
      // persisté, et poids du cache — pour savoir, à la prochaine perte de
      // modèles, si c'est une éviction de quota (cf. main.cjs, permission
      // persistent-storage) ou autre chose.
      const persiste = await navigator.storage.persisted?.().catch(() => undefined);
      const est = await navigator.storage.estimate?.().catch(() => undefined);
      const mo = (n?: number) => n == null ? "?" : `${Math.round(enMo(n))} Mo`;
      console.log(`[attic] Stockage persistant : ${accorde ? "accordé" : "refusé"} (persisted=${persiste}) — usage ${mo(est?.usage)} / quota ${mo(est?.quota)}`);
    })
    .catch(() => { /* API indisponible : on ignore, le cache reste best-effort */ });
}

// LE BUDGET MÉMOIRE DE `config.json` (pièce C2), demandé une fois : jusqu'à sa réponse, les seuils
// d'avant valent. Il n'échoue pas : sans pont, aucun budget. Voir `ui/budget-memoire.ts`.
void chargerLeBudget();

// L'ATELIER NE DÉMARRE ET NE SE PEINT QU'UNE FOIS LE CATALOGUE CHARGÉ : le démarrage relit les
// méta-composants contre le registre, et la palette le montre dès la première image. Un catalogue
// qui ne se charge pas laisse la page vide, comme le faisait un plugin qui levait à l'import quand le
// catalogue s'importait d'un bloc ; la cause est dite dans la console, sous la marque qui en fait une
// erreur du journal d'Attic (D11-B, `ui/marque-frontiere.ts`).
//
// ET QU'UN STOCKAGE REVENU VIDE AIT REPRIS SA COPIE (D79-A), avant que le démarrage ou une fenêtre ne le
// lise. La copie ne se tient qu'ensuite : elle ne relève jamais un stockage d'avant sa reprise.
Promise.all([domainePret, reprendreLaCopie()]).then(([, copieDu]) => {
  demarrerAtelier(copieDu);
  tenirLaCopie();
  createRoot(document.getElementById("root")!).render(
    <StrictMode><I18nProvider>
      {/* La boîte d'Attic (D41-A) en tête : montée avant l'atelier, elle reçoit ce qu'il dit au
          démarrage, et elle reste hors de la frontière globale, lisible quand il est tombé. */}
      <FrontiereLocale lieu="frontiere.boite" forme="panneau" style={REPLI_DE_LA_BOITE}><BoiteAttic /></FrontiereLocale>
      <ErreurBoundary><App /></ErreurBoundary>
      {/* Hors de la frontière globale : les avis restent lisibles quand l'atelier est tombé. */}
      <FrontiereLocale lieu="frontiere.avisRejets" forme="panneau" fermer={oublierLesAvis}><AvisDesRejets /></FrontiereLocale>
    </I18nProvider></StrictMode>
  );
}).catch((e) => console.error(`${MARQUE_FRONTIERE} Le catalogue n'a pas pu se charger :`, e));
