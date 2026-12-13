"use strict";

// tests-e2e/electron-sans-application.cjs — Un Electron qui ne fait que démarrer : une fenêtre vide et
// cachée, aucun verrou d'instance, rien d'écrit.
//
// IL SERT À `lecteur-apercu-perdu-dans-application.spec.ts`, qui doit faire démarrer un second
// processus sur le profil d'une instance ouverte : Chromium y efface alors, au démarrage, les dossiers
// `blob_storage` des autres sessions. Une seconde instance d'Attic ne le fait plus depuis le verrou
// d'instance unique (D13-A, PR #631, `electron/instance-unique.cjs`) : mesuré le 2026-12-13, elle
// sort en 416 ms, code 0, et les 182 fichiers de blobs de la première restent en place. Ce processus-ci,
// sur le même profil, les efface tous.
const { app, BrowserWindow } = require("electron");

app.whenReady().then(() => new BrowserWindow({ show: false }).loadURL("about:blank"));
