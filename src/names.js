/*
 * Names a conversation after its most telling words, without any AI. It doesn't understand the
 * text: it drops common words, and prefers names, files and whatever is repeated.
 */

const COMMON = new Set(`
a about above after again all already also always am an and another any anything are around as ask at away back be because been
before being below best better between both but by call can cannot check come could create current did different do does doesn doing
don done down each either else enough even ever every everything explain find first fix following for from get getting give go going gonna good
got great had has have haven having he hello help her here hey hi him his how i if im in instead into is isn it its itself just keep kind know
last later least leave less let lets like little look looks lot made make makes making many may maybe me mean means might mine
more most much must my myself need needs never new next no not nothing now of off ok okay old on once one only open or other our
out over own please possible probably put read really remember review right run said same say see seem seems she should show since so some
something soon start still stuff such sure take tell than thank thanks that the their them then there these they thing things
think this those though through to too try trying two under until up update us use used using very want wanted was wasn
way we well were what whats when where which while who why will with within without won work working would write yeah yes yet you your
yours dont cant wont doesnt didnt isnt arent wasnt couldnt shouldnt wouldnt havent hasnt ive ill theres thats easy inside asking everytime
installed adding analyze instructions sentence words without

a acá ademas además ahora ahí al algo alguna algunas alguno algunos algún alli allí ante antes aplica aplicar aqui aquí armar así aun aunque aún ayuda
ayudame ayúdame bien bueno cada cambiar casi caso como con creo crea crear cual cuales cualquier cuando cuanto cuándo cuál cómo da dale
dame de debe deberia debería deberías decidir decime decir del demas demás desde despues después dice dime donde dos dónde e el ella ellas
ellos en entonces entre era eran es esa esas ese eso esos esta estaba estan estar estas este esto estos estoy está están falta
favor forma fue fuera ganas gracias gran gusta haber hace hacer haces hacia haga hago hasta hay haya haz he hemos hice hola hoy
igual ir la las le lee leer les listo lo los luego mas me mejor menos mi mis mira misma mismo mucho muy más mí nada necesito ni
ningun ninguna ninguno ningún no nos nosotros nuestro nuevo nueva nunca o otra otras otro otros para parece parte pasa pero
poco podamos podemos poder podes podria podrias podría podrías podés poner por porfa porque primero probar pueda puede pueden puedes puedo pues que quede queda
quiere quiero quisiera quizas quizás escucho apliquemos decidire decidiré notado agrega agregar agreguemos qué revisa revisar se sea segun según ser si sido siempre siendo sin sobre solo son su sucede sus suyo
sé sí sólo tal tambien también tampoco tan tanto te tenemos tener tengo tenia tenía ti tiene tienen toda todas todavia
todavía todo todos tu tus un una unas uno unos usa usar va vamos van ver vez vos voy y ya yo él
`.trim().split(/\s+/));

const MAX_WORDS = 4;
const MAX_LENGTH = 36;
const PROMPTS = 3; // Later ones don't change the name.

/** The words of a prompt worth considering, as [{ word, start }]. `start` says it begins a sentence. */
function words(prompt) {
  const text = prompt.slice(0, 1500).replace(/\p{Cc}/gu, ' ').replace(/^\s*\/[\w:-]+(?=\s|$)/, ' ') // A command such as /plan.
    .replace(/<\/?[a-z_]+[^>]*>/gi, ' ').replace(/```[^]*?(```|$)/g, ' ').replace(/\b\w+:\/\/\S+/g, ' ');
  let start = true;
  return text.split(/\s+/).flatMap((piece) => {
    const first = start;
    start = /[.!?:]["')\]]*$/.test(piece);
    const word = piece.split(/[\\/]/).findLast(Boolean) // The name at the end of a path.
      ?.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, '').replace(/['’](s|re|ll|ve|m|d|t)$/iu, '') ?? '';
    return word ? [{ word, start: first }] : [];
  });
}

/** Points for a word by how it's written. */
function look(word, start) {
  if (/\p{L}\.\p{L}{1,5}$/u.test(word) || /\p{Ll}\p{Lu}|_/u.test(word)) return 3; // A file, or a name from code.
  if (/^[\p{Lu}\p{N}]{2,}$/u.test(word) && /\p{Lu}/u.test(word)) return 3; // An acronym.
  if (/^\p{Lu}/u.test(word) && !start) return 2;
  return word.length > 5 ? 1 : 0;
}

const isTelling = (word) => {
  if (COMMON.has(word.toLowerCase()) || /^[\p{N}.,:-]+$/u.test(word)) return false;
  if (word.length > 24) return false; // Codes and keys, which shouldn't be on display either.
  return word.length > 2 || /^[\p{Lu}\p{N}]+$/u.test(word);
};

/** Names a conversation from its first prompts. Returns '' if nothing in them is telling. */
export function nameFrom(prompts) {
  const found = new Map();
  let place = 0;
  prompts.slice(0, PROMPTS).forEach((prompt, i) => {
    for (const { word, start } of words(prompt)) {
      place++;
      if (!isTelling(word)) continue;
      const key = word.toLowerCase();
      const seen = found.get(key) ?? { word, place, points: 0 };
      // The first mention counts most: more in the first prompt, and near its beginning.
      if (!seen.points) seen.points = look(word, start) + (i ? 0 : 2) + Math.max(0, 2 - place / 15);
      else seen.points += 1;
      found.set(key, seen);
    }
  });
  const chosen = [];
  let length = 0;
  for (const item of [...found.values()].sort((a, b) => b.points - a.points || a.place - b.place)) {
    if (chosen.length === MAX_WORDS) break;
    if (length + item.word.length + 1 > MAX_LENGTH) continue;
    length += item.word.length + 1;
    chosen.push(item);
  }
  const name = chosen.sort((a, b) => a.place - b.place).map((c) => c.word).join(' ');
  return /^\p{Ll}+( |$)/u.test(name) ? name[0].toUpperCase() + name.slice(1) : name;
}
