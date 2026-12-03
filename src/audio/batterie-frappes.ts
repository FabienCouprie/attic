// audio/batterie-frappes.ts — Les 47 frappes de percussion du General MIDI, de 35 à 81, synthétisées par
// familles de modèles à la façon des boîtes à rythmes analogiques.
//
// LE PLAN DE LA BATTERIE SYNTHÉTISÉE, décidé par Fabien le 2026-12-03 en huit points (notes partagées,
// `batterie-synthetisee-2026-12-03.md`), lot 1 : le nœud seul. Décision 2 : chaque note sonne, par sa
// famille de modèles ; décision 3 : sept groupes, chacun réglé par son niveau, son accord et son déclin,
// plus le glissement et le clic de la grosse caisse et le timbre de la caisse claire ; décision 4 : le
// charley fermé et le charley au pied coupent l'ouvert, et quatre frappes jouées de deux façons, chacune
// sa jumelle ; décision 5 : chaque frappe a sa place dans un kit vu du public.
//
// UNE FRAPPE SE REND UNE FOIS PAR NOTE ET PAR RENDU, puis se recopie à chaque coup, son niveau seul
// changeant avec la vélocité : c'est ce que fait un kit échantillonné. Sa crête est ramenée à 0,5, puis
// pondérée par son poids dans le kit, si bien que l'accord ou le déclin n'en change pas le niveau.

import { Biquad, Carre, enveloppe, longueurDe } from "./batterie-sources";

export const GROUPES = ["grosseCaisse", "caisseClaire", "clap", "toms", "charleys", "cymbales", "percussions"] as const;
export type Groupe = (typeof GROUPES)[number];

export interface ReglagesGroupe {
  /** De 0 à 1. */
  niveau: number;
  /** En demi-tons : la hauteur, ou la couleur des bruits et des métaux, de tout le groupe. */
  accord: number;
  /** En secondes : le temps de 60 dB de la frappe principale du groupe ; les autres en gardent la proportion. */
  declin: number;
}

export interface ReglagesFrappes {
  groupes: Readonly<Record<Groupe, ReglagesGroupe>>;
  /** En octaves : de combien la grosse caisse part au-dessus de sa hauteur finale. */
  glissement: number;
  /** De 0 à 1 : le clic de l'attaque de la grosse caisse. */
  clic: number;
  /** De 0 à 1 : la part du bruit dans la caisse claire, contre ses deux sinus. */
  timbre: number;
}

/** Le déclin de la frappe principale de chaque groupe, par défaut : la grosse caisse 36, la caisse claire 38… */
export const DECLINS: Readonly<Record<Groupe, number>> = {
  grosseCaisse: 0.5, caisseClaire: 0.25, clap: 0.3, toms: 0.45, charleys: 0.08, cymbales: 1.8, percussions: 0.25,
};

/** Les six carrés du métal de la TR-808, en hertz : charleys, cymbales et tambourin les jouent. */
export const METAL_808 = [205.3, 304.4, 369.6, 522.7, 540, 800] as const;

type Modele =
  | { m: "grosseCaisse"; f: number }
  | { m: "caisseClaire"; f: number }
  | { m: "cercle"; f: number }
  | { m: "clap"; f: number }
  | { m: "peau"; f: number; glisse: number; claque: number }
  | { m: "metal"; rapport: number; passeHaut: number; bruit: number }
  | { m: "cloche"; f: number; f2: number }
  | { m: "bois"; f: number }
  | { m: "souffle"; f: number; dents: number; tenu: boolean }
  | { m: "sifflet"; f: number }
  | { m: "cuica"; f: number; vers: number }
  | { m: "triangle"; f: number };

/** Une frappe : son groupe, son modèle, son déclin rapporté à celui du groupe, son poids, sa place, sa classe. */
export interface Frappe { groupe: Groupe; modele: Modele; declin: number; poids: number; place: number; classe?: number }

const f = (groupe: Groupe, modele: Modele, declin: number, place: number, poids = 1, classe?: number): Frappe =>
  ({ groupe, modele, declin, poids, place, ...(classe ? { classe } : {}) });

/**
 * LES 47 FRAPPES, de 35 à 81. La place va de −1 (à gauche du public) à 1 (à droite) : les charleys à droite,
 * le ride à gauche, les toms des aigus à droite aux graves à gauche, la grosse caisse et la caisse claire au
 * centre. Les classes : 1 les charleys, 2 les sifflets, 3 le güiro, 4 la cuíca, 5 le triangle.
 */
export const FRAPPES: Readonly<Record<number, Frappe>> = {
  35: f("grosseCaisse", { m: "grosseCaisse", f: 48 }, 1.2, 0),
  36: f("grosseCaisse", { m: "grosseCaisse", f: 55 }, 1, 0),
  37: f("caisseClaire", { m: "cercle", f: 1700 }, 0.25, 0.05, 0.6),
  38: f("caisseClaire", { m: "caisseClaire", f: 185 }, 1, 0),
  39: f("clap", { m: "clap", f: 1100 }, 1, 0.05, 0.9),
  40: f("caisseClaire", { m: "caisseClaire", f: 220 }, 0.8, 0),
  41: f("toms", { m: "peau", f: 82, glisse: 0.5, claque: 0.1 }, 1.2, -0.5),
  42: f("charleys", { m: "metal", rapport: 1, passeHaut: 7000, bruit: 0.5 }, 1, 0.4, 0.55, 1),
  43: f("toms", { m: "peau", f: 98, glisse: 0.5, claque: 0.1 }, 1.1, -0.35),
  44: f("charleys", { m: "metal", rapport: 1, passeHaut: 6000, bruit: 0.4 }, 1.3, 0.4, 0.45, 1),
  45: f("toms", { m: "peau", f: 110, glisse: 0.5, claque: 0.1 }, 1, -0.2),
  46: f("charleys", { m: "metal", rapport: 1, passeHaut: 6500, bruit: 0.5 }, 6, 0.4, 0.6, 1),
  47: f("toms", { m: "peau", f: 131, glisse: 0.5, claque: 0.1 }, 0.95, -0.05),
  48: f("toms", { m: "peau", f: 147, glisse: 0.5, claque: 0.1 }, 0.9, 0.1),
  49: f("cymbales", { m: "metal", rapport: 1, passeHaut: 5000, bruit: 0.6 }, 1, 0.3, 0.7),
  50: f("toms", { m: "peau", f: 175, glisse: 0.5, claque: 0.1 }, 0.85, 0.25),
  51: f("cymbales", { m: "metal", rapport: 1.3, passeHaut: 5000, bruit: 0.25 }, 1.4, -0.4, 0.5),
  52: f("cymbales", { m: "metal", rapport: 0.8, passeHaut: 5000, bruit: 0.7 }, 0.9, -0.55, 0.65),
  53: f("cymbales", { m: "metal", rapport: 2, passeHaut: 5000, bruit: 0.1 }, 0.8, -0.4, 0.5),
  54: f("percussions", { m: "metal", rapport: 1.6, passeHaut: 7000, bruit: 0.7 }, 1, 0.25, 0.5),
  55: f("cymbales", { m: "metal", rapport: 1.2, passeHaut: 6000, bruit: 0.6 }, 0.5, 0.5, 0.6),
  56: f("percussions", { m: "cloche", f: 540, f2: 800 }, 0.8, -0.2, 0.6),
  57: f("cymbales", { m: "metal", rapport: 0.92, passeHaut: 5000, bruit: 0.6 }, 1.1, -0.35, 0.7),
  58: f("percussions", { m: "souffle", f: 3000, dents: 28, tenu: false }, 3, -0.3, 0.5),
  59: f("cymbales", { m: "metal", rapport: 1.1, passeHaut: 5000, bruit: 0.3 }, 1.3, -0.45, 0.5),
  60: f("toms", { m: "peau", f: 400, glisse: 0.2, claque: 0.4 }, 0.4, 0.3, 0.7),
  61: f("toms", { m: "peau", f: 300, glisse: 0.2, claque: 0.4 }, 0.5, 0.2, 0.7),
  62: f("toms", { m: "peau", f: 330, glisse: 0.15, claque: 0.6 }, 0.3, -0.2, 0.7),
  63: f("toms", { m: "peau", f: 300, glisse: 0.15, claque: 0.3 }, 0.8, -0.25, 0.7),
  64: f("toms", { m: "peau", f: 220, glisse: 0.15, claque: 0.3 }, 0.9, -0.35, 0.7),
  65: f("toms", { m: "peau", f: 260, glisse: 0.05, claque: 0.5 }, 0.9, 0.4, 0.7),
  66: f("toms", { m: "peau", f: 190, glisse: 0.05, claque: 0.5 }, 1, 0.3, 0.7),
  67: f("percussions", { m: "cloche", f: 900, f2: 1350 }, 1, -0.3, 0.55),
  68: f("percussions", { m: "cloche", f: 650, f2: 975 }, 1.1, -0.3, 0.55),
  69: f("percussions", { m: "souffle", f: 6000, dents: 0, tenu: false }, 0.4, 0.3, 0.45),
  70: f("percussions", { m: "souffle", f: 5000, dents: 0, tenu: false }, 0.25, 0.35, 0.45),
  71: f("percussions", { m: "sifflet", f: 2500 }, 0.6, 0.1, 0.4, 2),
  72: f("percussions", { m: "sifflet", f: 2500 }, 2, 0.1, 0.4, 2),
  73: f("percussions", { m: "souffle", f: 3000, dents: 30, tenu: true }, 0.6, -0.25, 0.5, 3),
  74: f("percussions", { m: "souffle", f: 3000, dents: 30, tenu: true }, 1.6, -0.25, 0.5, 3),
  75: f("percussions", { m: "bois", f: 2500 }, 0.25, 0.2, 0.6),
  76: f("percussions", { m: "bois", f: 1200 }, 0.35, -0.15, 0.6),
  77: f("percussions", { m: "bois", f: 900 }, 0.4, -0.15, 0.6),
  78: f("percussions", { m: "cuica", f: 550, vers: 480 }, 0.6, 0.15, 0.5, 4),
  79: f("percussions", { m: "cuica", f: 400, vers: 650 }, 1.4, 0.15, 0.5, 4),
  80: f("percussions", { m: "triangle", f: 4200 }, 0.4, 0.45, 0.4, 5),
  81: f("percussions", { m: "triangle", f: 4200 }, 6, 0.45, 0.4, 5),
};

/** Le hasard du bruit : un générateur à graine fixe, si bien qu'un même morceau rend toujours le même son. */
export type Hasard = () => number;

const DEUX_PI = 2 * Math.PI;

/** Une frappe rendue seule, en mono, sa crête ramenée à 0,5 fois son poids ; vide quand elle ne sonne pas. */
export function synthetiserFrappe(note: number, r: ReglagesFrappes, sr: number, hasard: Hasard): Float32Array {
  const fr = FRAPPES[note];
  if (!fr) return new Float32Array(0);
  const g = r.groupes[fr.groupe];
  const acc = 2 ** (g.accord / 12);
  const T = Math.max(0.005, g.declin * fr.declin);
  const x = rendreModele(fr.modele, T, acc, r, sr, hasard);
  let crete = 0;
  for (let i = 0; i < x.length; i++) crete = Math.max(crete, Math.abs(x[i]));
  if (crete > 0) for (let i = 0; i < x.length; i++) x[i] *= (0.5 * fr.poids) / crete;
  return x;
}

const bruit = (hasard: Hasard) => 2 * hasard() - 1;

function rendreModele(md: Modele, T: number, acc: number, r: ReglagesFrappes, sr: number, hasard: Hasard): Float32Array {
  switch (md.m) {
    case "grosseCaisse": {
      // UN SINUS DONT LA HAUTEUR TOMBE de « Glissement » octaves vers sa hauteur finale, en 35 ms, et un
      // clic : un bruit passe-haut de 1,5 ms.
      const x = new Float32Array(longueurDe(T, sr));
      const fin = md.f * acc, hp = new Biquad("passeHaut", 1500, 0.7, sr);
      let phase = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        phase += (DEUX_PI * fin * 2 ** (r.glissement * Math.exp(-t / 0.035))) / sr;
        const clic = r.clic * hp.traiter(bruit(hasard)) * Math.exp(-t / 0.0015);
        x[i] = Math.sin(phase) * enveloppe(t, T, 0.001) + clic;
      }
      return x;
    }
    case "caisseClaire": {
      // DEUX SINUS, la fondamentale et un partiel à 1,78 fois, qui s'éteignent deux fois plus vite que le
      // bruit passe-haut ; « Timbre » donne la part du bruit.
      const x = new Float32Array(longueurDe(T, sr));
      const f1 = md.f * acc, f2 = f1 * 1.78, hp = new Biquad("passeHaut", 1200 * acc, 0.7, sr);
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        const ton = (0.6 * Math.sin(DEUX_PI * f1 * t) + 0.4 * Math.sin(DEUX_PI * f2 * t)) * enveloppe(t, T / 2, 0.001);
        x[i] = (1 - r.timbre) * ton + r.timbre * hp.traiter(bruit(hasard)) * enveloppe(t, T, 0.001);
      }
      return x;
    }
    case "cercle": {
      const x = new Float32Array(longueurDe(T, sr));
      const bp = new Biquad("passeBande", 2000 * acc, 2, sr);
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        x[i] = (0.7 * Math.sin(DEUX_PI * md.f * acc * t) + 0.6 * bp.traiter(bruit(hasard))) * enveloppe(t, T, 0.0005);
      }
      return x;
    }
    case "clap": {
      // TROIS SALVES de bruit passe-bande à 11 ms d'écart, chacune éteinte en 4 ms, puis la queue.
      const queue = 0.033;
      const x = new Float32Array(longueurDe(T, sr) + Math.ceil(queue * sr));
      const bp = new Biquad("passeBande", md.f * acc, 1.5, sr);
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        const a = t < queue ? Math.exp(-(t % 0.011) / 0.004) : enveloppe(t - queue, T, 0.0005);
        x[i] = bp.traiter(bruit(hasard)) * a;
      }
      return x;
    }
    case "peau": {
      // UN SINUS QUI GLISSE d'un peu au-dessus de sa note, et la claque d'un bruit bref autour de 2,5 fois.
      const x = new Float32Array(longueurDe(T, sr));
      const fn = md.f * acc, bp = new Biquad("passeBande", Math.min(sr * 0.45, 2.5 * fn), 1, sr);
      let phase = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        phase += (DEUX_PI * fn * 2 ** (md.glisse * Math.exp(-t / 0.05))) / sr;
        x[i] = Math.sin(phase) * enveloppe(t, T, 0.001) + md.claque * bp.traiter(bruit(hasard)) * Math.exp(-t / 0.01);
      }
      return x;
    }
    case "metal": {
      // LES SIX CARRÉS DE LA 808 et du bruit, passés deux fois au passe-haut : 24 dB par octave.
      const x = new Float32Array(longueurDe(T, sr));
      const carres = METAL_808.map((h) => new Carre(h * md.rapport * acc, sr));
      const fc = Math.min(sr * 0.45, md.passeHaut * acc);
      const hp1 = new Biquad("passeHaut", fc, 0.7, sr), hp2 = new Biquad("passeHaut", fc, 0.7, sr);
      for (let i = 0; i < x.length; i++) {
        let m = 0;
        for (const c of carres) m += c.suivant();
        x[i] = hp2.traiter(hp1.traiter((1 - md.bruit) * (m / 6) + md.bruit * bruit(hasard))) * enveloppe(i / sr, T, 0.0005);
      }
      return x;
    }
    case "cloche": {
      // DEUX CARRÉS en passe-bande, un déclin rapide sur le premier dixième puis le déclin réglé.
      const x = new Float32Array(longueurDe(T, sr));
      const a = new Carre(md.f * acc, sr), b = new Carre(md.f2 * acc, sr);
      const bp = new Biquad("passeBande", Math.min(sr * 0.45, 2 * md.f * acc), 1.2, sr);
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        x[i] = bp.traiter(a.suivant() + b.suivant()) * (0.6 * enveloppe(t, T / 8, 0.0005) + 0.4 * enveloppe(t, T, 0.0005));
      }
      return x;
    }
    case "bois": {
      const x = new Float32Array(longueurDe(T, sr));
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        x[i] = Math.sin(DEUX_PI * md.f * acc * t) * enveloppe(t, T, 0.0003) + 0.1 * bruit(hasard) * Math.exp(-t / 0.001);
      }
      return x;
    }
    case "souffle": {
      // DU BRUIT : passe-haut pour les maracas et le cabasa ; en passe-bande, rythmé par des dents, pour le
      // güiro, tenu le temps de son geste, et le vibraslap, qui s'éteint.
      const x = new Float32Array(md.tenu ? Math.ceil((T + 0.01) * sr) : longueurDe(T, sr));
      const fc = Math.min(sr * 0.45, md.f * acc);
      const filtre = new Biquad(md.dents > 0 ? "passeBande" : "passeHaut", fc, md.dents > 0 ? 2 : 0.7, sr);
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        const dents = md.dents > 0 ? 0.5 + 0.5 * Math.cos(DEUX_PI * md.dents * t) : 1;
        const a = md.tenu ? Math.min(1, t / 0.01) * Math.max(0, 1 - t / (T + 0.01)) : enveloppe(t, T, 0.003);
        x[i] = filtre.traiter(bruit(hasard)) * dents * a;
      }
      return x;
    }
    case "sifflet": {
      // UN SINUS TENU le temps du déclin, un léger vibrato de 6 Hz, entré et sorti en 10 ms.
      const x = new Float32Array(Math.ceil((T + 0.01) * sr));
      let phase = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        phase += (DEUX_PI * md.f * acc * 2 ** ((20 * Math.sin(DEUX_PI * 6 * t)) / 1200)) / sr;
        x[i] = Math.sin(phase) * Math.min(1, t / 0.01, Math.max(0, (T + 0.01 - t) / 0.01));
      }
      return x;
    }
    case "cuica": {
      // UN SINUS QUI GLISSE de sa note à une autre sur tout le geste, en cloche.
      const x = new Float32Array(Math.ceil(T * sr));
      let phase = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / sr, u = t / T;
        phase += (DEUX_PI * acc * (md.f + (md.vers - md.f) * u)) / sr;
        x[i] = Math.sin(phase) * Math.sin(Math.PI * u);
      }
      return x;
    }
    case "triangle": {
      // QUATRE SINUS INHARMONIQUES, les plus aigus plus faibles.
      const x = new Float32Array(longueurDe(T, sr));
      const rapports = [1, 1.62, 2.31, 2.89].filter((k) => md.f * acc * k < sr * 0.45);
      for (let i = 0; i < x.length; i++) {
        const t = i / sr;
        let s = 0;
        rapports.forEach((k, j) => { s += Math.sin(DEUX_PI * md.f * acc * k * t) / (j + 1); });
        x[i] = s * enveloppe(t, T, 0.0005);
      }
      return x;
    }
  }
}
