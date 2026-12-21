// audio/apprentissage/grammaire.ts — Quels signes peuvent suivre, pour que toute suite tirée soit jouable.
//
// ELLE SERT À COMPOSER, JAMAIS À APPRENDRE : le modèle apprend ses pièces telles quelles, et la grammaire
// ne fait qu'écarter, au tirage, un signe qui n'aurait pas de sens là. Une place qui recule, une durée
// sans hauteur, une frappe jouée par une flûte n'arrivent donc jamais.
//
// ELLE NE MÈNE JAMAIS À UNE IMPASSE, et c'est vérifié (`apprentissage.test.ts`). Celle de l'essai du
// 2026-12-21 y menait trois fois sur 660 : elle permettait une nuance après la plus haute frappe, quand
// aucune hauteur ne pouvait plus suivre. Un signe n'est permis ici que si une suite existe après lui.
//
// QU'UNE SUITE EXISTE NE DIT PAS QUE LE MODÈLE Y CROIE. Interdire un signe reporte ses chances sur ceux qui
// restent, et quand le modèle voulait surtout l'interdit, le tirage se fait sur des restes. Deux endroits en
// souffraient, la nuance au milieu d'un accord et la dernière mesure : `composition.ts` dit ce qu'il y fait.

import { pasDeLaMesure } from "./grille";
import { SANS_VALEUR, type Codeur } from "./vocabulaire";

export interface Contraintes {
  /** Les étiquettes de la fiche que la personne impose. Une valeur inconnue du modèle est ignorée. */
  fiche?: Record<string, string>;
  tempo?: string;
  mesure?: string;
  /** Le nombre exact de mesures ; absent, le modèle s'arrête quand il veut. */
  mesures?: number;
}

type Attente = "fiche" | "TEMPO" | "MESURE" | "barre" | "place" | "instrument" | "note" | "duree" | "apres";

export class Grammaire {
  private readonly co: Codeur;
  private readonly voulu: Contraintes;
  private attente: Attente;
  private cle = 0;
  /** La longueur de la mesure, en pas. */
  private limite = 48;
  private pos = -1;
  private derniere = -1;
  private batterie = false;
  private nuanceDite = false;
  /** Les instruments déjà entendus à cette place : chacun n'y parle qu'une fois. */
  private readonly pris = new Set<number>();
  private barres = 0;
  private readonly plusHaute: { H: number; FRAPPE: number };
  private readonly instruments: Set<number>;

  constructor(co: Codeur, voulu: Contraintes = {}) {
    this.co = co;
    this.voulu = voulu;
    const haut = (f: string) => co.signes.reduce((m, s) => (s.famille === f ? Math.max(m, s.nombre) : m), -1);
    this.plusHaute = { H: haut("H"), FRAPPE: haut("FRAPPE") };
    this.instruments = new Set(co.signes.flatMap((s, rang) =>
      (s.famille === "INST" && this.plusHaute[s.valeur === "batterie" ? "FRAPPE" : "H"] >= 0 ? [rang] : [])));
    this.attente = co.voc.cles.length ? "fiche" : "TEMPO";
  }

  /** Le nombre de mesures ouvertes jusqu'ici. */
  get ouvertes(): number { return this.barres; }
  /** Toutes les mesures demandées sont ouvertes : une de plus est interdite. */
  get mesuresFaites(): boolean { return this.voulu.mesures !== undefined && this.barres >= this.voulu.mesures; }
  /** Un instrument vient de jouer une note ou une frappe : une autre peut s'y ajouter, plus haute. */
  get dansUnAccord(): boolean { return this.attente === "apres"; }
  /** Revient à l'accord d'avant la nuance que l'on vient d'avancer. */
  oublierLaNuance(): void { this.nuanceDite = false; this.attente = "apres"; }

  permis(rang: number): boolean {
    const s = this.co.signes[rang];
    switch (this.attente) {
      case "fiche": {
        const cle = this.co.voc.cles[this.cle];
        if (s.famille !== "fiche" || s.cle !== cle) return false;
        const valeurs = this.co.valeursDe(cle), voulue = this.voulu.fiche?.[cle];
        if (voulue !== undefined && valeurs.includes(voulue)) return s.valeur === voulue;
        return s.valeur !== SANS_VALEUR || valeurs.length === 0;
      }
      case "TEMPO": case "MESURE": {
        if (s.famille !== this.attente) return false;
        const voulue = this.attente === "TEMPO" ? this.voulu.tempo : this.voulu.mesure;
        return voulue === undefined || this.co.rang(`${this.attente}_${voulue}`) === undefined || s.valeur === voulue;
      }
      case "barre": return s.famille === "BARRE";
      case "place": return this.ailleurs(s.famille, s.nombre);
      case "instrument": return s.famille === "INST" && this.instruments.has(rang);
      case "note": return this.note(s.famille, s.nombre);
      case "duree": return s.famille === "DUREE";
      case "apres":
        if (s.famille === "INST") return this.instruments.has(rang) && !this.pris.has(rang);
        return this.note(s.famille, s.nombre) || this.ailleurs(s.famille, s.nombre);
    }
  }

  /** Une hauteur plus haute que la dernière, ou une nuance s'il en reste une à jouer. */
  private note(famille: string, nombre: number): boolean {
    const sienne = this.batterie ? "FRAPPE" : "H";
    if (famille === "NUANCE") return !this.nuanceDite && this.plusHaute[sienne] > this.derniere;
    return famille === sienne && nombre > this.derniere;
  }

  /** Une place plus loin dans la mesure, une autre mesure, ou la fin. */
  private ailleurs(famille: string, nombre: number): boolean {
    const n = this.voulu.mesures;
    if (famille === "POS") return nombre > this.pos && nombre < this.limite && this.instruments.size > 0;
    if (famille === "BARRE") return n === undefined || this.barres < n;
    return famille === "FIN" && this.barres > 0 && (n === undefined || this.barres >= n);
  }

  avancer(rang: number): void {
    const s = this.co.signes[rang];
    switch (s.famille) {
      case "fiche": this.cle++; this.attente = this.cle < this.co.voc.cles.length ? "fiche" : "TEMPO"; break;
      case "TEMPO": this.attente = "MESURE"; break;
      case "MESURE": this.limite = pasDeLaMesure(s.valeur) ?? 48; this.attente = "barre"; break;
      case "BARRE": this.barres++; this.pos = -1; this.attente = "place"; break;
      case "POS": this.pos = s.nombre; this.pris.clear(); this.attente = "instrument"; break;
      case "INST":
        this.pris.add(rang); this.batterie = s.valeur === "batterie";
        this.derniere = -1; this.nuanceDite = false; this.attente = "note"; break;
      case "NUANCE": this.nuanceDite = true; this.attente = "note"; break;
      case "H": this.derniere = s.nombre; this.attente = "duree"; break;
      case "FRAPPE": this.derniere = s.nombre; this.nuanceDite = false; this.attente = "apres"; break;
      case "DUREE": this.nuanceDite = false; this.attente = "apres"; break;
      default: break;
    }
  }
}
