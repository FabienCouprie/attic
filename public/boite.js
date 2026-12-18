// public/boite.js — Le script de la boîte du processus principal (voir `boite.html`, D42-A).
//
// ELLE SE CONDUIT COMME LA BOÎTE DU SYSTÈME QU'ELLE REMPLACE : le bouton par défaut a le focus et
// Entrée vaut le bouton qui l'a, Échap vaut le bouton d'annulation, Tab ne sort pas des boutons. Le
// principal ne la montre qu'une fois peinte, à sa hauteur : `prete` la lui dit.
//
// TOUT TEXTE ENTRE PAR `textContent`, jamais par `innerHTML` : une raison de plantage peut porter du
// balisage, et elle doit s'afficher, pas s'exécuter.
//
// LES FORMES QU'ELLE REÇOIT SONT CELLES DU PRINCIPAL, déclarées une fois dans `types/ponts-des-pages.ts`.
/** @typedef {import("../types/ponts-des-pages").PontDeLaBoite} PontDeLaBoite */
"use strict";
(function () {
  const api = /** @type {{ boite: PontDeLaBoite }} */ (/** @type {unknown} */ (window)).boite;
  // LES ÉLÉMENTS DE `boite.html`, qui ne se charge pas sans eux.
  const titre = /** @type {HTMLElement} */ (document.getElementById("titre"));
  const detail = /** @type {HTMLElement} */ (document.getElementById("detail"));
  const rang = /** @type {HTMLElement} */ (document.getElementById("boutons"));

  api.etat().then((e) => {
    if (!e) return;
    if (e.theme === "black") document.documentElement.dataset.theme = "black";
    document.documentElement.lang = e.langue === "en" ? "en" : "fr";
    if (e.genre === "warning") document.body.classList.add("avertissement");
    titre.textContent = e.message;
    detail.textContent = e.detail;

    let repondu = false;
    const repondre = (/** @type {number} */ i) => { if (!repondu) { repondu = true; void api.repondre(i); } };
    const boutons = e.boutons.map((libelle, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = libelle;
      if (i === e.defaut) b.className = "principal";
      b.addEventListener("click", () => repondre(i));
      rang.appendChild(b);
      return b;
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        repondre(e.annuler);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        const actif = /** @type {HTMLButtonElement} */ (document.activeElement);
        (boutons.includes(actif) ? actif : boutons[e.defaut])?.click();
      } else if (ev.key === "Tab") {
        ev.preventDefault();
        const i = boutons.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
        const pas = ev.shiftKey ? -1 : 1;
        boutons[(i + pas + boutons.length) % boutons.length]?.focus();
      }
    });

    (boutons[e.defaut] ?? boutons[0])?.focus();
    // LA HAUTEUR UNE FOIS LA PAGE PEINTE : deux images plus tard, la mise en page est faite.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      void api.prete(Math.ceil(document.body.getBoundingClientRect().height));
    }));
  }).catch(() => { /* le principal n'a pas répondu : il montrera la boîte du système */ });
})();
