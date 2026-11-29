// ui/Inspector.tsx — Panneau de paramètres du nœud sélectionné
import { useState, useRef, useEffect } from "react";
import { useTexteEnCours } from "./texte-en-cours";

import { useI18n, defautParametre, uniteParametre, valeurCanoniqueChoix, defautCanoniqueChoix } from "../i18n";
import { SaisieCouleurs } from "./SaisieCouleurs";
import { genreDomaine } from "./widgets-parametre";
import { TexteAvecLiens } from "./texteAvecLiens";
import { nomFiche, noticeFiche, resumeFiche } from "./libelles-fiche";
import { libelleDefaut, parametreModifie, valeurDefaut } from "./parametre-modifie";
import { estUniteMultiplicative } from "../audio/courbe";
import { decrireMeta, estMeta, trouverMeta } from "../core";

import { LecteurAudio } from "./lecteur-audio";
import type { FicheUI } from "./registre-actif";
interface Props {
  noeud: { id: string; data: Record<string, unknown> } | null;
  def: FicheUI | undefined;
  onChangerParametre: (nom: string, val: number | string) => void;
  onChargerFichier: (key: string, fichier: File) => void;
  onSupprimer: () => void;
  onReinitialiser: () => void;
  onEnregistrer?: (id: string, blob: Blob) => void;
  onEnregistrerMidi?: (id: string, fichier: File) => void;
  /**
   * Les paramètres de ce nœud qu'une courbe pilote en ce moment.
   *
   * UNE LISTE ET NON UN BOOLÉEN, parce qu'un nœud peut voir plusieurs de ses réglages bouger à la
   * fois — un vrai wah déplace sa coupure et sa résonance. Chaque port de modulation nomme sa
   * cible ; l'application ne garde que celles dont le port est effectivement branché.
   *
   * L'INSPECTEUR NE CONNAÎT PAS LE CÂBLAGE, ET N'A PAS À LE CONNAÎTRE. Il reçoit un nœud, sa fiche
   * et des callbacks : lui passer les arêtes l'obligerait à retrouver lui-même quel port est de
   * type courbe, c'est-à-dire à savoir des choses du domaine. Une liste calculée en amont suffit,
   * et garde l'inspecteur générique — c'est la règle de `ui/`.
   */
  parametresModules?: string[];
  /** Les rangs des entrées branchées : un réglage lié à une entrée vide n'est pas affiché. */
  portsBranches?: number[];
}

// Borne à la plage du paramètre et cale sur son pas. Utilisé par le champ
// numérique (au blur) ET le curseur Hz logarithmique (dont 10^x n'est jamais
// naturellement un multiple du pas).
function calerParametre(p: { plage?: [number, number]; pas?: number }, v: number): number {
  const [mn, mx] = p.plage ?? [0, 100];
  const pas = p.pas ?? 1;
  // `Math.min` AVEC L'INFINI REND CE QU'ON LUI DONNE, donc un réglage sans plafond n'a rien de
  // particulier à faire ici : c'est la borne qui est ouverte, pas le calage.
  return Math.min(mx, Math.max(mn, Math.round((v - mn) / pas) * pas + mn));
}

/**
 * Ce réglage a-t-il un plafond ?
 *
 * DÉCIDÉ PAR FABIEN sur les boucles : « je n'aime pas l'idée des boucles plafonnées à 32, nous
 * allons déroger à une règle et laisser le champ ouvert pour l'utilisateur, sans slider ». La
 * dérogation est à la règle des réglages : dès qu'une grandeur est bornée, elle se donne une
 * glissière. Une grandeur SANS borne haute ne le peut pas — une glissière est faite de deux bouts —,
 * et le champ de saisie reste seul.
 *
 * LA FORME TRANCHE, ET NON UN NOM : une plage dont le haut n'est pas un nombre fini dit qu'il n'y a
 * pas de plafond. Rien à déclarer en plus, rien à deviner.
 */
const sansPlafond = (p: { plage?: [number, number] }): boolean =>
  p.plage !== undefined && !Number.isFinite(p.plage[1]);

// Champ de saisie numérique directe. La frappe vit dans un état LOCAL : un
// clamp « live » sur un champ contrôlé rendait impossible la saisie chiffre à
// chiffre de toute valeur dont le préfixe est sous le minimum (taper « 1200 »
// dans une plage [30,1800] snapait à 30 dès le « 1 »). On ne propage en cours
// de frappe que les valeurs déjà dans la plage ; le blur borne, cale et vide
// l'état local.
function ChampNombre({ p, valeur, onChanger }: {
  p: { plage?: [number, number]; pas?: number };
  valeur: number;
  onChanger: (v: number) => void;
}) {
  const [saisie, setSaisie] = useState<string | null>(null);
  const [mn, mx] = p.plage ?? [0, 100];
  const ref = useRef<HTMLInputElement>(null);
  return (
    <input ref={ref} type="number" className="inspecteur-num"
      // SANS PLAFOND, LE CHAMP RESPIRE : c'est lui seul qui règle la valeur, la glissière ayant
      // disparu, et soixante-deux pixels ne montrent pas « 1024 ».
      style={{ width: sansPlafond(p) ? 92 : 62 }}
      min={mn} max={Number.isFinite(mx) ? mx : undefined} step={p.pas ?? 1}
      value={saisie ?? String(valeur)}
      onChange={(e) => {
        setSaisie(e.target.value);
        const v = Number(e.target.value);
        if (e.target.value !== "" && !Number.isNaN(v) && v >= mn && v <= mx) onChanger(v);
      }}
      onBlur={(e) => {
        const v = Number(e.target.value);
        setSaisie(null);
        if (e.target.value === "" || Number.isNaN(v)) return;
        onChanger(calerParametre(p, v));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          ref.current?.blur();
        }
      }} />
  );
}

/**
 * Un chemin de fichier ou de dossier, avec le sélecteur du système.
 *
 * UN CHEMIN ÉCRIT À LA MAIN EST UN CHEMIN FAUX. Une majuscule, un accent, un séparateur à l'envers,
 * un espace de trop, et le composant échoue sur un fichier qui existe pourtant. Le dialogue du
 * système rend le chemin exact, et lui seul. Le champ reste saisissable, pour un chemin relatif au
 * projet ou un collage venu d'ailleurs.
 *
 * SANS L'APPLICATION DE BUREAU, il n'y a pas de chemin à obtenir : un navigateur ne livre que le nom
 * du fichier choisi. Le bouton disparaît alors au lieu d'ouvrir un dialogue sans effet.
 */
/**
 * Un paramètre de type texte : une description, un prompt, un programme Python ou Julia.
 *
 * LE TEXTE EST TENU EN LOCAL PENDANT LA FRAPPE. Ce champ écrivait le réglage à chaque touche et
 * relisait sa valeur depuis le nœud : une correction au milieu d'un mot envoyait le curseur à la
 * fin dès la première frappe. La règle, sa raison et ses deux moitiés sont dans
 * `ui/texte-en-cours.ts`.
 */
function ChampTexteLibre({ valeur, invite, onChanger }: {
  valeur: string;
  invite?: string;
  onChanger: (v: string) => void;
}) {
  const { texte, changer, onFocus, onBlur } = useTexteEnCours(valeur, onChanger);
  return (
    <textarea
      value={texte}
      rows={2}
      placeholder={invite}
      onChange={(e) => changer(e.target.value)}
      onFocus={onFocus}
      onBlur={onBlur}
    />
  );
}

function ChampChemin({ p, valeur, titre, onChanger }: {
  p: { type?: string; extensions?: string[]; nom: string };
  valeur: string;
  titre: string;
  onChanger: (v: string) => void;
}) {
  const api = (window as any).api;
  const dossier = p.type === "dossier";
  const choisir = dossier ? api?.choisirDossier : api?.choisirFichier;
  return (
    <div style={{ display: "flex", gap: 4 }}>
      <input type="text" value={valeur} onChange={(e) => onChanger(e.target.value)} style={{ flex: 1 }} />
      {choisir && (
        <button title={titre} style={{ padding: "2px 6px", cursor: "pointer" }}
          onClick={async () => {
            const filtres = p.extensions?.length
              ? [{ name: p.nom, extensions: p.extensions }, { name: "Tous", extensions: ["*"] }]
              : undefined;
            const c = dossier ? await choisir() : await choisir({ filters: filtres, defaultPath: valeur || undefined });
            if (c) onChanger(c);
          }}>…</button>
      )}
    </div>
  );
}

/**
 * Les deux bornes d'un paramètre modulé, à la place de ce paramètre.
 *
 * DEUX CURSEURS CÔTE À CÔTE ET NON UNE PISTE À DEUX POIGNÉES, et c'est un choix assumé. Superposer
 * deux `input[type=range]` pour simuler une poignée double demande de jouer avec les événements de
 * pointeur, et l'on y perd le clavier : deux poignées au même endroit ne se distinguent plus à la
 * tabulation. Deux curseurs nommés « de » et « à » disent la même chose, se règlent au clavier, et
 * se lisent sans apprentissage.
 *
 * LES BORNES NE SE CROISENT PAS. Un minimum passé au-dessus du maximum ne rend pas une course
 * vide : il rend une course À L'ENVERS, que la courbe parcourt en descendant. C'est utilisable —
 * un filtre qui se ferme quand le son s'ouvre — et rien n'est donc empêché ; la lecture affiche
 * simplement une flèche descendante, pour qu'on sache que c'est voulu.
 *
 * ET DEUX BORNES ÉGALES ONT LEUR PROPRE SIGNE. C'est le seul réglage de cette plage qui rende la
 * courbe INERTE : elle continue d'arriver, la course qu'elle parcourt ne va nulle part, et le son
 * ne bouge pas. Relevé à l'écran avant d'être traité, il s'affichait « 0 % → 100 % » puis
 * « 0 % → 0 % » sans que rien ne distingue les deux. Une flèche promet un trajet ; un signe égal
 * dit qu'il n'y en a pas, et l'aide de la rangée explique les trois signes.
 */
function PlageModulation(
  { p, libelle, bornes, params, lang, onChanger }: {
    p: any;
    libelle: string;
    bornes: { min?: any; max?: any };
    params: Record<string, unknown>;
    lang: any;
    onChanger: (nom: string, val: number) => void;
  },
) {
  const { t } = useI18n();
  const valeur = (b?: any) => (b ? Number(params[b.nom] ?? b.defaut) : 0);
  const bas = valeur(bornes.min);
  const haut = valeur(bornes.max);
  const echelle = bornes.min ?? p;
  const [pMin, pMax] = echelle.plage ?? [0, 100];
  const unite = uniteParametre(p, lang);
  // Dans la langue de l'interface : « 0,5 Hz » en français, et non « 0.5 Hz ». Sans séparateur de
  // milliers, qu'une plage de 200 à 6000 Hz n'a pas besoin d'aérer.
  const nombre = (v: number) => v.toLocaleString(lang === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: 3, useGrouping: false });

  const curseur = (b: any, quoi: "min" | "max") => b ? (
    <div className="inspecteur-plage-borne">
      <span className="inspecteur-plage-etiquette">{quoi === "min" ? t("inspecteur.de") : t("inspecteur.a")}</span>
      <input type="range" min={pMin} max={pMax} step={b.pas ?? 1}
        aria-label={`${libelle} — ${quoi === "min" ? t("inspecteur.de") : t("inspecteur.a")}`}
        value={Number(params[b.nom] ?? b.defaut)}
        onChange={(e) => onChanger(b.nom, calerParametre(b, Number(e.target.value)))} />
    </div>
  ) : null;

  return (
    <div className="inspecteur-plage">
      <div className="inspecteur-plage-lecture">
        {nombre(bas)}{unite ? ` ${unite}` : ""} {haut > bas ? "→" : haut < bas ? "↓" : "="} {nombre(haut)}{unite ? ` ${unite}` : ""}
      </div>
      {curseur(bornes.min, "min")}
      {curseur(bornes.max, "max")}
    </div>
  );
}

/**
 * Ce que l'auteur d'un méta-composant dit du sien, et qu'il peut écrire ici.
 *
 * POURQUOI UN ÉTAT LOCAL PLUTÔT QU'UNE ÉCRITURE À CHAQUE TOUCHE. Écrire dans le méta réenregistre
 * sa fiche et rafraîchit le catalogue entier : le faire à chaque caractère ferait ce travail vingt
 * fois par mot. Le texte est donc retenu ici pendant la frappe et posé quand on quitte le champ.
 *
 * LE TEXTE SUIT LE MÉTA QUAND ON CHANGE DE NŒUD. Sans cela, le champ garderait la description du
 * méta précédent : `metaId` sert de clé au rechargement, et non le simple montage du composant.
 */
function DescriptionDeMeta({ metaId, repli }: { metaId: string; repli: string }) {
  const { t } = useI18n();
  const [texte, setTexte] = useState(() => trouverMeta(metaId)?.description ?? "");
  useEffect(() => { setTexte(trouverMeta(metaId)?.description ?? ""); }, [metaId]);
  return (
    <textarea
      className="inspecteur-resume inspecteur-description-meta"
      value={texte}
      rows={3}
      placeholder={`${repli}\n${t("meta.description.invite")}`}
      aria-label={t("meta.description.invite")}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={() => decrireMeta(metaId, texte)}
      // LA TOUCHE NE DOIT PAS ATTEINDRE LE CANEVAS. Sans cela, une espace lance l'exécution et
      // « Suppr » efface le nœud qu'on est en train de décrire.
      onKeyDown={(e) => e.stopPropagation()}
    />
  );
}

export function Inspector({ noeud, def, onChangerParametre, onChargerFichier, onSupprimer, onReinitialiser, onEnregistrer, onEnregistrerMidi, parametresModules, portsBranches }: Props) {
  const { t, lang } = useI18n();
  const [docsOuverts, setDocsOuverts] = useState<Set<string>>(new Set());
  const [noticeOuverte, setNoticeOuverte] = useState(true);
  if (!noeud || !def) {
    return <div className="inspecteur"><div className="inspecteur-vide">{t("inspecteur.vide")}</div></div>;
  }
  const params = noeud.data.parametres as Record<string, number | string>;
  const nomP = (p: any) => lang === "en" && p.nomEn ? p.nomEn : p.nom;
  // Les bornes rangees sous le parametre qu elles pilotent. Le « min » se reconnait a son nom :
  // c est la convention de toutes les fiches, et la declaration `modulationDe` dit le reste.
  const bornes = new Map<string, { min?: any; max?: any }>();
  for (const b of def.parametres as any[]) {
    if (!b.modulationDe) continue;
    const groupe = bornes.get(b.modulationDe) ?? {};
    if (/min/i.test(b.nom)) groupe.min = b; else groupe.max = b;
    bornes.set(b.modulationDe, groupe);
  }

  function toggleDoc(nom: string) {
    setDocsOuverts((prev) => {
      const n = new Set(prev);
      if (n.has(nom)) n.delete(nom);
      else n.add(nom);
      return n;
    });
  }

  return (
    <div className="inspecteur" data-noeud={noeud.id}>
      <div className="inspecteur-entete">
        <h2>{nomFiche(def, lang)}</h2>
        {/* UN MÉTA-COMPOSANT EST LE SEUL À VOIR SON RÉSUMÉ ÉDITABLE, et c'est la différence de
            nature qui le justifie : celui d'un composant du catalogue est rédigé dans sa fiche et
            tenu par le contrat de notice, tandis qu'un méta n'a que ce qu'on calcule sur lui. */}
        {estMeta(def.id)
          ? <DescriptionDeMeta metaId={def.id} repli={resumeFiche(def, lang)} />
          : <p className="inspecteur-resume">{resumeFiche(def, lang)}</p>}
      </div>

      {/* LA LIGNE DE TEMPS A QUITTÉ CE VOLET, et la raison est chiffrée. Il fait 280 pixels de large,
          dont 182 utiles, et il ne s'élargit pas : comme l'échelle faisait tenir tout le montage dans
          cette largeur, le plus petit déplacement possible au glissement valait 0,32 seconde sur une
          pièce de cinquante secondes et 1,78 seconde sur cinq minutes, là où le réglage « Début »
          accepte le centième. Le son, lui, se jouait sur le nœud : on ne pouvait pas suivre des yeux
          où l'on en était en écoutant. Elle est désormais sur le nœud, avec son lecteur et sa tête de
          lecture, et ce volet garde ce qu'il fait mieux qu'elle : la valeur exacte. */}

      {def.parametres.map((p) => {
        // Paramètres internes (ex: chemin persisté) — pas d'affichage
        if (p.hidden) return null;
        // UNE BORNE DE MODULATION NE S'AFFICHE JAMAIS SEULE. Détachée de ce qu'elle borne, elle ne
        // veut rien dire — « Modulation min » à 200 ne dit ni de quoi ni en quelle unité. Elle est
        // rendue avec le paramètre qu'elle pilote, ou pas du tout quand aucune courbe n'est
        // branchée, auquel cas elle ne sert effectivement à rien.
        if (p.modulationDe) return null;
        // Un réglage d'entrée ne s'affiche que si l'entrée est branchée.
        if (typeof p.port === "number" && !(portsBranches ?? []).includes(p.port)) return null;
        // Cacher conditionnellement certains paramètres selon la valeur d'un autre
        if (def.id === "gestion-nodes" && p.nom === "Node à exporter" && params["Action"] === "Importer") return null;
        // L'AIDE DIT CE QU'ON REGARDE, ET CELA CHANGE AVEC L'ÉTAT DE LA RANGÉE. Quand une courbe
        // est branchée, le réglage a cédé la place à ses deux bornes : son aide doit alors parler
        // de la course, non du curseur disparu. La phrase vivait dans la documentation de chaque
        // réglage, où elle finissait par « ce réglage ne sert alors plus à rien » — vrai du
        // curseur, absurde à côté des deux seuls curseurs réglables. Elle est ici, une fois, et
        // l'inspecteur choisit laquelle des deux il montre.
        const groupeBornes = bornes.get(p.nom);
        const moduleMaintenant = !!groupeBornes && (parametresModules ?? []).includes(p.nom);
        // LE PORT EST NOMMÉ, ET NON SUPPOSÉ. Dix composants du catalogue portent plusieurs entrées
        // de modulation — trois en ont trois —, et elles ne s'appellent pas « Modulation » mais
        // « Modulation coupure », « Modulation azimut », « Modulation feedback ». Une phrase qui
        // dirait « l'entrée Modulation » enverrait le lecteur vers un port qui n'existe pas sur
        // son nœud. Le port se retrouve par le réglage qu'il déclare piloter.
        const portModule = (def.entrees as any[] | undefined)?.find((e) => e.module === p.nom);
        const docFiche = lang === "en" && p.docEn ? p.docEn : p.doc;
        // CE RÉGLAGE A-T-IL CESSÉ D'AGIR, ET POURQUOI ? La question est posée au DOMAINE, qui la
        // déclare sur son paramètre ; le shell n'en sait rien et se contente de griser. Le contrat
        // de composant l'exigeait depuis toujours — « un réglage légitimement inerte porte sa raison
        // écrite à côté de lui » —, et les quatre réglages d'une piste de montage la portaient
        // derrière un bouton « ? », que personne n'ouvre en tirant une glissière qui ne fait rien.
        // ET LA RAISON S'OUVRE D'ELLE-MÊME, puisqu'elle doit se lire SANS CLIQUER : elle passe par le
        // paragraphe de documentation déjà là, dont la condition s'élargit à `inerte`. Il a son style
        // et sa place, et `atelier.css` est en dette — elle ne grossit plus. Un commentaire JSX, lui,
        // compte comme du code pour le compteur de lignes : c'est pourquoi cette note est ici.
        // UNE LISTE SE GRISE COMME UNE GLISSIÈRE depuis le 2026-11-29 : les trois réglages d'une voix
        // absente de « Composer à la SoundHelix », que la décision 3 du chantier des styles veut grisés.
        const inerte = p.inerte?.(noeud.data as Record<string, unknown>) ? ((lang === "en" && p.inerteRaisonEn ? p.inerteRaisonEn : p.inerteRaison) ?? "") : "";
        const annonce = () => t("inspecteur.modulation.annonce").replace("{__VAR_0__}", portModule ? nomP(portModule) : t("inspecteur.modulation.port"));
        const docP = groupeBornes
          ? [docFiche, moduleMaintenant ? t("inspecteur.modulation.aide") : annonce()]
            .filter(Boolean).join(" ")
          : docFiche;
        const defautP = defautParametre(p, lang);
        const isOpen = docsOuverts.has(p.nom);
        // Une valeur réglée ne se distinguait pas d'une valeur par défaut : devant un
        // nœud à vingt paramètres, rien ne disait lesquels avaient été touchés. Le nom
        // passe en gras et un point s'allume, dont l'infobulle rappelle le défaut.
        const modifie = parametreModifie(p, params, lang);
        // UN TRAIT ENTRE DEUX ENTRÉES. Un montage à six pistes branchées aligne vingt-quatre
        // réglages, quatre par piste, tous nommés pareil à un chiffre près : sans séparation, on
        // règle le fondu de la piste 3 en croyant tenir celui de la piste 2. Le trait paraît au
        // premier réglage de chaque entrée, et jamais avant le premier.
        const premierDeSonPort = typeof p.port === "number"
          && def.parametres.findIndex((q) => q.port === p.port && !q.hidden && !q.modulationDe) === def.parametres.indexOf(p);
        return (
        <div key={p.nom} className={`inspecteur-param${modifie ? " inspecteur-param-modifie" : ""}${premierDeSonPort ? " inspecteur-param-debut-port" : ""}`}>
          <div className="inspecteur-param-ligne">
            <label>{nomP(p)}</label>
            {modifie && (
              // Le point est aussi le bouton qui défait : là où l'on remarque qu'une
              // valeur a changé est exactement là où l'on veut la remettre.
              <button className="inspecteur-puce-modifie"
                title={`${t("inspecteur.modifie")} — ${t("inspecteur.remettre")} ${libelleDefaut(p, lang)}`}
                aria-label={`${t("inspecteur.remettre")} ${libelleDefaut(p, lang)}`}
                onClick={() => onChangerParametre(p.nom, valeurDefaut(p, lang))} />
            )}
            {docP && <button className="inspecteur-doc-btn" onClick={() => toggleDoc(p.nom)}>?</button>}
          </div>
          {(isOpen || inerte) && (inerte || docP) && <p className="inspecteur-param-doc"><TexteAvecLiens texte={inerte || docP || ""} /></p>}
          {p.type === "choix" && p.options ? (
            (() => {
              const defautCanonique = defautCanoniqueChoix(p);
              const raw = String(params[p.nom] ?? defautCanonique);
              const candidat = String(valeurCanoniqueChoix(p, raw));
              const hasIds = p.optionIds && p.optionIds.length > 0;
              const valeur = hasIds
                ? (p.optionIds!.includes(candidat) ? candidat : String(defautCanonique))
                : candidat;
              const optionValue = (i: number) => p.optionIds?.[i] ?? (p.options ?? [])[i];
              return (
                <select value={valeur} onChange={(e) => onChangerParametre(p.nom, e.target.value)} style={inerte ? { opacity: 0.4, pointerEvents: "none" } : undefined}>
                  {p.options.map((o, i) => {
                    const id = optionValue(i);
                    const label = lang === "en" && p.optionsEn?.[i] ? p.optionsEn[i] : o;
                    return <option key={id} value={id}>{label}</option>;
                  })}
                </select>
              );
            })()
          ) : genreDomaine(p.type) ? (
            // UN GENRE DÉCLARÉ PAR LE DOMAINE, et l'inspecteur n'a pas à savoir lequel. Il portait
            // ici une branche nommant `"sf2instrument"` et le composant qui le rend : du domaine
            // audio dans le shell générique. La case à cocher du cœur passe aussi par là.
            genreDomaine(p.type)!.rendre({
              valeur: params[p.nom], defaut: defautP, libelle: nomP(p),
              onChanger: (v) => onChangerParametre(p.nom, v),
            })
          ) : p.type === "texte" ? (
            <ChampTexteLibre
              valeur={String(params[p.nom] ?? defautP)}
              invite={lang === "en" && p.placeholderEn ? p.placeholderEn : p.placeholder}
              onChanger={(v) => onChangerParametre(p.nom, v)}
            />
          ) : p.type === "fichier" || p.type === "dossier" ? (
            <ChampChemin p={p} valeur={String(params[p.nom] ?? defautP)} titre={t("btn.parcourir")}
              onChanger={(v) => onChangerParametre(p.nom, v)} />
          ) : p.type === "couleurs" ? (
            <SaisieCouleurs valeur={String(params[p.nom] ?? defautP)} onChange={(v) => onChangerParametre(p.nom, v)} />
          ) : moduleMaintenant ? (
            // LE PARAMÈTRE PILOTÉ DEVIENT SA PROPRE PLAGE. Son curseur d'origine ne commande plus
            // rien — la courbe a pris la main —, et l'afficher comme un réglage vivant était le
            // mensonge de l'inspecteur. À sa place, et dans ses unités, les deux bornes que la
            // courbe parcourt réellement.
            <PlageModulation p={p} libelle={nomP(p)} bornes={groupeBornes!} params={params} lang={lang}
              onChanger={onChangerParametre} />
          ) : (
            // LA GLISSIÈRE EST GRISÉE ET NE RÉPOND PLUS quand le réglage a cessé d'agir. Le style
            // est posé ici plutôt que dans la feuille, et c'est la norme de taille qui l'a décidé :
            // `atelier.css` est en dette, elle ne grossit plus. `pointerEvents` compte autant que
            // l'opacité : une glissière éteinte qui accepte encore une valeur écrit un nombre que
            // personne ne lira, ce qui est le défaut qu'on vient de passer quatre relevés à trouver.
            <div className="inspecteur-range" style={inerte ? { opacity: 0.4, pointerEvents: "none" } : undefined}>
              {sansPlafond(p) ? null : estUniteMultiplicative(p.unite) ? (
                <input type="range"
                  min={Math.log10(Math.max(1, (p.plage ?? [0,100])[0]))}
                  max={Math.log10((p.plage ?? [0,100])[1])}
                  step={p.pas ? p.pas / 1000 : 0.01}
                  value={Math.log10(Math.max(1, Number(params[p.nom] ?? defautP)))}
                  onChange={(e) => onChangerParametre(p.nom, calerParametre(p, Math.pow(10, Number(e.target.value))))} />
              ) : (
                <input type="range" min={(p.plage ?? [0,100])[0]} max={(p.plage ?? [0,100])[1]} step={p.pas ?? 1}
                  value={Number(params[p.nom] ?? defautP)} onChange={(e) => onChangerParametre(p.nom, Number(e.target.value))} />
              )}
              {/* Saisie numérique directe : permet une valeur exacte (ex. 0, 3.0 s)
                  que le curseur seul rend difficile à atteindre sur une large plage. */}
              <ChampNombre p={p} valeur={Number(params[p.nom] ?? defautP)}
                onChanger={(v) => onChangerParametre(p.nom, v)} />
              {p.unite ? <span className="inspecteur-unite">{uniteParametre(p, lang)}</span> : null}
            </div>
          )}
        </div>
        );
      })}

      {/* Enregistreur / entrée micro : bouton d'enregistrement dans l'inspecteur */}
      {def.id === "enregistreur-audio" ? (
        <EnregistreurInspecteur noeud={noeud} onEnregistrer={onEnregistrer} onChangerParametre={onChangerParametre} />
      ) : null}

      {def.id === "capture-systeme-audio" ? (
        <CaptureSystemeInspecteur noeud={noeud} onEnregistrer={onEnregistrer} />
      ) : null}

      {def.id === "capture-midi" ? (
        <CaptureMidiInspecteur noeud={noeud} onEnregistrerMidi={onEnregistrerMidi} onChangerParametre={onChangerParametre} />
      ) : null}

      {/* Sampler MIDI : chargement de l'échantillon audio */}
      {def.id === "sampler-midi" ? (
        <div className="inspecteur-param">
          <div className="inspecteur-param-ligne"><label>{t("inspecteur.echantillon")}</label></div>
          <label className="attic-node-fichier-btn" style={{ cursor: "pointer", display: "inline-flex" }}>
            {noeud.data.audioNom ? `🎵 ${String(noeud.data.audioNom)}` : t("btn.chargerEchantillon")}
            <input type="file" accept=".wav,.mp3,.ogg,.flac,.m4a" hidden onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onChargerFichier("audioFichier", f);
              e.target.value = "";
            }} />
          </label>
        </div>
      ) : null}

      {/* LA NOTICE EST EN BAS, et les paramètres en haut : on ouvre l'inspecteur pour RÉGLER, et
          la lecture vient ensuite. Un texte de quinze lignes placé avant les curseurs obligeait
          à le dépasser à chaque retour sur le nœud. */}
      {def.notice && (
        <div className="inspecteur-notice-bloc">
          <button className="inspecteur-notice-toggle" onClick={() => setNoticeOuverte((v) => !v)}>
            <span>ⓘ {noticeOuverte ? t("inspecteur.savoirMoins") : t("inspecteur.savoirPlus")}</span>
            <span className="chevron">{noticeOuverte ? "▴" : "▾"}</span>
          </button>
          {noticeOuverte && (
            <p className="inspecteur-notice"><TexteAvecLiens texte={noticeFiche(def, lang)} /></p>
          )}
        </div>
      )}

      <div className="inspecteur-actions">
        <button onClick={onReinitialiser} title={t("btn.reinitialiser")}>↺</button>
        <button className="danger" onClick={onSupprimer} title={t("btn.supprimer")}>×</button>
      </div>
    </div>
  );
}

function EnregistreurInspecteur({ noeud, onEnregistrer, onChangerParametre }: { noeud: { id: string; data: Record<string, unknown> }; onEnregistrer?: (id: string, blob: Blob) => void; onChangerParametre?: (nom: string, val: number | string) => void }) {
  const { t } = useI18n();
  const [enRegistrant, setEnRegistrant] = useState(false);
  const [duree, setDuree] = useState(0);
  const [peripheriques, setPeripheriques] = useState<MediaDeviceInfo[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const params = noeud.data.parametres as Record<string, string | number> | undefined;

  useEffect(() => {
    // Demander la permission d'abord, puis lister les périphériques
    // (les labels ne sont disponibles qu'après autorisation)
    navigator.mediaDevices?.getUserMedia({ audio: true }).then((stream) => {
      stream.getTracks().forEach((t) => t.stop());
      return navigator.mediaDevices?.enumerateDevices();
    }).then((d) => {
      if (d) setPeripheriques(d.filter((x) => x.kind === "audioinput"));
    }).catch(() => {
      // Permission refusée : lister quand même (labels vides)
      navigator.mediaDevices?.enumerateDevices().then((d) => {
        if (d) setPeripheriques(d.filter((x) => x.kind === "audioinput"));
      });
    });
  }, []);

  const demarrer = async () => {
    const deviceId = params?.["Périphérique"] as string | undefined;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
    const mr = new MediaRecorder(stream);
    mediaRecorderRef.current = mr;
    const morceaux: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size > 0) morceaux.push(e.data); };
    mr.onstop = () => {
      const blob = new Blob(morceaux, { type: "audio/webm" });
      onEnregistrer?.(noeud.id, blob);
      stream.getTracks().forEach((tk) => tk.stop());
      setEnRegistrant(false);
    };
    mr.start();
    setEnRegistrant(true);
    setDuree(0);
    timerRef.current = setInterval(() => setDuree((d) => d + 1), 1000);
  };

  const arreter = () => {
    mediaRecorderRef.current?.stop();
    if (timerRef.current) clearInterval(timerRef.current);
  };

  const enregistrementUrl = noeud.data.enregistrementUrl as string | undefined;

  return (
    <div className="inspecteur-param">
      <div className="inspecteur-param-ligne"><label>{t("btn.record")}</label></div>
      {!enRegistrant && <button className="attic-node-btn-record" onClick={demarrer}>● {t("btn.record")}</button>}
      {enRegistrant && (
        <>
          <div className="attic-node-rec-indicator"><span className="attic-node-rec-pulse" /> {duree}s</div>
          <button className="attic-node-btn-stop" onClick={arreter}>■ {t("btn.stop")}</button>
        </>
      )}
      {enregistrementUrl && !enRegistrant && (
        <>
          <LecteurAudio src={enregistrementUrl} className="attic-node-audio" style={{ marginTop: 8 }} />
          <button className="attic-node-btn-record" onClick={demarrer} style={{ marginTop: 4 }}>● {t("btn.rerecord")}</button>
        </>
      )}
      {peripheriques.length > 0 && !enRegistrant && (
        <div style={{ marginTop: 8 }}>
          <div className="inspecteur-param-ligne"><label>{t("btn.device")}</label></div>
          <select className="attic-node-select" value={String(params?.["Périphérique"] ?? "")}
            onChange={(e) => onChangerParametre?.("Périphérique", e.target.value)}>
            {peripheriques.map((p) => <option key={p.deviceId} value={p.deviceId}>{p.label || p.deviceId.slice(0, 8)}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

function CaptureSystemeInspecteur({ noeud, onEnregistrer }: { noeud: { id: string; data: Record<string, unknown> }; onEnregistrer?: (id: string, blob: Blob) => void }) {
  const { t } = useI18n();
  const [enRegistrant, setEnRegistrant] = useState(false);
  const [duree, setDuree] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const demarrer = async () => {
    try {
      const api = (window as any).api;
      // En Electron : utiliser desktopCapturer via IPC
      if (api?.captureSources) {
        const sources = await api.captureSources();
        if (!sources || sources.length === 0) {
          alert(t("msg.captureAucuneSource"));
          return;
        }
        // Utiliser getDisplayMedia avec l'ID de la première source (écran)
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            mandatory: {
              chromeMediaSource: "desktop",
            },
          } as any,
          video: {
            mandatory: {
              chromeMediaSource: "desktop",
              chromeMediaSourceId: sources[0].id,
              minWidth: 1, maxWidth: 1, minHeight: 1, maxHeight: 1,
            },
          } as any,
        });
        stream.getVideoTracks().forEach((t) => t.stop());
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length === 0) {
          alert(t("msg.captureAucunFlux"));
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const audioStream = new MediaStream(audioTracks);
        const mr = new MediaRecorder(audioStream);
        mediaRecorderRef.current = mr;
        const morceaux: Blob[] = [];
        mr.ondataavailable = (e) => { if (e.data.size > 0) morceaux.push(e.data); };
        mr.onstop = () => {
          const blob = new Blob(morceaux, { type: "audio/webm" });
          onEnregistrer?.(noeud.id, blob);
          audioStream.getTracks().forEach((t) => t.stop());
          setEnRegistrant(false);
        };
        mr.start();
        setEnRegistrant(true);
        setDuree(0);
        timerRef.current = setInterval(() => setDuree((d) => d + 1), 1000);
        return;
      }
      // Mode navigateur : getDisplayMedia standard
      const stream = await navigator.mediaDevices.getDisplayMedia({
        audio: true,
        video: true,
      });
      stream.getVideoTracks().forEach((t) => t.stop());
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
          alert(t("msg.captureSelectionnerAudio"));
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const audioStream = new MediaStream(audioTracks);
      const mr = new MediaRecorder(audioStream);
      mediaRecorderRef.current = mr;
      const morceaux: Blob[] = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) morceaux.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(morceaux, { type: "audio/webm" });
        onEnregistrer?.(noeud.id, blob);
        audioStream.getTracks().forEach((t) => t.stop());
        setEnRegistrant(false);
      };
      mr.start();
      setEnRegistrant(true);
      setDuree(0);
      timerRef.current = setInterval(() => setDuree((d) => d + 1), 1000);
    } catch {
      alert(t("msg.captureAnnulee"));
    }
  };

  const arreter = () => {
    mediaRecorderRef.current?.stop();
    if (timerRef.current) clearInterval(timerRef.current);
  };

  const enregistrementUrl = noeud.data.enregistrementUrl as string | undefined;

  return (
    <div className="inspecteur-param">
      <div className="inspecteur-param-ligne"><label>{t("btn.record")}</label></div>
      {!enRegistrant && <button className="attic-node-btn-record" onClick={demarrer}>● {t("btn.record")}</button>}
      {enRegistrant && (
        <>
          <div className="attic-node-rec-indicator"><span className="attic-node-rec-pulse" /> {duree}s</div>
          <button className="attic-node-btn-stop" onClick={arreter}>■ {t("btn.stop")}</button>
        </>
      )}
      {enregistrementUrl && !enRegistrant && (
        <>
          <LecteurAudio src={enregistrementUrl} className="attic-node-audio" style={{ marginTop: 8 }} />
          <button className="attic-node-btn-record" onClick={demarrer} style={{ marginTop: 4 }}>● {t("btn.rerecord")}</button>
        </>
      )}
    </div>
  );
}

// Capture d'une performance MIDI matérielle (Web MIDI API). Même patron que
// EnregistreurInspecteur (bouton Enregistrer/Arrêter + sélecteur de
// périphérique) mais aucun flux audio ici : on bufferise des paires
// note-on/note-off horodatées et on les convertit en fichier .mid à l'arrêt.
function CaptureMidiInspecteur({ noeud, onEnregistrerMidi, onChangerParametre }: { noeud: { id: string; data: Record<string, unknown> }; onEnregistrerMidi?: (id: string, fichier: File) => void; onChangerParametre?: (nom: string, val: number | string) => void }) {
  const { t } = useI18n();
  const [enRegistrant, setEnRegistrant] = useState(false);
  const [duree, setDuree] = useState(0);
  const [nbNotes, setNbNotes] = useState(0);
  const [peripheriques, setPeripheriques] = useState<{ id: string; nom: string }[]>([]);
  const [erreurAcces, setErreurAcces] = useState(false);
  const accesRef = useRef<any>(null);
  const entreeActiveRef = useRef<any>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const debutMsRef = useRef(0);
  const notesOuvertesRef = useRef<Map<number, { debut: number; velocite: number }>>(new Map());
  const notesCaptureesRef = useRef<{ note: number; velocite: number; debut: number; fin: number }[]>([]);
  const params = noeud.data.parametres as Record<string, string | number> | undefined;

  useEffect(() => {
    const nav = navigator as any;
    if (!nav.requestMIDIAccess) { setErreurAcces(true); return; }
    nav.requestMIDIAccess().then((acces: any) => {
      accesRef.current = acces;
      const liste: { id: string; nom: string }[] = [];
      acces.inputs.forEach((entree: any) => liste.push({ id: entree.id, nom: entree.name || entree.id }));
      setPeripheriques(liste);
      // La liste des périphériques peut changer après montage (branchement à chaud).
      acces.onstatechange = () => {
        const maj: { id: string; nom: string }[] = [];
        acces.inputs.forEach((entree: any) => maj.push({ id: entree.id, nom: entree.name || entree.id }));
        setPeripheriques(maj);
      };
    }).catch(() => setErreurAcces(true));
    return () => { if (accesRef.current) accesRef.current.onstatechange = null; };
  }, []);

  const tempsEcoule = () => (performance.now() - debutMsRef.current) / 1000;

  const onMessageMidi = (e: any) => {
    const [status, note, vel] = e.data as Uint8Array;
    const type = status & 0xf0;
    if (type === 0x90 && vel > 0) {
      notesOuvertesRef.current.set(note, { debut: tempsEcoule(), velocite: vel });
    } else if (type === 0x80 || (type === 0x90 && vel === 0)) {
      const ouverte = notesOuvertesRef.current.get(note);
      if (ouverte) {
        notesCaptureesRef.current.push({ note, velocite: ouverte.velocite, debut: ouverte.debut, fin: tempsEcoule() });
        notesOuvertesRef.current.delete(note);
        setNbNotes((n) => n + 1);
      }
    }
  };

  const demarrer = () => {
    const acces = accesRef.current;
    if (!acces) return;
    const idChoisi = params?.["Périphérique"] as string | undefined;
    let entree: any = idChoisi ? acces.inputs.get(idChoisi) : undefined;
    if (!entree) entree = acces.inputs.values().next().value; // repli : le premier périphérique
    if (!entree) { alert(t("msg.aucunPeripheriqueMidi")); return; }
    entreeActiveRef.current = entree;
    entree.onmidimessage = onMessageMidi;
    notesOuvertesRef.current = new Map();
    notesCaptureesRef.current = [];
    debutMsRef.current = performance.now();
    setNbNotes(0);
    setDuree(0);
    setEnRegistrant(true);
    timerRef.current = setInterval(() => setDuree((d) => d + 1), 1000);
  };

  const arreter = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    const entree = entreeActiveRef.current;
    if (entree) entree.onmidimessage = null;
    // Notes encore enfoncées à l'arrêt : les clore au temps courant plutôt
    // que de les perdre.
    const fin = tempsEcoule();
    for (const [note, o] of notesOuvertesRef.current) {
      notesCaptureesRef.current.push({ note, velocite: o.velocite, debut: o.debut, fin });
    }
    notesOuvertesRef.current = new Map();
    setEnRegistrant(false);
    const notes = notesCaptureesRef.current;
    if (notes.length === 0) return;
    // LA PRISE COMMENCE À LA PREMIÈRE TOUCHE, et non à la pression du bouton : l'attente entre les
    // deux n'est pas de la musique. L'écriture garde désormais le temps des notes (2026-11-21) ; ce
    // recalage, qu'elle faisait pour tous, se dit donc ici, le seul appelant qui le veuille.
    const { notesVersFichierMidi, recalerSurPremiereNote } = await import("../audio");
    const fichier = notesVersFichierMidi(recalerSurPremiereNote(notes), 120, 0);
    onEnregistrerMidi?.(noeud.id, fichier);
  };

  const midiNom = noeud.data.midiNom as string | undefined;

  return (
    <div className="inspecteur-param">
      <div className="inspecteur-param-ligne"><label>{t("btn.record")}</label></div>
      {erreurAcces && <p className="inspecteur-param-doc">{t("msg.midiIndisponible")}</p>}
      {!erreurAcces && !enRegistrant && (
        <button className="attic-node-btn-record" onClick={demarrer} disabled={peripheriques.length === 0}>● {t("btn.record")}</button>
      )}
      {enRegistrant && (
        <>
          <div className="attic-node-rec-indicator"><span className="attic-node-rec-pulse" /> {duree}s · {nbNotes} {t("btn.notes")}</div>
          <button className="attic-node-btn-stop" onClick={arreter}>■ {t("btn.stop")}</button>
        </>
      )}
      {midiNom && !enRegistrant && (
        <>
          <div className="attic-node-fichier-nom" style={{ marginTop: 8 }}>🎹 {midiNom}</div>
          <button className="attic-node-btn-record" onClick={demarrer} style={{ marginTop: 4 }} disabled={peripheriques.length === 0}>● {t("btn.rerecord")}</button>
        </>
      )}
      {peripheriques.length > 0 && !enRegistrant && (
        <div style={{ marginTop: 8 }}>
          <div className="inspecteur-param-ligne"><label>{t("btn.device")}</label></div>
          <select className="attic-node-select" value={String(params?.["Périphérique"] ?? "")}
            onChange={(e) => onChangerParametre?.("Périphérique", e.target.value)}>
            {peripheriques.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
          </select>
        </div>
      )}
      {!erreurAcces && peripheriques.length === 0 && !enRegistrant && (
        <p className="inspecteur-param-doc">{t("msg.aucunPeripheriqueMidi")}</p>
      )}
    </div>
  );
}
