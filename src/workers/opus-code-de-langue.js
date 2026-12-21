// src/workers/opus-code-de-langue.js — Traduire par un modèle OPUS-MT qui sait plusieurs langues d'arrivée.
//
// Un tel modèle lit la langue voulue dans un code posé en tête du texte, `>>pt<<`. MESURÉ LE 2026-12-21 sur
// `opus-mt-en-ROMANCE` : Transformers.js 4.2.0 découpe ce code comme du texte (« ▁> », « > », « pt »…), le
// modèle ne le voit pas, et il répond dans un mélange d'espagnol et de français. Le vocabulaire porte
// pourtant le code entier, sous un numéro : c'est ce numéro qu'on pose ici, devant les jetons du texte.

/**
 * @param {{ tokenizer: any, model: any }} traducteur  le `pipeline("translation", …)` de Transformers.js ;
 * @param {string} texte
 * @param {string} code  par exemple `>>pt<<` ;
 * @param {new (type: string, donnees: BigInt64Array, forme: number[]) => any} Tensor  celui de la bibliothèque.
 * @returns {Promise<string>}
 */
export async function traduireVers(traducteur, texte, code, Tensor) {
  const { tokenizer, model } = traducteur;
  const [numero] = tokenizer.convert_tokens_to_ids([code]);
  // UN CODE INCONNU REND LE JETON « INCONNU », et la traduction partirait dans une langue au hasard.
  if (numero === undefined || numero === tokenizer.unk_token_id) throw new Error(`le modèle ne connaît pas la langue ${code}`);
  // La place du code se prend sur le texte : au-delà de sa longueur, le modèle échoue.
  const { input_ids } = tokenizer(texte, { truncation: true, max_length: tokenizer.model_max_length - 1 });
  const jetons = BigInt64Array.from([BigInt(numero), ...input_ids.data]);
  const forme = [1, jetons.length];
  const sortie = await model.generate({
    input_ids: new Tensor("int64", jetons, forme),
    attention_mask: new Tensor("int64", new BigInt64Array(jetons.length).fill(1n), forme),
  });
  return tokenizer.batch_decode(sortie, { skip_special_tokens: true })[0] ?? "";
}
