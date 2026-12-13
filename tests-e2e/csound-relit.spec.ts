// tests-e2e/csound-relit.spec.ts — Csound relit ce que les nœuds écrivent.
//
// LA RÉFÉRENCE EST CSOUND LUI-MÊME. Les gardes unitaires du onzième format vérifient le TEXTE écrit ;
// rien ne vérifiait ce que Csound en LIT. La sonde qui l'avait fait pendant la revue des notations
// en texte a été supprimée ; ce spec la rend permanente. Décision de Fabien du 2026-11-22, « Add the
// spec ».
//
// TOUT PASSE PAR `executer`, dans la page, sur les modules que l'application charge : les nœuds
// écrivent, et Csound, compilé en WebAssembly, rend ou imprime. Deux épreuves :
//   - chaque formule de « Formules Csound » sonne par le nœud « Csound », sans erreur et sans toucher
//     le limiteur, ce que la table des formules promet ;
//   - chaque partition qu'un nœud écrit est relue par un orchestre qui imprime ses p-fields par
//     `prints` : Csound doit lire, champ par champ, ce que le texte écrit.
//
// Il ne tourne pas en CI, qui ne lance que les empreintes : il se lance à la demande, sur son port.
import { test, expect } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5253);

/** Les modules du dépôt, chargés dans la page par leur adresse, comme l'application les charge. */
const MODULES = {
  lancer: "/src/audio/lancer-fiche.ts",
  registre: "/src/audio/adaptateur.ts",
  csound: "/src/audio/csound.ts",
  midi: "/src/audio/midi-ecriture.ts",
  formules: "/src/audio/csound-formules.ts",
  frequence: "/src/audio/frequence-de-travail.ts",
};

test.describe("Csound relit ce que les nœuds écrivent", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(devUrl);
    await page.waitForSelector(".attic-app", { timeout: 60_000 });
  });

  test("chaque formule sonne par le nœud Csound, sans erreur et sans toucher le limiteur", async ({ page }) => {
    test.setTimeout(300_000);
    const rendus = await page.evaluate(async (m) => {
      const { lancerFiche } = await import(/* @vite-ignore */ m.lancer);
      const { registre } = await import(/* @vite-ignore */ m.registre);
      const { FORMULES } = await import(/* @vite-ignore */ m.formules);
      const F = (id: string) => registre.trouverDef(id);
      const sortie: { id: string; refus: string | null; duree: number; crete: number }[] = [];
      for (const f of FORMULES as { id: string; canaux: number }[]) {
        const ecrit = await lancerFiche(F("formules-csound"), { Formule: f.id }, { entrees: [] });
        // À VOLUME 100 : le nœud ramène toute crête au-delà de 0,95 à 0,95 AVANT d'appliquer son
        // volume. À 80 %, son défaut, une sortie limitée vaut 0,76, et le seuil ne pouvait pas tomber.
        const joue = await lancerFiche(F("csound"), { Canaux: f.canaux === 2 ? "stereo" : "mono", Volume: 100 },
          { entrees: [null, null, ecrit.valeurs[0], ecrit.valeurs[1]] });
        const audio = joue.valeurs[0] as AudioBuffer | null;
        let crete = 0;
        for (let c = 0; audio && c < audio.numberOfChannels; c++) {
          for (const x of audio.getChannelData(c)) crete = Math.max(crete, Math.abs(x));
        }
        const refus = joue.erreurRendue || joue.levee ? String(joue.levee ?? joue.message).slice(0, 300) : null;
        sortie.push({ id: f.id, refus, duree: audio?.duration ?? 0, crete });
      }
      return sortie;
    }, MODULES);
    expect(rendus.length).toBeGreaterThan(0);
    for (const r of rendus) {
      expect(r.refus, r.id).toBeNull();
      expect(r.duree, r.id).toBeGreaterThan(1);
      expect(r.crete, r.id).toBeGreaterThan(0.01);
      // À volume 100, une crête limitée vaut 0,95 à l'arrondi près : c'est une saturation.
      expect(r.crete, r.id).toBeLessThan(0.949);
    }
  });

  test("les p-fields que chaque partition écrit sont ceux que Csound lit", async ({ page }) => {
    test.setTimeout(300_000);
    const relus = await page.evaluate(async (m) => {
      const { lancerFiche } = await import(/* @vite-ignore */ m.lancer);
      const { registre } = await import(/* @vite-ignore */ m.registre);
      const { construireCsd, rendreCsd } = await import(/* @vite-ignore */ m.csound);
      const { notesVersFichierMidi } = await import(/* @vite-ignore */ m.midi);
      const F = (id: string) => registre.trouverDef(id);
      const midi = notesVersFichierMidi([
        { note: 60, velocite: 100, debut: 0, fin: 0.5 },
        { note: 64, velocite: 80, debut: 0.5, fin: 1.25 },
        { note: 67, velocite: 60, debut: 1.25, fin: 2 },
      ], 120);
      // UNE COURBE AUSSI, depuis le 2026-11-27 : ce qu'elle écrit dans un p-field doit être ce que Csound
      // y lit, puisque c'est par là seulement qu'elle pilote quoi que ce soit.
      const rampe = { valeurs: Float32Array.from({ length: 400 }, (_, i) => i / 399), cadence: 200 };
      const partitions: Record<string, unknown> = {
        "partition-csound": (await lancerFiche(F("partition-csound"), {}, { entrees: [midi, null] })).valeurs[0],
        "partition-csound, courbe en p7": (await lancerFiche(F("partition-csound"), { p7: "courbe" }, { entrees: [midi, rampe] })).valeurs[0],
        "matrice-parametres": (await lancerFiche(F("matrice-parametres"), {}, { entrees: [null] })).valeurs[0],
        "matrice-parametres, courbe en p6": (await lancerFiche(F("matrice-parametres"), { "Événements": 5, "Champ piloté": "6", Minimum: 100, Maximum: 900 }, { entrees: [rampe] })).valeurs[0],
        "partition-aleatoire-csound": (await lancerFiche(F("partition-aleatoire-csound"), {}, { entrees: [] })).valeurs[0],
        "orchestre-csound": (await lancerFiche(F("orchestre-csound"), {}, { entrees: [] })).valeurs[1],
      };
      const sortie: Record<string, { ecrits: number[][]; lus: number[][]; erreur: string | null }> = {};
      // UN PREMIER RENDU À BLANC. Sur le premier rendu d'une page neuve, les messages de Csound sont
      // arrivés une fois en double, mesuré le 2026-11-22 : une passe sur trois lisait six notes pour
      // trois écrites, chaque ligne deux fois, les mêmes valeurs. Ce n'est pas l'affaire des
      // écrivains que ce spec éprouve ; le rendu à blanc le met hors de la mesure. (Le même symptôme,
      // rejoué le 2026-12-08, venait d'une tentative perdue puis reprise : voir plus bas.)
      await rendreCsd(construireCsd({ orchestre: "instr 1\n  out oscili:a(0.01, 440)\nendin", partition: "i1 0 0.1\ne" }));
      for (const [id, texte] of Object.entries(partitions)) {
        // Les instructions « i » telles qu'écrites, commentaires ôtés.
        const ecrits = String(texte ?? "").split("\n").map((l) => l.replace(/;.*$/, "").trim())
          .filter((l) => /^i\s*\d/.test(l)).map((l) => l.replace(/^i\s*/, "").split(/\s+/).map(Number));
        const nb = Math.max(3, ...ecrits.map((e) => e.length));
        const champs = Array.from({ length: nb }, (_, k) => `p${k + 1}`);
        // Un orchestre qui imprime ce qu'il lit, un instrument par numéro employé. Le son faible
        // qu'il rend n'est là que parce qu'un rendu muet est refusé.
        const orchestre = [...new Set(ecrits.map((e) => e[0]))]
          .map((n) => `instr ${n}\n  prints "P${" %f".repeat(nb)}\\n", ${champs.join(", ")}\n  out oscili:a(0.01, 440)\nendin`).join("\n");
        const rendu = await rendreCsd(construireCsd({ orchestre, partition: `${String(texte)}\ne` }));
        // LES MESSAGES TELS QUE `rendreCsd` LES RAPPORTE. Ils gardaient ceux d'une tentative perdue, et la
        // reprise imprime chaque note une seconde fois : c'est le symptôme relevé le 2026-12-06, chaque
        // note lue en double, une passe sur trois. Rejoué le 2026-12-08 sur quinze pages neuves, la seule
        // partition lue en double portait la trace « (tentative 1 perdue : 80 octets écrits) ». Depuis le
        // 2026-12-13, `rendreCsd` ne rapporte plus que la tentative retenue (`audio/csound-reprise.test.ts`),
        // et cette épreuve le lit sans rien couper : une note lue deux fois y redeviendrait rouge.
        const lus = (rendu.messages as string[]).flatMap((x) => x.split("\n")).map((x) => x.trim())
          .filter((x) => x.startsWith("P ")).map((x) => x.slice(2).trim().split(/\s+/).map(Number));
        sortie[id] = { ecrits, lus, erreur: rendu.erreur };
      }
      return sortie;
    }, MODULES);
    const ordre = (a: number[], b: number[]) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2];
    for (const [id, { ecrits, lus, erreur }] of Object.entries(relus)) {
      expect(erreur, id).toBeNull();
      expect(ecrits.length, `${id} : aucune note écrite`).toBeGreaterThan(0);
      expect(lus.length, `${id} : Csound a lu ${lus.length} notes sur ${ecrits.length}`).toBe(ecrits.length);
      const e = [...ecrits].sort(ordre), l = [...lus].sort(ordre);
      e.forEach((ligne, i) => ligne.forEach((v, k) => {
        expect(l[i][k], `${id}, note ${i + 1}, p${k + 1} : écrit ${v}, lu ${l[i][k]}`).toBeCloseTo(v, 4);
      }));
      // Le dernier champ porte la courbe : une colonne constante dirait qu'elle n'a rien écrit.
      if (id.includes("courbe")) expect(new Set(ecrits.map((x) => x[x.length - 1])).size, `${id} : la courbe n'a rien fait varier`).toBeGreaterThan(1);
    }
  });

  // LA CORDE DE KARPLUS-STRONG, relevée le 2026-11-27. Sa méthode passait par p6, que la partition
  // tirée d'un MIDI remplit du numéro de note : `pluck` refusait chaque note, « unknown method code »,
  // et la corde se taisait. Et sa partition d'essai jouait le tambour sans rugosité, ce qui refait la
  // moyenne simple : deux de ses trois notes étaient le même algorithme. Les deux se tiennent ici, sur
  // le son : la corde sonne depuis un MIDI, et chacune de ses trois notes d'essai se distingue des
  // deux autres, le filtre récursif par sa chute, le tambour par la périodicité qu'il perd.
  test("la corde de Karplus-Strong joue depuis un MIDI, et ses trois méthodes s'entendent", async ({ page }) => {
    test.setTimeout(300_000);
    const r = await page.evaluate(async (m) => {
      const { lancerFiche } = await import(/* @vite-ignore */ m.lancer);
      const { registre } = await import(/* @vite-ignore */ m.registre);
      const { notesVersFichierMidi } = await import(/* @vite-ignore */ m.midi);
      const F = (id: string) => registre.trouverDef(id);
      const ecrit = await lancerFiche(F("formules-csound"), { Formule: "karplus" }, { entrees: [] });
      const midi = notesVersFichierMidi([
        { note: 57, velocite: 100, debut: 0, fin: 1 },
        { note: 64, velocite: 100, debut: 1, fin: 2 },
      ], 120);
      const joue = await lancerFiche(F("csound"), {}, { entrees: [null, midi, ecrit.valeurs[0], null] });
      const essai = await lancerFiche(F("csound"), {}, { entrees: [null, null, ecrit.valeurs[0], ecrit.valeurs[1]] });
      const efficace = (d: Float32Array, i0: number, i1: number) => {
        let s = 0;
        for (let i = i0; i < i1; i++) s += d[i] * d[i];
        return Math.sqrt(s / Math.max(1, i1 - i0));
      };
      /** L'amplitude d'une fréquence de `i0` à `i1`, par Goertzel. */
      const amplitude = (d: Float32Array, fe: number, hz: number, i0: number, i1: number) => {
        const k = 2 * Math.cos((2 * Math.PI * hz) / fe);
        let s1 = 0, s2 = 0;
        for (let i = i0; i < i1; i++) { const s0 = d[i] + k * s1 - s2; s2 = s1; s1 = s0; }
        return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2));
      };
      /**
       * Sur 0,05-0,45 s : le rang moyen des trente premiers harmoniques du la, pondéré par leur
       * amplitude, et l'autocorrélation normalisée à la période. La chute de 0,05-0,45 s à 1,0-1,4 s,
       * en dB, est relevée avec.
       */
      const note = (b: AudioBuffer, debut: number) => {
        const d = b.getChannelData(0), fe = b.sampleRate, at = (t: number) => Math.round((debut + t) * fe);
        const chute = 20 * Math.log10(efficace(d, at(0.05), at(0.45)) / Math.max(1e-12, efficace(d, at(1.0), at(1.4))));
        let somme = 0, ponderee = 0;
        for (let h = 1; h <= 30; h++) {
          const a = amplitude(d, fe, 220 * h, at(0.05), at(0.45));
          somme += a; ponderee += h * a;
        }
        const rang = ponderee / Math.max(1e-12, somme);
        let periodicite = 0;
        const p = fe / 220;
        for (let lag = Math.floor(p) - 3; lag <= Math.ceil(p) + 3; lag++) {
          let xy = 0, xx = 0, yy = 0;
          for (let i = at(0.05); i < at(0.45); i++) { xy += d[i] * d[i + lag]; xx += d[i] * d[i]; yy += d[i + lag] * d[i + lag]; }
          periodicite = Math.max(periodicite, xy / Math.sqrt(xx * yy || 1));
        }
        return { chute, rang, periodicite };
      };
      const audio = joue.valeurs[0] as AudioBuffer | null;
      const b = essai.valeurs[0] as AudioBuffer | null;
      return {
        midi: { message: String(joue.message), refus: joue.erreurRendue === true, crete: audio ? Math.max(...Array.from(audio.getChannelData(0), Math.abs)) : 0 },
        essai: { message: String(essai.message), notes: b ? [note(b, 0), note(b, 1.5), note(b, 3)] : [] },
      };
    }, MODULES);
    // Les deux défauts sont indépendants : chacun dit le sien, sans que le premier cache le second.
    expect.soft(r.midi.refus, r.midi.message).toBe(false);
    expect.soft(r.midi.crete, r.midi.message).toBeGreaterThan(0.01);
    expect(r.essai.notes.length, r.essai.message).toBe(3);
    const [moyenne, recursif, tambour] = r.essai.notes;
    const releve = JSON.stringify(r.essai.notes.map((n) => ({ chute: +n.chute.toFixed(1), rang: +n.rang.toFixed(2), periodicite: +n.periodicite.toFixed(3) })));
    console.log(`karplus : ${releve} · depuis un MIDI : ${r.midi.message}, crête ${r.midi.crete.toFixed(3)}`);
    // La moyenne et le filtre récursif restent des cordes, accordées sur leur période.
    expect.soft(moyenne.periodicite, releve).toBeGreaterThan(0.9);
    expect.soft(recursif.periodicite, releve).toBeGreaterThan(0.9);
    // Le filtre récursif est plus sombre que la moyenne : ses harmoniques pèsent moins haut.
    expect.soft(moyenne.rang - recursif.rang, releve).toBeGreaterThan(0.5);
    // Le tambour n'est plus périodique : son signe s'inverse au hasard une fois sur deux.
    expect.soft(tambour.periodicite, releve).toBeLessThan(0.5);
  });

  // LA CORDE DE KARPLUS-STRONG JOUE JUSTE, relevé le 2026-12-06. `pluck` lit sa table à un pas tronqué
  // au 256e de point, et ne compense qu'un demi-point de retard par passage : avec Csound à 48 kHz, la
  // corde sortait jusqu'à 6,8 cents trop basse avec la moyenne, près de 18 avec le filtre récursif, qui
  // retarde d'un point. La formule choisit désormais la longueur de table et le pas pour la note,
  // décision de Fabien du 2026-12-06. LA HAUTEUR SE MESURE PAR L'AUTOCORRÉLATION NORMALISÉE : dans
  // l'aigu, la corde du filtre récursif perd plus de 200 dB par seconde, et l'autocorrélation brute y
  // penche vers un retard plus court, donc une note plus haute ; elle annonçait −6,4 cents pour −13,1.
  test("la corde de Karplus-Strong joue juste, avec la moyenne comme avec le filtre récursif, et dans l'orchestre", async ({ page }) => {
    test.setTimeout(300_000);
    const NOTES = [40, 52, 57, 64, 69, 76, 81, 88, 93];
    const r = await page.evaluate(async ({ m, NOTES }) => {
      const { lancerFiche } = await import(/* @vite-ignore */ m.lancer);
      const { registre } = await import(/* @vite-ignore */ m.registre);
      const { notesVersFichierMidi } = await import(/* @vite-ignore */ m.midi);
      const F = (id: string) => registre.trouverDef(id);
      const ecrit = await lancerFiche(F("formules-csound"), { Formule: "karplus" }, { entrees: [] });
      const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
      /** Le plus petit retard dont l'autocorrélation normalisée passe 0,9 du maximum, affiné par une parabole. */
      const hauteur = (x: Float32Array, fe: number, f: number) => {
        const lmin = Math.floor(fe / (f * 1.3)), lmax = Math.ceil(fe / (f / 1.3));
        const ac = new Float64Array(lmax + 2);
        for (let l = lmin - 1; l <= lmax + 1; l++) {
          let s = 0, ea = 0, eb = 0;
          for (let i = 0; i + l < x.length; i++) { s += x[i] * x[i + l]; ea += x[i] * x[i]; eb += x[i + l] * x[i + l]; }
          ac[l] = s / Math.sqrt(ea * eb || 1);
        }
        let max = -Infinity;
        for (let l = lmin; l <= lmax; l++) max = Math.max(max, ac[l]);
        for (let l = lmin; l <= lmax; l++) {
          if (ac[l] >= 0.9 * max && ac[l] >= ac[l - 1] && ac[l] >= ac[l + 1]) {
            return fe / (l + (ac[l - 1] - ac[l + 1]) / (2 * (ac[l - 1] - 2 * ac[l] + ac[l + 1])));
          }
        }
        return Number.NaN;
      };
      /** L'écart de chaque note en cents : une note par seconde, mesurée de 0,1 à 0,5 s. */
      const ecarts = (b: AudioBuffer | null) => NOTES.map((n, i) => {
        if (!b) return Number.NaN;
        const x = b.getChannelData(0), fe = b.sampleRate;
        return 1200 * Math.log2(hauteur(x.subarray(Math.round((i + 0.1) * fe), Math.round((i + 0.5) * fe)), fe, hz(n)) / hz(n));
      });
      // La moyenne depuis un MIDI, qui ne l'écrit pas ; le filtre récursif par une partition, en p7.
      const midi = notesVersFichierMidi(NOTES.map((n, i) => ({ note: n, velocite: 100, debut: i, fin: i + 0.9 })), 120);
      const parMidi = await lancerFiche(F("csound"), {}, { entrees: [null, midi, ecrit.valeurs[0], null] });
      const recursif = NOTES.map((n, i) => `i1 ${i} 0.9 ${hz(n).toFixed(4)} 0.5 ${n} 6 0`).join(String.fromCharCode(10));
      const parPartition = await lancerFiche(F("csound"), {}, { entrees: [null, null, ecrit.valeurs[0], recursif] });
      // ET LA CORDE DE « ORCHESTRE CSOUND », corrigée de même le 2026-12-08, décision de Fabien du même
      // jour : `pluck p5, p4, p4, 0, 1` sortait toujours trop bas, de 0,3 à 6,3 cents selon la note.
      const orchestre = await lancerFiche(F("orchestre-csound"), { Instruments: "pluck" }, { entrees: [] });
      const parOrchestre = await lancerFiche(F("csound"), {}, { entrees: [null, midi, orchestre.valeurs[0], null] });
      return {
        moyenne: ecarts(parMidi.valeurs[0] as AudioBuffer | null),
        recursif: ecarts(parPartition.valeurs[0] as AudioBuffer | null),
        orchestre: ecarts(parOrchestre.valeurs[0] as AudioBuffer | null),
      };
    }, { m: MODULES, NOTES });
    const cents = (s: number[]) => s.map((c) => +c.toFixed(2));
    console.log(`karplus juste : ${JSON.stringify({ moyenne: cents(r.moyenne), recursif: cents(r.recursif), orchestre: cents(r.orchestre) })}`);
    NOTES.forEach((n, i) => {
      expect.soft(Math.abs(r.moyenne[i]), `note ${n}, la moyenne depuis un MIDI : ${r.moyenne[i].toFixed(2)} cents`).toBeLessThan(1.5);
      expect.soft(Math.abs(r.recursif[i]), `note ${n}, le filtre récursif : ${r.recursif[i].toFixed(2)} cents`).toBeLessThan(1.5);
      expect.soft(Math.abs(r.orchestre[i]), `note ${n}, « Orchestre Csound » : ${r.orchestre[i].toFixed(2)} cents`).toBeLessThan(1.5);
    });
  });

  // CHAQUE FORMULE JOUE DEPUIS UN MIDI, relevé le 2026-11-27 et tenu ici depuis le 2026-12-06. La
  // partition tirée d'un MIDI écrit p4 la fréquence, p5 l'amplitude, p6 le numéro de note, et rien
  // au-delà. Les formules lisaient p6 comme leur propre champ : la FM comme son indice, l'additive
  // comme son nombre d'harmoniques, l'anneau comme son rapport, le bus comme sa part de
  // réverbération, et la soustractive et le granulaire, qui lisaient aussi p7 et p8, à zéro, étaient
  // refusés par Csound. L'épreuve de Karplus-Strong ci-dessus en est le modèle, et celle-ci la tient
  // pour toutes : jouée depuis un MIDI, chaque formule sonne sans toucher le limiteur ; et la même
  // partition, p6 remplacé par 0 puis par 127, rend le même son, ce qui dit que p6 n'est pas lu.
  // LA VARIATION SE FAIT SUR DEUX PARTITIONS, celle du MIDI et celle d'essai de la formule. Sur la
  // seule partition du MIDI, la FM et l'additive passaient : leur p7 y vaut zéro, un rapport de
  // modulante nul pour l'une, une décroissance nulle pour l'autre, et ce zéro rendait inerte le champ
  // que p6 nourrissait. Elles sonnaient en sinus purs, mesuré le 2026-12-06. La partition d'essai pose
  // tous les champs, et p6 y redevient audible s'il est lu.
  // LE NŒUD JOUE À VOLUME 100. Il ramène toute crête au-delà de 0,95 à 0,95 avant d'appliquer son
  // volume : à 80 %, son défaut, une sortie limitée vaut 0,76, et un seuil à 0,95 n'y voit rien. Et
  // les deux notes sont séparées de 0,4 s, plus que la queue de 0,3 s de la FM : jouée legato, cette
  // queue chevauche la note suivante et les deux s'additionnent, ce qui est l'affaire du MIDI et non
  // de la formule. ET LA VÉLOCITÉ EST DE 80, p5 = 0,63 : la limite du nœud est sous l'amplitude pleine
  // qu'une partition tirée d'un MIDI écrit à 127, où toutes les formules rendent 1 ou plus avant
  // limitation, le bus 1,276 et karplus 1,14, mesuré le 2026-12-06 ; le bus passe 1,004 dès 100. Le
  // seuil sert ici à voir un champ qui gonfle le son, comme le bus qui lisait 57 pour sa part.
  test("chaque formule joue depuis un MIDI, sans lire le numéro de note comme un de ses champs", async ({ page }) => {
    test.setTimeout(600_000);
    const rendus = await page.evaluate(async (m) => {
      const { lancerFiche } = await import(/* @vite-ignore */ m.lancer);
      const { registre } = await import(/* @vite-ignore */ m.registre);
      const { partitionDepuisNotes } = await import(/* @vite-ignore */ m.csound);
      const { notesVersFichierMidi } = await import(/* @vite-ignore */ m.midi);
      const { FORMULES } = await import(/* @vite-ignore */ m.formules);
      const F = (id: string) => registre.trouverDef(id);
      const notes = [
        { note: 57, velocite: 80, debut: 0, fin: 0.8 },
        { note: 64, velocite: 80, debut: 1.2, fin: 2 },
      ];
      const midi = notesVersFichierMidi(notes, 120);
      // La partition que le nœud écrit depuis ce MIDI, puis la même dont seul p6 change.
      const texte = String(partitionDepuisNotes(notes));
      const NL = String.fromCharCode(10);
      // p6 remplacé sur chaque note de l'instrument 1 qui le porte ; le reste du texte tel quel.
      const avecP6 = (partition: string, v: number) => partition.split(NL).map((l) => {
        const p = l.trim().split(/\s+/);
        if (!/^i1$/.test(p[0]) || p.length < 6) return l;
        p[5] = String(v);
        return p.join(" ");
      }).join(NL);
      const ecartMax = (a: AudioBuffer | null, b: AudioBuffer | null) => {
        if (!a || !b) return Number.POSITIVE_INFINITY;
        if (a.length !== b.length || a.numberOfChannels !== b.numberOfChannels) return Number.POSITIVE_INFINITY;
        let e = 0;
        for (let c = 0; c < a.numberOfChannels; c++) {
          const x = a.getChannelData(c), y = b.getChannelData(c);
          for (let i = 0; i < x.length; i++) e = Math.max(e, Math.abs(x[i] - y[i]));
        }
        return e;
      };
      const crete = (b: AudioBuffer | null) => {
        let c = 0;
        for (let k = 0; b && k < b.numberOfChannels; k++) for (const x of b.getChannelData(k)) c = Math.max(c, Math.abs(x));
        return c;
      };
      // Le niveau efficace des 50 dernières millisecondes, en dB sous la crête : une fin coupée net y reste haute.
      const queue = (b: AudioBuffer | null) => {
        if (!b) return 0;
        const n = Math.round(0.05 * b.sampleRate);
        let s = 0;
        for (let k = 0; k < b.numberOfChannels; k++) for (const x of b.getChannelData(k).subarray(b.length - n)) s += x * x;
        return 10 * Math.log10(s / (n * b.numberOfChannels) + 1e-20) - 20 * Math.log10(crete(b) + 1e-20);
      };
      // Les 10 dernières millisecondes contre les 50 qui finissent 0,15 s avant, en dB : un son coupé net
      // y garde son niveau, un son qui s'éteint le perd.
      const etouffe = (b: AudioBuffer | null) => {
        if (!b) return 0;
        const efficace = (debut: number, fin: number) => {
          let s = 0;
          for (let k = 0; k < b.numberOfChannels; k++) for (const x of b.getChannelData(k).subarray(debut, fin)) s += x * x;
          return s / Math.max(1, (fin - debut) * b.numberOfChannels);
        };
        const fe = b.sampleRate, n = b.length;
        return 10 * Math.log10((efficace(n - Math.round(0.01 * fe), n) + 1e-20) / (efficace(n - Math.round(0.2 * fe), n - Math.round(0.15 * fe)) + 1e-20));
      };
      const refus = (r: { erreurRendue?: boolean; levee?: unknown; message?: unknown }) =>
        r.erreurRendue || r.levee ? String(r.levee ?? r.message).slice(0, 300) : null;
      const sortie: { id: string; refus: string | null; duree: number; crete: number; queue: number; fin: number; ecartP6: number; refusP6: string | null }[] = [];
      for (const f of FORMULES as { id: string; canaux: number }[]) {
        const ecrit = await lancerFiche(F("formules-csound"), { Formule: f.id }, { entrees: [] });
        const orchestre = ecrit.valeurs[0];
        const reglages = { Canaux: f.canaux === 2 ? "stereo" : "mono", Volume: 100 };
        const joue = await lancerFiche(F("csound"), reglages, { entrees: [null, midi, orchestre, null] });
        const audio = joue.valeurs[0] as AudioBuffer | null;
        // Par l'entrée Partition : le texte tel que le MIDI l'écrit, et la partition d'essai, chacun
        // tel quel puis p6 à 0 et à 127.
        let ecartP6 = 0;
        let refusP6: string | null = null;
        for (const partition of [texte, String(ecrit.valeurs[1])]) {
          const base = await lancerFiche(F("csound"), reglages, { entrees: [null, null, orchestre, partition] });
          refusP6 ??= refus(base);
          for (const v of [0, 127]) {
            const variante = await lancerFiche(F("csound"), reglages, { entrees: [null, null, orchestre, avecP6(partition, v)] });
            refusP6 ??= refus(variante);
            ecartP6 = Math.max(ecartP6, ecartMax(base.valeurs[0] as AudioBuffer | null, variante.valeurs[0] as AudioBuffer | null));
          }
        }
        sortie.push({ id: f.id, refus: refus(joue), duree: audio?.duration ?? 0, crete: crete(audio), queue: queue(audio), fin: etouffe(audio), ecartP6, refusP6 });
      }
      return sortie;
    }, MODULES);
    console.log(`depuis un MIDI : ${JSON.stringify(rendus.map((r) => ({ id: r.id, refus: r.refus, duree: +r.duree.toFixed(2), crete: +r.crete.toFixed(3), queue: +r.queue.toFixed(1), fin: +r.fin.toFixed(1), ecartP6: Number.isFinite(r.ecartP6) ? r.ecartP6 : "sans son" })))}`);
    expect(rendus.length).toBeGreaterThan(0);
    for (const r of rendus) {
      // Chaque défaut se dit pour chaque formule, sans que le premier cache les suivants.
      expect.soft(r.refus, `${r.id} : refusée depuis un MIDI`).toBeNull();
      expect.soft(r.duree, `${r.id} : durée`).toBeGreaterThan(1.5);
      expect.soft(r.crete, `${r.id} : muette depuis un MIDI`).toBeGreaterThan(0.01);
      // À volume 100, une crête limitée vaut 0,95 à l'arrondi près : c'est une saturation.
      expect.soft(r.crete, `${r.id} : sature depuis un MIDI`).toBeLessThan(0.949);
      expect.soft(r.refusP6, `${r.id} : refusée sur la partition du MIDI`).toBeNull();
      expect.soft(r.ecartP6, `${r.id} : le son change avec p6, le numéro de note`).toBe(0);
    }
    // LE BUS LAISSE S'ÉTEINDRE SA RÉVERBÉRATION. Une partition tirée d'un MIDI s'arrête à sa dernière
    // note, ici à 2 s, et la queue y était coupée net ; décision de Fabien du 2026-12-06, chaque note
    // de la formule tient la pièce ouverte trois secondes par `xtratim 3`.
    const bus = rendus.find((r) => r.id === "reverbe-bus");
    expect.soft(bus?.duree, "reverbe-bus : la pièce s'arrête avec la dernière note").toBeGreaterThan(4.5);
    expect.soft(bus?.queue, "reverbe-bus : la queue de réverbération est coupée net").toBeLessThan(-60);
    // LA CORDE S'ÉTOUFFE EN 0,1 s à la fin de la note, décision de Fabien du 2026-12-06 : elle se coupait
    // net, à 22 dB environ sous sa crête. Le seuil ne demandait que 10 dB de chute sur la fin, parce que
    // le rendu perdait alors le reste de son dernier tampon, ici 10 des 100 ms du relâchement. Il va
    // jusqu'au bout depuis le 2026-12-08 (voir « le rendu va jusqu'à la fin de la partition ») : la fin
    // tombe à 25,6 dB, et le seuil en demande 20.
    const corde = rendus.find((r) => r.id === "karplus");
    expect.soft(corde?.fin, "karplus : la corde se coupe net à la fin de la note").toBeLessThan(-20);
  });

  // LE RENDU VA JUSQU'À LA FIN DE LA PARTITION, relevé le 2026-12-06 et corrigé le 2026-12-08. Il
  // s'arrêtait au multiple de 2 048 trames qui la précède : `cleanup()` écrit le dernier tampon, puis le
  // WAV y réécrivait son en-tête, ce qui vide le fichier dans le système de fichiers de
  // `@csound/browser` ; on le lisait donc avant, sans ce tampon. La sortie est désormais brute et lue
  // après. Csound arrête la partition au cycle de contrôle le plus proche, 32 trames ici : un sinus doit
  // durer ce compte-là, et sonner jusqu'à sa dernière trame, en mono comme en stéréo.
  test("le rendu va jusqu'à la fin de la partition, au cycle de contrôle près", async ({ page }) => {
    test.setTimeout(120_000);
    const rendus = await page.evaluate(async (m) => {
      const { construireCsd, rendreCsd } = await import(/* @vite-ignore */ m.csound);
      const sortie: { canaux: number; duree: number; erreur: string | null; trames: number; attendues: number; finale: number }[] = [];
      for (const canaux of [1, 2]) {
        for (const duree of [1, 1.03, 0.7]) {
          const orchestre = canaux === 1 ? "instr 1\n  out oscili(0.5, 440)\nendin"
            : "instr 1\n  a1 oscili 0.5, 440\n  outs a1, -a1\nendin";
          const r = await rendreCsd(construireCsd({ orchestre, partition: `i1 0 ${duree}`, nchnls: canaux, ksmps: 32 }));
          const b = r.audio as AudioBuffer | null;
          let finale = 0;
          for (let c = 0; b && c < b.numberOfChannels; c++) {
            for (const x of b.getChannelData(c).subarray(b.length - 32)) finale = Math.max(finale, Math.abs(x));
          }
          sortie.push({ canaux, duree, erreur: r.erreur, trames: b?.length ?? 0,
            attendues: b ? Math.round((duree * b.sampleRate) / 32) * 32 : -1, finale });
        }
      }
      return sortie;
    }, MODULES);
    console.log(`fin du rendu : ${JSON.stringify(rendus)}`);
    for (const r of rendus) {
      const nom = `${r.canaux === 1 ? "mono" : "stéréo"}, ${r.duree} s`;
      expect.soft(r.erreur, `${nom} : refusé`).toBeNull();
      expect.soft(r.trames, `${nom} : le rendu s'arrête avant la fin de la partition`).toBe(r.attendues);
      expect.soft(r.finale, `${nom} : les 32 dernières trames sont muettes`).toBeGreaterThan(0.1);
    }
  });

  // CSOUND CALCULE À LA FRÉQUENCE DU PROJET, décision de Fabien du 2026-12-06. Livré à lui-même,
  // `@csound/browser` se créait un contexte à la fréquence de la carte son, 48 kHz ici, et le décodeur
  // du navigateur portait ensuite son rendu à celle du projet : le son dépendait de la machine. Chaque
  // cas part d'une page neuve, donc d'une instance neuve, qui doit imprimer « sr = » la fréquence du
  // projet. Puis le projet change de fréquence et l'instance reste : le rendu doit arriver à la
  // nouvelle, porté par le rééchantillonneur d'Attic, un sinus de 1 kHz à sa hauteur et à son niveau.
  for (const [projet, ensuite] of [[44100, 48000], [48000, 44100]] as const) {
    test(`Csound calcule à ${projet} Hz quand le projet y est, et porte son rendu quand il en change`, async ({ page }) => {
      test.setTimeout(120_000);
      const r = await page.evaluate(async ({ m, projet, ensuite }) => {
        const { construireCsd, rendreCsd } = await import(/* @vite-ignore */ m.csound);
        const { publierFrequenceDeTravail } = await import(/* @vite-ignore */ m.frequence);
        const orchestre = ["instr 1", "  asig oscili 0.5, 1000", "  out asig", "endin"].join(String.fromCharCode(10));
        const rendre = async () => {
          const res = await rendreCsd(construireCsd({ orchestre, partition: "i1 0 1", nchnls: 1, graine: 1 }));
          const b = res.audio as AudioBuffer | null;
          const sr = (res.messages as string[]).join(" ").match(/sr = (\d+)/)?.[1];
          // Sur 0,1-0,9 s, loin des bords : la hauteur par les passages par zéro montants, interpolés,
          // et la crête.
          let hz = 0, crete = 0;
          if (b) {
            const d = b.getChannelData(0), fe = b.sampleRate;
            let premier = -1, dernier = -1, n = 0;
            for (let i = Math.round(0.1 * fe); i < Math.round(0.9 * fe); i++) {
              crete = Math.max(crete, Math.abs(d[i]));
              if (d[i - 1] < 0 && d[i] >= 0) {
                const t = i - 1 + d[i - 1] / (d[i - 1] - d[i]);
                if (premier < 0) premier = t; else n++;
                dernier = t;
              }
            }
            hz = (n * fe) / (dernier - premier);
          }
          return { erreur: res.erreur ?? null, sr: sr ? Number(sr) : null, fe: b?.sampleRate ?? null, hz, crete };
        };
        publierFrequenceDeTravail(projet);
        const avant = await rendre();
        publierFrequenceDeTravail(ensuite);
        const apres = await rendre();
        return { avant, apres };
      }, { m: MODULES, projet, ensuite });
      console.log(`csound à ${projet} puis ${ensuite} : ${JSON.stringify(r)}`);
      expect.soft(r.avant.erreur).toBeNull();
      expect.soft(r.avant.sr, "Csound ne calcule pas à la fréquence du projet").toBe(projet);
      expect.soft(r.avant.fe).toBe(projet);
      expect.soft(Math.abs(r.avant.hz - 1000), "hauteur à la fréquence du projet").toBeLessThan(0.01);
      expect.soft(r.apres.erreur).toBeNull();
      expect.soft(r.apres.sr, "l'instance a changé de fréquence").toBe(projet);
      expect.soft(r.apres.fe, "le rendu n'est pas porté à la nouvelle fréquence du projet").toBe(ensuite);
      expect.soft(Math.abs(r.apres.hz - 1000), "hauteur après le portage").toBeLessThan(0.01);
      expect.soft(Math.abs(r.apres.crete - 0.5), "niveau après le portage").toBeLessThan(0.005);
    });
  }

  // L'ENTRÉE AUDIO DU NŒUD « CSOUND » SERT, et cette épreuve le tient. Fabien a demandé le 2026-11-27
  // si elle servait à quelque chose ; le son y arrive comme un fichier, « entree1.wav », que l'orchestre
  // lit par `diskin2` ou la partition par une table GEN01. Un sinus de 440 Hz doit en ressortir tel
  // quel, à sa hauteur bien que Csound tourne à sa propre fréquence, et un MIDI doit pouvoir le jouer
  // transposé. Un programme qui le lit sans son branché est refusé, le fichier nommé.
  test("le son branché sur l'entrée Audio du nœud Csound arrive dans l'orchestre", async ({ page }) => {
    test.setTimeout(300_000);
    const r = await page.evaluate(async (m) => {
      const { lancerFiche } = await import(/* @vite-ignore */ m.lancer);
      const { registre } = await import(/* @vite-ignore */ m.registre);
      const { notesVersFichierMidi } = await import(/* @vite-ignore */ m.midi);
      const sr = 44100;
      const son = new AudioBuffer({ numberOfChannels: 1, length: sr, sampleRate: sr });
      son.copyToChannel(Float32Array.from({ length: sr }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / sr)), 0);
      /**
       * Hauteur par passages à zéro, et corrélation au sinus d'entrée, de `de` à `a` secondes. Le sinus
       * de référence est recalculé à la fréquence de la sortie, qui n'est pas forcément celle du son.
       */
      const mesure = (b: AudioBuffer | null, de: number, a: number) => {
        if (!b) return null;
        const d = b.getChannelData(0), fe = b.sampleRate;
        const i0 = Math.round(de * fe), i1 = Math.round(a * fe);
        let p = 0, xy = 0, xx = 0, yy = 0;
        for (let i = i0 + 1; i < i1; i++) if ((d[i - 1] < 0) !== (d[i] < 0)) p++;
        for (let i = i0; i < i1; i++) {
          const s = Math.sin(2 * Math.PI * 440 * i / fe);
          xy += d[i] * s; xx += d[i] * d[i]; yy += s * s;
        }
        return { hertz: p / 2 / (a - de), correlation: xy / Math.sqrt(xx * yy || 1) };
      };
      const NL = String.fromCharCode(10);
      const instr = (...l: string[]) => ["instr 1", ...l, "endin"].join(NL);
      const csound = (reglages: Record<string, string>, entrees: unknown[]) => lancerFiche(registre.trouverDef("csound"), reglages, { entrees });
      const diskin = await csound({ Orchestre: instr("  a1 diskin2 \"entree1.wav\", 1", "  out a1"), Partition: "i1 0 1" }, [son, null, null, null]);
      const table = await csound({ Orchestre: instr("  a1 loscil 0.5, 1, 1, 1, 0", "  out a1"), Partition: `f1 0 0 1 "entree1.wav" 0 0 0${NL}i1 0 1` }, [son, null, null, null]);
      const midi = notesVersFichierMidi([{ note: 69, velocite: 127, debut: 0, fin: 0.8 }, { note: 81, velocite: 127, debut: 1, fin: 1.8 }], 120);
      const echantillonneur = await csound({ Orchestre: instr("  a1 diskin2 \"entree1.wav\", p4 / 440", "  out a1 * p5") }, [son, midi, null, null]);
      const sansSon = await csound({ Orchestre: instr("  a1 diskin2 \"entree1.wav\", 1", "  out a1"), Partition: "i1 0 1" }, [null, null, null, null]);
      return {
        diskin: { message: diskin.message, m: mesure(diskin.valeurs[0] as AudioBuffer, 0.1, 0.9) },
        table: { message: table.message, m: mesure(table.valeurs[0] as AudioBuffer, 0.1, 0.9) },
        echantillonneur: {
          message: echantillonneur.message,
          note1: mesure(echantillonneur.valeurs[0] as AudioBuffer, 0.1, 0.7),
          // Transposé d'une octave, le son d'une seconde se lit en une demi-seconde : de 1 à 1,5 s.
          note2: mesure(echantillonneur.valeurs[0] as AudioBuffer, 1.05, 1.45),
        },
        sansSon: { message: sansSon.message, erreur: sansSon.erreurRendue },
      };
    }, MODULES);
    for (const cas of ["diskin", "table"] as const) {
      expect(r[cas].m, `${cas} : ${r[cas].message}`).not.toBeNull();
      // Un passage à zéro de plus ou de moins vaut 0,6 Hz sur 0,8 s : deux hertz de marge.
      expect(Math.abs(r[cas].m!.hertz - 440), cas).toBeLessThan(2);
      expect(r[cas].m!.correlation, cas).toBeGreaterThan(0.999);
      expect(r[cas].message, cas).not.toContain("jamais lu");
    }
    expect(Math.abs((r.echantillonneur.note1?.hertz ?? 0) - 440), r.echantillonneur.message).toBeLessThan(2);
    expect(Math.abs((r.echantillonneur.note2?.hertz ?? 0) - 880), r.echantillonneur.message).toBeLessThan(3);
    expect(r.sansSon.erreur).toBe(true);
    expect(r.sansSon.message).toContain("entree1.wav");
  });
});
