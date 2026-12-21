// public/journal.js — Le script de la fenêtre du journal (voir `journal.html`).
//
// QUATRE MODES, du moins au plus bavard : chaque mode montre son niveau et tous ceux d'avant.
// Décision de Fabien du 2026-12-12. « Avertissements » est le mode d'ouverture ; le dernier choisi
// est retenu d'une ouverture à l'autre.
//
// TOUT TEXTE ENTRE PAR `textContent`, jamais par `innerHTML` : un message d'erreur ou une ligne de
// console peut porter du balisage, et il doit s'afficher, pas s'exécuter.
//
// LES FORMES QU'IL REÇOIT SONT CELLES DU PRINCIPAL, déclarées une fois dans `types/ponts-des-pages.ts`.
/** @typedef {import("../types/ponts-des-pages").PontDuJournal} PontDuJournal */
/** @typedef {import("../types/ponts-des-pages").EntreeDuJournal} EntreeDuJournal */
/** @typedef {import("../types/ponts-des-pages").NiveauDuJournal} NiveauDuJournal */
/** @typedef {import("../types/ponts-des-pages").ThemeDAttic} ThemeDAttic */
"use strict";
(function () {
  const RANG = { erreur: 0, avertissement: 1, info: 2, detail: 3 };
  const SIGNE = { erreur: "✕", avertissement: "▲", info: "●", detail: "·" };
  const CLE_MODE = "attic-journal-mode";
  // ABSENT quand la page est ouverte hors de sa fenêtre : `demarrer` s'arrête alors.
  const api = /** @type {Window & { journal?: PontDuJournal }} */ (window).journal;
  // LES ÉLÉMENTS DE `journal.html`, qui ne se charge pas sans eux.
  const liste = /** @type {HTMLElement} */ (document.getElementById("liste"));
  const compte = /** @type {HTMLElement} */ (document.getElementById("compte"));

  /** @type {Record<string, string>} */
  let textes = {};
  let langue = "fr";
  /** @type {EntreeDuJournal[]} */
  let entrees = [];
  /** @type {NiveauDuJournal} */
  let mode = "avertissement";
  /** @type {Set<number>} */
  const ouvertes = new Set();
  try {
    // RIEN DE RETENU donne `null`, que `in` lit « null » : ce n'est pas un niveau.
    const retenu = /** @type {string} */ (localStorage.getItem(CLE_MODE));
    if (retenu in RANG) mode = /** @type {NiveauDuJournal} */ (retenu);
  } catch { /* stockage refusé : le mode d'ouverture */ }

  /**
   * @param {string} cle
   * @param {Record<string, unknown>} [valeurs]
   */
  const t = (cle, valeurs) => {
    const modele = Object.prototype.hasOwnProperty.call(textes, cle) ? textes[cle] : cle;
    if (!valeurs) return modele;
    return modele.replace(/\{(\w+)\}/g, (tout, nom) => (nom in valeurs ? String(valeurs[nom]) : tout));
  };

  /**
   * La phrase d'une entrée dans la langue de la fenêtre, ou sa forme écrite quand elle n'a pas de clé.
   * @param {EntreeDuJournal} e
   */
  const phrase = (e) => {
    if (!e.cle || !Object.prototype.hasOwnProperty.call(textes, e.cle)) return e.message;
    /** @type {Record<string, unknown>} */
    const valeurs = Object.assign({}, e.valeurs || {});
    const raison = `raison.${valeurs.raison}`;
    if (valeurs.raison !== undefined && Object.prototype.hasOwnProperty.call(textes, raison)) valeurs.raison = textes[raison];
    return t(e.cle, valeurs);
  };

  const aujourdhui = new Date().toDateString();
  const heure = (/** @type {string} */ iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const h = d.toLocaleTimeString(langue, { hour12: false });
    return d.toDateString() === aujourdhui ? h : `${d.toLocaleDateString(langue)} ${h}`;
  };

  const visible = (/** @type {EntreeDuJournal} */ e) => RANG[e.niveau] <= RANG[mode];

  const morceau = (/** @type {string} */ classe, /** @type {string} */ texte) => {
    const s = document.createElement("span");
    s.className = classe;
    s.textContent = texte;
    return s;
  };

  /**
   * @param {EntreeDuJournal} e
   * @returns {HTMLDivElement}
   */
  function ligne(e) {
    const div = document.createElement("div");
    div.className = `ligne ${e.niveau}${e.anterieure ? " anterieure" : ""}`;
    const source = t(`page.source.${e.source}`);
    div.append(
      morceau("heure", heure(e.t)),
      morceau("signe", SIGNE[e.niveau] || ""),
      morceau("source", e.anterieure ? `${source} · ${t("page.anterieure")}` : source),
      morceau("message", phrase(e)),
    );
    if (e.pile) {
      div.classList.add("a-pile");
      div.title = t("page.pile");
      div.tabIndex = 0;
      const basculer = () => {
        if (ouvertes.has(e.n)) ouvertes.delete(e.n); else ouvertes.add(e.n);
        div.replaceWith(ligne(e));
      };
      div.addEventListener("click", basculer);
      div.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); basculer(); } });
      if (mode === "detail" || ouvertes.has(e.n)) {
        const pre = document.createElement("pre");
        pre.textContent = e.pile;
        div.append(pre);
      }
    }
    return div;
  }

  const enBas = () => liste.scrollHeight - liste.scrollTop - liste.clientHeight < 24;

  function compter() {
    compte.textContent = t("page.compte", { n: entrees.filter(visible).length, total: entrees.length });
  }

  function rendre() {
    const fragment = document.createDocumentFragment();
    const montrees = entrees.filter(visible);
    for (const e of montrees) fragment.append(ligne(e));
    if (montrees.length === 0) fragment.append(morceau("vide", t("page.vide")));
    liste.replaceChildren(fragment);
    liste.scrollTop = liste.scrollHeight;
    compter();
  }

  /** @param {EntreeDuJournal} e */
  function ajouter(e) {
    entrees.push(e);
    if (visible(e)) {
      const descendre = enBas();
      const vide = liste.querySelector(".vide");
      if (vide) vide.remove();
      liste.append(ligne(e));
      if (descendre) liste.scrollTop = liste.scrollHeight;
    }
    compter();
  }

  function poserLesModes() {
    const conteneur = /** @type {HTMLElement} */ (document.getElementById("modes"));
    conteneur.setAttribute("aria-label", t("page.mode"));
    conteneur.replaceChildren();
    for (const niveau of /** @type {NiveauDuJournal[]} */ (Object.keys(RANG))) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = t(`page.mode.${niveau}`);
      b.setAttribute("aria-pressed", String(niveau === mode));
      b.addEventListener("click", () => {
        mode = niveau;
        try { localStorage.setItem(CLE_MODE, mode); } catch { /* stockage refusé */ }
        for (const autre of conteneur.children) autre.setAttribute("aria-pressed", String(autre === b));
        rendre();
      });
      conteneur.append(b);
    }
  }

  function texteACopier() {
    return entrees.filter(visible).map((e) => {
      const tete = `${e.t}  ${e.niveau}  ${e.source}  ${phrase(e)}`;
      return e.pile && (mode === "detail" || ouvertes.has(e.n)) ? `${tete}\n${e.pile}` : tete;
    }).join("\n");
  }

  async function demarrer() {
    if (!api) return;
    // L'ABONNEMENT AVANT LA LECTURE, puis les doublons écartés par leur numéro : une entrée arrivée
    // entre les deux ne se perd pas.
    /** @type {EntreeDuJournal[]} */
    const enAttente = [];
    let pret = false;
    // ET LES EFFACÉES PAR LE MÊME NUMÉRO : rien ne dit que la réponse à « Vider » et les envois du principal
    // arrivent dans l'ordre où ils sont partis.
    let effaceJusqua = 0;
    api.surEntree((e) => {
      if (!pret) enAttente.push(e);
      else if (e.n > effaceJusqua && !entrees.some((x) => x.n === e.n)) ajouter(e);
    });
    // LES COULEURS DU THÈME DE LA PAGE D'ATTIC (D45-A), et le suivant s'il change, journal ouvert.
    const poserTheme = (/** @type {ThemeDAttic} */ theme) => {
      if (theme === "black") document.documentElement.dataset.theme = "black";
      else delete document.documentElement.dataset.theme;
    };
    api.surTheme?.(poserTheme);
    const etat = await api.etat();
    if (!etat) return;
    poserTheme(etat.theme);
    textes = etat.textes || {};
    langue = etat.langue || "fr";
    document.documentElement.lang = langue;
    document.title = t("page.titre");
    /** @type {HTMLElement} */ (document.getElementById("titre")).textContent = t("page.titre");
    const copier = /** @type {HTMLElement} */ (document.getElementById("copier"));
    copier.textContent = t("page.copier");
    copier.addEventListener("click", async () => {
      await api.copier(texteACopier());
      copier.textContent = t("page.copie");
      setTimeout(() => { copier.textContent = t("page.copier"); }, 1200);
    });
    const dossier = /** @type {HTMLElement} */ (document.getElementById("dossier"));
    dossier.textContent = t("page.dossier");
    dossier.addEventListener("click", () => api.ouvrirDossier());
    // LE PRINCIPAL DEMANDE, PUIS EFFACE ; la liste ne se vide que s'il l'a fait.
    const vider = /** @type {HTMLElement} */ (document.getElementById("vider"));
    vider.textContent = t("page.vider");
    vider.addEventListener("click", async () => {
      const jusqua = await api.vider();
      if (jusqua === null) return;
      effaceJusqua = jusqua;
      entrees = entrees.filter((e) => e.n > jusqua);
      rendre();
    });
    poserLesModes();
    entrees =Array.isArray(etat.entrees) ? etat.entrees : [];
    for (const e of enAttente) if (!entrees.some((x) => x.n === e.n)) entrees.push(e);
    pret = true;
    rendre();
  }

  demarrer();
})();
