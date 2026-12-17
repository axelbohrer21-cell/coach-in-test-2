import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeGroupSeriesUpdate } from './group-series-update.js';

test('successful series and future sessions are reported as complete', () => {
  assert.deepEqual(summarizeGroupSeriesUpdate([{seriesUpdated:true,futureSessionsUpdated:true}]), {
    kind:'success', message:'Créneau(x) collectif(s) et séances futures actualisés.'
  });
});

test('a saved series with failed future synchronization is reported as partial', () => {
  const result=summarizeGroupSeriesUpdate([{seriesUpdated:true,futureSessionsUpdated:false}]);
  assert.equal(result.kind,'warning');
  assert.match(result.message,/séances futures n’ont pas toutes été actualisées/);
});

test('mixed results identify partially saved grouped slots', () => {
  const result=summarizeGroupSeriesUpdate([
    {seriesUpdated:true,futureSessionsUpdated:true},
    {seriesUpdated:false,futureSessionsUpdated:false}
  ]);
  assert.equal(result.kind,'warning');
  assert.match(result.message,/1\/2 créneau/);
});

test('no saved series is a failure', () => {
  assert.equal(summarizeGroupSeriesUpdate([{seriesUpdated:false}]).kind,'failure');
});
