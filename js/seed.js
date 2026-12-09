// Starter words so the app is usable on first launch. Parents replace the
// emoji placeholders with family photos in the parent area.
import { get, put, saveWord } from './db.js';

const SEED = [
  ['mall', 'Places', '🏬'],
  ['Kidzoona', 'Places', '🧸'],
  ['Kinder City', 'Places', '🎠'],
  ['Timezone', 'Places', '🕹️'],
  ['home', 'Places', '🏠'],
  ['Seda', 'Hotels', '🏨'],
  ['Ascott', 'Hotels', '🏢'],
  ['pool', 'Hotels', '🏊'],
  ['rice', 'Food', '🍚'],
  ['chicken', 'Food', '🍗'],
  ['noodles', 'Food', '🍜'],
  ['pasta', 'Food', '🍝'],
  ['marbles', 'Play', '🔵'],
  ['race cars', 'Play', '🏎️'],
  ['arcade', 'Play', '👾'],
  ['Papa', 'People', '👨'],
  ['Mama', 'People', '👩'],
  ['swim', 'Actions', '🏊'],
  ['eat', 'Actions', '🍽️'],
  ['jump', 'Actions', '🤸'],
];

export async function seedIfEmpty() {
  if (await get('kv', 'seeded')) return;
  for (const [text, category, emoji] of SEED) {
    await saveWord({ text, category, emoji });
  }
  await put('kv', true, 'seeded');
}
