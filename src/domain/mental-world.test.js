import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../mental-preview/index.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../../mental-preview/mental-world.js', import.meta.url), 'utf8');

test('le moteur Mental est un JavaScript valide', () => {
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'mental-world.js' }));
});

test('la page charge le moteur externe attendu', () => {
  assert.match(html, /<script src="\/mental-preview\/mental-world\.js" defer><\/script>/);
  assert.doesNotMatch(html, /<script>\s*[^<]/i);
});

test('les trois missions principales restent présentes', () => {
  assert.match(script, /const missions=\[/);
  assert.match(script, /title:"La météo intérieure"/);
  assert.match(script, /title:"Les signaux cachés"/);
  assert.match(script, /title:"Traverser la tempête"/);
});

test('une seule délégation ouvre les missions', () => {
  assert.match(script, /Une seule délégation de clic évite les doubles ouvertures/);
  assert.doesNotMatch(script, /stop\.onclick\s*=/);
  assert.doesNotMatch(script, /stop\.addEventListener\(['"]click['"]/);
  const delegated = script.match(/const mentalMap=\$\('worldMap'\);[\s\S]*?\n\nfunction saveMentalTrace/);
  assert.ok(delegated, 'gestionnaire délégué de la carte présent');
  assert.equal((delegated[0].match(/openMission\(i\)/g) || []).length, 1);
});

test('les validations de progression échouent sans stockage disponible', () => {
  assert.match(script, /La sauvegarde de ta réponse a échoué/);
  assert.match(script, /Ta progression n’a pas pu être sauvegardée/);
  assert.match(script, /function commitMentalMission\([\s\S]*?catch\(e\)\{return \{ok:false,earned:0\}\}/);
});
