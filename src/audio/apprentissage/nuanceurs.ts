// audio/apprentissage/nuanceurs.ts — Les programmes que la carte graphique exécute pour apprendre.
//
// ÉCRITS À LA MAIN, chacun avec sa passe arrière : il n'y a pas de bibliothèque derrière, et c'est ce
// qui permet d'apprendre sans Python ni nouvelle dépendance. Une ligne d'une matrice vaut un jeton d'un
// extrait ; les lignes d'un lot se suivent. Les gradients sont prouvés contre des différences finies
// dans Electron, par `tests-e2e/apprentissage-moteur.spec.ts` : aucun essai sous node ne peut les lire.
//
// LE PRODUIT DE MATRICES PAR BLOCS DE 32 est tout le prix du calcul. Chaque groupe de 64 invocations
// charge un bloc de chaque matrice en mémoire partagée, puis le multiplie ; relire la mémoire de la
// carte à chaque produit coûtait plusieurs fois plus.

import { BRUIT, LARGEUR_LUE, RETRAIT } from "./idee";
import { COUDE, SANS_JEU, SORTIES_DU_JEU } from "./jeu";

/** Le produit C = échelle × A × B, par lots et par têtes d'attention, avec cumul au besoin. */
export const PRODUIT = /* wgsl */ `
struct U { lignes:u32, cols:u32, dedans:u32, lots:u32,  ai:u32, ak:u32, a1:u32, a2:u32,  bk:u32, bj:u32, b1:u32, b2:u32,  ci:u32, cj:u32, c1:u32, c2:u32,  tetes:u32, cumul:u32, ech:f32, z:u32 }
@group(0) @binding(0) var<storage,read> A:array<f32>;
@group(0) @binding(1) var<storage,read> B:array<f32>;
@group(0) @binding(2) var<storage,read_write> C:array<f32>;
@group(0) @binding(3) var<uniform> u:U;
var<workgroup> ta:array<array<vec4f,8>,32>;
var<workgroup> tb:array<array<vec4f,8>,32>;
@compute @workgroup_size(8,8,1)
fn main(@builtin(workgroup_id) w:vec3u, @builtin(local_invocation_id) l:vec3u) {
  let lot = w.z / u.tetes; let tete = w.z % u.tetes;
  let oa = lot*u.a1 + tete*u.a2; let ob = lot*u.b1 + tete*u.b2; let oc = lot*u.c1 + tete*u.c2;
  let r0 = w.x*32u; let c0 = w.y*32u;
  var acc:array<vec4f,4>;
  for (var k0 = 0u; k0 < u.dedans; k0 += 32u) {
    for (var i = 0u; i < 4u; i++) {
      let li = l.x*4u + i; let r = r0 + li; let c = c0 + li; let k = k0 + l.y*4u;
      var va = vec4f(0.0); var vb = vec4f(0.0);
      if (r < u.lignes) { let o = oa + r*u.ai; for (var q = 0u; q < 4u; q++) { if (k+q < u.dedans) { va[q] = A[o + (k+q)*u.ak]; } } }
      if (c < u.cols) { let o = ob + c*u.bj; for (var q = 0u; q < 4u; q++) { if (k+q < u.dedans) { vb[q] = B[o + (k+q)*u.bk]; } } }
      ta[li][l.y] = va; tb[li][l.y] = vb;
    }
    workgroupBarrier();
    for (var kk = 0u; kk < 8u; kk++) {
      let b0 = tb[l.y*4u][kk]; let b1 = tb[l.y*4u+1u][kk]; let b2 = tb[l.y*4u+2u][kk]; let b3 = tb[l.y*4u+3u][kk];
      for (var i = 0u; i < 4u; i++) { let a = ta[l.x*4u+i][kk]; acc[i] += vec4f(dot(a,b0), dot(a,b1), dot(a,b2), dot(a,b3)); }
    }
    workgroupBarrier();
  }
  for (var i = 0u; i < 4u; i++) { let r = r0 + l.x*4u + i; if (r >= u.lignes) { continue; }
    for (var j = 0u; j < 4u; j++) { let c = c0 + l.y*4u + j; if (c >= u.cols) { continue; }
      let o = oc + r*u.ci + c*u.cj; let v = acc[i][j]*u.ech;
      if (u.cumul == 1u) { C[o] += v; } else { C[o] = v; } } }
}`;

type Liaison = [nom: string, mode: "read" | "read_write", type?: "u32"];
const L = "read" as const, E = "read_write" as const;

const REGLAGES = "struct U { n:u32, d:u32, a:u32, b:u32, x:f32, y:f32, z:f32, w:f32 }\n";
const declarer = (liaisons: Liaison[]) => liaisons
  .map(([nom, mode, type]) => [nom, mode, type ?? "f32"])
  .map(([nom, mode, type], i) => `@group(0) @binding(${i}) var<storage,${mode}> ${nom}:array<${type}>;`)
  .concat(`@group(0) @binding(${liaisons.length}) var<uniform> u:U;`).join("\n");

/** Une invocation par case, ou par ligne : `i` est son rang. */
const parCase = (liaisons: Liaison[], corps: string) => `${REGLAGES}${declarer(liaisons)}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u) { let i = g.x + g.y*2097152u;
${corps}
}`;

/** Un groupe de 64 invocations par ligne d'attention : `o` son début, `p` sa place, `l` l'invocation. */
const parLigne = (liaisons: Liaison[], communs: string, corps: string) => `${REGLAGES}${declarer(liaisons)}
${communs}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) w:vec3u, @builtin(local_invocation_index) l:u32) { let i = w.x + w.y*32768u; let o = i*u.d; let p = i%u.d;
${corps}
}`;

/** Le nombre de lignes d'attention ou de cases qu'un envoi couvre en largeur. */
export const GROUPES_EN_LARGEUR = 32768;

export const NUANCEURS = {
  /** Chaque jeton devient sa ligne de la table, plus celle de sa place. */
  plonger: parCase([["t", L, "u32"], ["E", L], ["P", L], ["x", E]],
    `if (i >= u.n) {return;} let r = i/u.d; let j = i%u.d; x[i] = E[t[r]*u.d+j] + P[(r%u.a)*u.d+j];`),
  /** y = x / moyenne quadratique(x) × gain, une ligne par invocation. */
  norme: parCase([["x", L], ["q", L], ["y", E]],
    `if (i >= u.n) {return;} let o = i*u.d; var s = 0.0; for (var j=0u;j<u.d;j++){ let v=x[o+j]; s+=v*v; } let r = 1.0/sqrt(s/f32(u.d)+1e-6); for (var j=0u;j<u.d;j++){ y[o+j]=x[o+j]*r*q[j]; }`),
  normeArriere: parCase([["x", L], ["q", L], ["dy", L], ["dx", E]],
    `if (i >= u.n) {return;} let o = i*u.d; var s = 0.0; var c = 0.0; for (var j=0u;j<u.d;j++){ let v=x[o+j]; s+=v*v; c+=dy[o+j]*q[j]*v; } let r = 1.0/sqrt(s/f32(u.d)+1e-6); let k = c*r*r*r/f32(u.d); for (var j=0u;j<u.d;j++){ dx[o+j] += dy[o+j]*q[j]*r - x[o+j]*k; }`),
  gainArriere: parCase([["y", L], ["q", L], ["dy", L], ["dq", E]],
    `if (i >= u.d) {return;} var s = 0.0; for (var r=0u;r<u.n;r++){ s += dy[r*u.d+i]*y[r*u.d+i]; } dq[i] = s/q[i];`),
  /** L'attention tournée vers le passé, sur place : une place ne voit que celles d'avant. */
  douceur: parLigne([["s", E]], `var<workgroup> pm:array<f32,64>; var<workgroup> ps:array<f32,64>;`, `
    var m = -1e30; for (var j=l;j<=p;j+=64u){ m = max(m, s[o+j]); } pm[l]=m; workgroupBarrier(); m=-1e30; for (var q=0u;q<64u;q++){ m=max(m,pm[q]); }
    var t = 0.0; for (var j=l;j<u.d;j+=64u){ if (j<=p) { let e=exp(s[o+j]-m); s[o+j]=e; t+=e; } else { s[o+j]=0.0; } } ps[l]=t; workgroupBarrier(); t=0.0; for (var q=0u;q<64u;q++){ t+=ps[q]; }
    for (var j=l;j<=p;j+=64u){ if (j<u.d) { s[o+j] = s[o+j]/t; } }`),
  douceurArriere: parLigne([["a", L], ["ds", E]], `var<workgroup> ps:array<f32,64>;`, `
    var t = 0.0; for (var j=l;j<=p;j+=64u){ t += a[o+j]*ds[o+j]; } ps[l]=t; workgroupBarrier(); t=0.0; for (var q=0u;q<64u;q++){ t+=ps[q]; }
    for (var j=l;j<u.d;j+=64u){ ds[o+j] = a[o+j]*(ds[o+j]-t); }`),
  redresser: parCase([["x", E]], `if (i >= u.n) {return;} x[i] = max(x[i], 0.0);`),
  redresserArriere: parCase([["x", L], ["dx", E]], `if (i >= u.n) {return;} if (x[i] <= 0.0) { dx[i] = 0.0; }`),
  ajouter: parCase([["x", L], ["y", L], ["z", E]], `if (i >= u.n) {return;} z[i] = x[i] + y[i];`),
  /**
   * La perte et son gradient, sur place. Une cible à 0xffffffff est muette ; les 16 bits du haut d'une
   * cible portent son poids, zéro valant un : c'est par eux que la fiche pèse plus que les notes.
   */
  croisee: parCase([["l", E], ["c", L, "u32"], ["p", E]],
    `if (i >= u.n) {return;} let o = i*u.d; if (c[i] == 0xffffffffu) { p[i]=0.0; for (var j=0u;j<u.d;j++){ l[o+j]=0.0; } return; } let k = c[i] & 0xffffu; let po = f32(max(1u, c[i] >> 16u)); var m = -1e30; for (var j=0u;j<u.d;j++){ m = max(m, l[o+j]); } var t = 0.0; for (var j=0u;j<u.d;j++){ t += exp(l[o+j]-m); } p[i] = log(t) + m - l[o+k]; for (var j=0u;j<u.d;j++){ var g1 = exp(l[o+j]-m)/t; if (j==k) { g1 -= 1.0; } l[o+j] = g1*u.x*po; }`),
  /**
   * La surprise du jeu et son gradient, sur place : pour la force puis le retard, une moyenne et un écart brut
   * dans `l`, la valeur jouée dans `c`. y et z sont les deux planchers. Les pertes se rangent après celles des
   * signes. Le même calcul que `surpriseDuJeu` de `jeu.ts`, où ses choix sont dits.
   */
  loiNormale: parCase([["l", E], ["c", L], ["p", E]],
    `if (i >= u.n) {return;} for (var k=0u;k<2u;k++){ let o = i*${SORTIES_DU_JEU}u+2u*k; let q = u.n+2u*i+k; let v = c[2u*i+k];
    if (v >= ${SANS_JEU / 2}) { p[q]=0.0; l[o]=0.0; l[o+1u]=0.0; continue; }
    let brut = l[o+1u]; let e = exp(clamp(brut, -20.0, 3.0)); let pl = select(u.y, u.z, k==1u); let s = pl+e; let r = (v-l[o])/s; let a = abs(r); let loin = a > ${COUDE}.0;
    p[q] = log(s/pl) + select(0.5*r*r, ${COUDE}.0*(a-${COUDE / 2}.0), loin);
    l[o] = -clamp(r, -${COUDE}.0, ${COUDE}.0)/s*u.x;
    l[o+1u] = select((1.0-min(a, ${COUDE}.0)*a)/s*e*u.x, 0.0, brut < -20.0 || brut > 3.0); }`),
  /**
   * L'idée de chaque extrait : ce qui a été lu, `h`, ramené à son échelle comme par `aLEchelle`, plus le hasard `e`.
   * Une seule invocation fait tout le lot : seize nombres et dix extraits ne valent pas mieux.
   *
   * En apprenant, une part x de la moyenne et des covariances du lot passe d'abord dans l'échelle gardée, `q` ; `R` en est
   * la racine. `b` donne à chaque extrait l'idée d'un autre, pour mesurer ce que la sienne lui apprenait.
   */
  tirerIdee: parCase([["h", L], ["f", L], ["e", L], ["z", E], ["q", E], ["R", E]],
    `if (i != 0u) {return;} let K = u.d;
    if (u.x > 0.0) { var n = 0.0; for (var b=0u;b<u.a;b++){ n += f[b]; } n = max(n, 1.0);
      for (var j=0u;j<K;j++){ var m = 0.0; for (var b=0u;b<u.a;b++){ m += f[b]*h[b*K+j]; } q[j] += u.x*(m/n-q[j]); }
      for (var j=0u;j<K;j++){ for (var k=0u;k<K;k++){ var c = 0.0; for (var b=0u;b<u.a;b++){ c += f[b]*(h[b*K+j]-q[j])*(h[b*K+k]-q[k]); } let o = K+j*K+k; q[o] += u.x*(c/n-q[o]); } } }
    for (var j=0u;j<K;j++){ for (var k=0u;k<=j;k++){ var s = q[K+j*K+k]; if (j == k) { s *= 1.0+${RETRAIT}; } for (var p=0u;p<k;p++){ s -= R[j*K+p]*R[k*K+p]; }
      if (j == k) { R[j*K+k] = sqrt(max(s, 1e-12)); } else { R[j*K+k] = s/R[k*K+k]; } } }
    for (var b=0u;b<u.a;b++){ var r = (b+u.b)%u.a; if (f[b] > 0.0) { while (f[r] == 0.0) { r = (r+1u)%u.a; } }
      for (var k=0u;k<K;k++){ var s = h[r*K+k]-q[k]; for (var p=0u;p<k;p++){ s -= R[k*K+p]*z[b*K+p]; } z[b*K+k] = s/R[k*K+k]; }
      for (var k=0u;k<K;k++){ z[b*K+k] = f[b]*(${LARGEUR_LUE}*z[b*K+k] + ${BRUIT}*e[b*K+k]); } }`),
  /** Son gradient, un extrait par ligne ; l'échelle, elle, ne bouge pas. */
  ideeArriere: parCase([["R", L], ["f", L], ["dz", L], ["dh", E]],
    `if (i >= u.a) {return;} let o = i*u.d; for (var j=u.d;j>0u;j--){ let k = j-1u; var s = f[i]*${LARGEUR_LUE}*dz[o+k]; for (var p=j;p<u.d;p++){ s -= R[p*u.d+k]*dh[o+p]; } dh[o+k] = s/R[k*u.d+k]; }`),
  /** Le gradient de la table : pour chaque mot, la somme des lignes où il paraît. */
  tableArriere: parCase([["t", L, "u32"], ["dx", L], ["dE", E]],
    `if (i >= u.a*u.d) {return;} let v = i/u.d; let j = i%u.d; var s = 0.0; for (var r=0u;r<u.n;r++){ if (t[r]==v) { s += dx[r*u.d+j]; } } dE[i] += s;`),
  placeArriere: parCase([["dx", L], ["dP", E]],
    `if (i >= u.a*u.d) {return;} var s = 0.0; for (var b=0u;b<u.b;b++){ s += dx[b*u.a*u.d+i]; } dP[i] = s;`),
  /** Un pas d'AdamW : x le taux, y et z les deux corrections de départ, a la décroissance. */
  adam: parCase([["p", E], ["g1", L], ["m", E], ["v", E]],
    `if (i >= u.n) {return;} let gr = g1[i]; m[i] = 0.9*m[i]+0.1*gr; v[i] = 0.95*v[i]+0.05*gr*gr; p[i] -= u.x*( (m[i]/u.y)/(sqrt(v[i]/u.z)+1e-8) + u.w*p[i]);`),
} as const;

export type NomDeNuanceur = keyof typeof NUANCEURS | "produit";
