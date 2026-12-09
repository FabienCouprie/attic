// plugins/verovio-lecture.ts — Ce que les graveurs par Verovio partagent : lire une notation et ses
// refus, graver chaque air et rendre toutes ses pages, ou la page voulue.
//
// SORTI DE `plugins/verovio.ts` le 2026-11-23, sans rien y changer, quand « Partition guitare » est
// venue prendre les mêmes entrées que « Partition gravée ». Deux nœuds qui lisent le même texte doivent
// le lire de la même manière : reconnaître le même format, refuser les mêmes fautes ABC avec les mêmes
// messages, graver les mêmes airs. Une seconde copie de cette lecture aurait divergé sans que rien ne
// le dise.
//
// Le moteur se charge par `verovio-outil.ts`, le chemin que « Lire une partition » prend aussi, et où
// sont écrites les deux précautions : un module neuf à chaque gravure, et le Humdrum dans le sien.

import { langueCourante, traduire } from "../i18n";
import { detecterFormat, pageDemandee, racineXml, type FormatNotation } from "../audio/verovio";
import { decouperMorceaux, lireMorceau } from "../audio/abc";
import { refusAbc } from "../audio/abc-fautes";
import { abcPourGravure, refusTournures } from "../audio/abc-gravure";
import { outilVerovio } from "./verovio-outil";
import { assemblerPages } from "./pages-svg";
import { lecteurDe, reglagePartage, type ContexteQuiDeclare } from "./fiche";

const en = () => langueCourante() === "en";

/** Un toolkit neuf, sur le module qui lit Humdrum quand `humdrum` est vrai. */
export const outil = (humdrum: boolean): Promise<any> => outilVerovio(humdrum);

/** Une notation lue : son format, ses airs, et le nom de chacun dans un message. */
export type Lecture = { format: FormatNotation; airs: string[]; nomAir: (i: number) => string };

/**
 * Le format, les airs, ou le refus nommé.
 *
 * CE QUE LE LECTEUR ABC D'ATTIC REFUSE, LE GRAVEUR LE REFUSE, avec les mêmes fautes nommées. Revue des
 * notations en texte, 2026-11-22 : Verovio gravait en vert une durée nulle, un accord jamais refermé ou
 * une liaison entre deux hauteurs, et tombait sur « divide by zero » pour un silence de durée nulle.
 * Chaque air du texte est lu, puisque chacun est gravé.
 *
 * CHAQUE AIR SE GRAVE SEUL, AVEC SON TITRE, quand le texte en porte plusieurs. Décision de Fabien du
 * 2026-11-22, « Engrave all, titled » : Verovio les gravait à la suite, et n'écrivait que le titre du
 * premier. Les airs sont ceux que découpe le lecteur ABC, qui écarte aussi ce qui précède le premier X:
 * et les clôtures de code d'un modèle de langue.
 */
export function lireNotation(texte: string, impose: string): Lecture | { refus: string } {
  const format: FormatNotation | null = impose === "auto" ? detecterFormat(texte) : (impose as FormatNotation);
  if (!format) {
    const racine = texte.trim().startsWith("<") ? racineXml(texte) : null;
    return { refus: racine ? traduire("msg.verovio.xml_inconnu_var_0", racine) : en()
      ? "Notation not recognised: expected ABC (X:, K:), MusicXML, MEI or Humdrum."
      : "Notation non reconnue : attendu ABC (X:, K:), MusicXML, MEI ou Humdrum." };
  }
  const airs = format === "abc" ? decouperMorceaux(texte) : [texte];
  if (airs.length === 0) return { refus: traduire("msg.abc.aucun_morceau") };
  const nomAir = (i: number) => traduire("msg.abc.partition_var_0", airs.length > 1 ? `ABC ${i + 1}` : "ABC");
  if (format === "abc") {
    for (const [i, air] of airs.entries()) {
      // Puis ce que Verovio ne sait pas dessiner du tout. Décision de Fabien du 2026-11-22, « Refuse
      // them, named » : les voix, les fins alternatives, un changement de tonalité, une liaison
      // dans un accord, un n-olet que son chiffre seul ferait mal lire.
      const refus = refusAbc(lireMorceau(air, i + 1), nomAir(i), "msg.abc.refusee_gravure_var_0_var_1") ?? refusTournures(air, nomAir(i));
      if (refus) return { refus };
    }
  }
  return { format, airs, nomAir };
}

/** Le texte que Verovio reçoit pour un air : un ABC est réécrit là où il lit faux une écriture juste. */
export const texteAGraver = (lecture: Lecture, i: number) =>
  lecture.format === "abc" ? abcPourGravure(lecture.airs[i]) : lecture.airs[i];

/** Le refus d'un texte que le graveur ne charge pas. */
export function refusDuGraveur(lecture: Lecture, i: number): string {
  const quoi = lecture.format === "abc" ? lecture.nomAir(i) : lecture.format.toUpperCase();
  return en() ? `${quoi} refused by the engraver: check the notation.` : `${quoi} refusé par le graveur : vérifiez la notation.`;
}

/**
 * Le refus d'un texte dont le moteur n'a rien lu (`rienDeLu`, dans `audio/verovio.ts`), qui nomme le
 * format sous lequel il a été lu. Il se juge sur la PREMIÈRE lecture, celle du texte, et non sur le
 * MEI que le piano et la guitare réécrivent ensuite.
 */
export function refusRienDeLu(lecture: Lecture): string {
  const nom = nomDuFormat(lecture.format);
  return en() ? `Nothing was read as ${nom}: check the notation and the « Format » setting.`
    : `Rien n'a été lu en ${nom} : vérifiez la notation et le réglage « Format ».`;
}

/**
 * La gravure rendue : son SVG, et le nombre de pages de tous les airs. Quand une seule page est rendue,
 * l'air d'où elle vient et son rang parmi toutes ; quand toutes le sont, `air` et `page` sont nuls.
 */
export type PageGravee = { svg: string; air: number | null; page: number | null; total: number };

const vide = () => ({ refus: en() ? "Empty engraving." : "Gravure vide." });

/** Les deux réglages qui disent ce qui est rendu, écrits une fois pour les trois graveurs. */
export const REGLAGES_PAGES = [
  reglagePartage({ nom: "Pages", nomEn: "Pages", type: "choix" as const,
    options: ["Toutes", "Une seule"], optionsEn: ["All", "Only one"], optionIds: ["toutes", "une"], defaut: "Toutes", defautEn: "All",
    doc: "« Toutes » rend toutes les pages, l'une sous l'autre dans un seul SVG. « Une seule » ne rend que la page que donne « Page ».",
    docEn: "« All » renders every page, one below the other in a single SVG. « Only one » renders only the page given by « Page »." }),
  reglagePartage({ nom: "Page", nomEn: "Page", type: "nombre" as const, plage: [1, 200], pas: 1, defaut: 1,
    doc: "La page rendue quand « Pages » vaut « Une seule ». Au-delà de la dernière, c'est la dernière qui est rendue. Sans effet sous « Toutes », qui les rend toutes.",
    docEn: "The page rendered when « Pages » is « Only one ». Beyond the last one, the last one is rendered. No effect under « All », which renders them all." }),
];

/**
 * Ce que demandent « Pages » et « Page » : toutes les pages, ou le rang d'une seule.
 *
 * « TOUTES » EST LE DÉFAUT, ET UN GRAPHE ENREGISTRÉ S'Y OUVRE. Décision de Fabien du 2026-12-09 : un
 * graphe enregistré porte « Page » à 1, écrit à la pose du nœud, et n'a pas « Pages » ; il rend donc
 * toutes les pages sans qu'on y touche, et un graphe réglé sur une page la retrouve en passant à
 * « Une seule ».
 */
export function pageVoulue<N extends string>(ctx: ContexteQuiDeclare<N, "Pages" | "Page">): number | "toutes" {
  const lu = lecteurDe<"Pages" | "Page">(ctx);
  return String(lu.paramTexte("Pages", "toutes")) === "une" ? lu.paramNombre("Page", 1) : "toutes";
}

/**
 * Grave chaque air, et rend toutes les pages ou la page voulue.
 *
 * `charger` reçoit le rang de l'air et rend le toolkit chargé, ou le refus nommé : c'est là qu'un
 * graveur dit ce qu'il donne à Verovio. Chaque toolkit est détruit après usage.
 *
 * TOUTES LES PAGES, l'une sous l'autre dans un seul SVG (`pages-svg.ts`), chaque air à partir d'une
 * page neuve. Elles étaient comptées dans le message et une seule était rendue : décision de Fabien
 * du 2026-12-09, un seul SVG qui les porte toutes.
 *
 * UNE PAGE, sinon : la voulue, ou la dernière de la dernière pièce quand on demande au-delà. Le rang
 * parcourt les pages de tous les airs.
 */
export async function graverAirs(
  lecture: Lecture, page: number | "toutes",
  charger: (i: number) => Promise<{ tk: any } | { refus: string }>,
): Promise<PageGravee | { refus: string }> {
  const voulue = page === "toutes" ? 0 : pageDemandee(page, Number.MAX_SAFE_INTEGER);
  let total = 0, rendu: { svg: unknown; air: number; page: number } | null = null;
  const pages: unknown[] = [];
  try {
    for (let i = 0; i < lecture.airs.length; i++) {
      const charge = await charger(i);
      if ("refus" in charge) return charge;
      const tk = charge.tk;
      try {
        const nombre = tk.getPageCount();
        if (page === "toutes") {
          for (let p = 1; p <= nombre; p++) pages.push(tk.renderToSVG(p));
        } else {
          const ici = voulue <= total + nombre ? voulue - total : i === lecture.airs.length - 1 ? nombre : 0;
          if (!rendu && ici > 0) rendu = { svg: tk.renderToSVG(ici), air: i + 1, page: total + ici };
        }
        total += nombre;
      } finally {
        tk?.destroy?.();
      }
    }
    const estPage = (svg: unknown): svg is string => typeof svg === "string" && svg.includes("<svg");
    if (page === "toutes") {
      if (pages.length === 0 || !pages.every(estPage)) return vide();
      return { svg: assemblerPages(pages), air: null, page: null, total };
    }
    if (!rendu || !estPage(rendu.svg)) return vide();
    return { svg: rendu.svg, air: rendu.air, page: rendu.page, total };
  } catch (e: any) {
    return { refus: e?.message ?? String(e) };
  }
}

/**
 * Le MEI qu'un premier moteur a lu, en document, sans l'heure de sa lecture.
 *
 * L'HEURE EST RETIRÉE, relevé le 2026-12-09. Verovio écrit l'heure de chaque lecture, à la seconde,
 * dans `<application isodate>`, et les graveurs piano et guitare font graver ce MEI réécrit par un
 * second moteur, qui tire ses identifiants de ce qu'il charge (`verovio-outil.ts`). Gardée, elle
 * changeait la gravure d'une seconde à l'autre ; rien de ce qui se grave ne la lit.
 */
export function meiLu(mei: string): Document {
  const doc = new DOMParser().parseFromString(mei, "application/xml");
  for (const application of [...doc.getElementsByTagName("application")]) application.removeAttribute("isodate");
  return doc;
}

/** Le nom du format dans un message. */
export const nomDuFormat = (format: FormatNotation) => format === "musicxml" ? "MusicXML" : format.toUpperCase();

/**
 * Quand le texte porte plusieurs airs : « · air 2 sur 3 » pour une page rendue, « · 3 airs » quand
 * toutes le sont. Rien pour un air seul.
 */
export const mentionAir = (lecture: Lecture, air: number | null) => {
  const n = lecture.airs.length;
  if (n <= 1) return "";
  if (air === null) return en() ? ` · ${n} tunes` : ` · ${n} airs`;
  return en() ? ` · tune ${air} of ${n}` : ` · air ${air} sur ${n}`;
};

/**
 * « page 1 sur 3 » pour une page rendue ; « 3 pages » quand toutes le sont. Une gravure d'une seule
 * page se dit « page 1 sur 1 » dans les deux cas.
 */
export const mentionPage = (rendu: PageGravee) => {
  if (rendu.page === null && rendu.total > 1) return `${rendu.total} pages`;
  const rang = rendu.page ?? 1;
  return en() ? `page ${rang}/${rendu.total}` : `page ${rang} sur ${rendu.total}`;
};
