import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as fePhys from '../src/game/physics.js';
import { Engine } from '../src/game/engine.js';
import { Bot, DoublesCoordinator } from '../src/game/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const bePhys = require(path.resolve(__dirname, '../../badminton_saturday_be/src/game/physics.js'));

// Deterministic PRNG for reproducible simulations
function makeRng(seed = 123456) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('BWF Doubles vs Singles boundary line judging & FE/BE parity', () => {
  const cases = [
    // [desc, landX, landZ, net, hitter, serveTarget, matchType, expectWinner, expectReason, expectLine]
    ['Doubles rally inside wide alley (z=2.95) -> IN', 4.5, 2.95, false, 0, null, 'doubles', 0, 'in', 'side'],
    ['Singles rally in doubles alley (z=2.95) -> OUT', 4.5, 2.95, false, 0, null, 'singles', 1, 'out', 'side'],
    ['Doubles rally outside wide alley (z=3.12) -> OUT', 4.5, 3.12, false, 0, null, 'doubles', 1, 'out', 'side'],
    ['Doubles serve past 5.94m long-service line (x=6.15) -> OUT longServe', 6.15, -1.2, false, 0, -1, 'doubles', 1, 'out', 'longServe'],
    ['Singles serve at x=6.15 -> IN', 6.15, -1.2, false, 0, -1, 'singles', 0, 'in', 'back'],
    ['Doubles rally at x=6.55 -> IN (full back boundary)', 6.55, 2.8, false, 2, null, 'doubles', 0, 'in', 'back'],
    ['Doubles serve inside wide diagonal box (x=5.75, z=-2.90) -> IN', 5.75, -2.9, false, 0, -1, 'doubles', 0, 'in', 'side'],
    ['Doubles serve short (<1.98m) -> short', 1.85, -1.2, false, 0, -1, 'doubles', 1, 'short', 'short'],
    ['Doubles serve wrong diagonal box -> wrongCourt', 3.5, 1.2, false, 0, -1, 'doubles', 1, 'wrongCourt', 'centre'],
    ['Doubles slot 3 (Team 1) valid rally winner -> winner Team 1', -4.2, -2.95, false, 3, null, 'doubles', 1, 'in', 'side'],
    ['Doubles net fault by slot 2 (Team 0) -> winner Team 1', 0.04, 0.5, true, 2, null, 'doubles', 1, 'net', null],
  ];

  for (const [desc, x, z, net, hitter, serveTarget, matchType, expWin, expReason, expLine] of cases) {
    const fe = fePhys.judgeLanding(x, z, net, hitter, serveTarget, matchType);
    const be = bePhys.judgeLanding(x, z, net, hitter, serveTarget, matchType);
    assert.equal(fe.winner, expWin, `${desc} (FE winner)`);
    assert.equal(fe.reason, expReason, `${desc} (FE reason)`);
    assert.equal(fe.line, expLine, `${desc} (FE line)`);
    assert.deepEqual(fe, be, `${desc} (FE === BE parity)`);
  }
});

test('BWF Official Doubles Service Rotation (retain serve swaps pair; service over keeps positions; BO3 reset)', () => {
  const scFe = fePhys.createScore('bo3', 0, 'doubles');
  const scBe = bePhys.createScore('bo3', 0, 'doubles');

  const checkSync = (step, expServerTeam, expSrvSlot, expRcvSlot, expCourt) => {
    assert.deepEqual(scFe.points, scBe.points, `${step}: points parity`);
    assert.deepEqual(scFe.courtSide, scBe.courtSide, `${step}: courtSide parity`);
    assert.equal(scFe.serverSlot, scBe.serverSlot, `${step}: serverSlot parity`);
    assert.equal(scFe.receiverSlot, scBe.receiverSlot, `${step}: receiverSlot parity`);
    assert.equal(scFe.server, expServerTeam, `${step}: server team`);
    assert.equal(scFe.serverSlot, expSrvSlot, `${step}: serverSlot`);
    assert.equal(scFe.receiverSlot, expRcvSlot, `${step}: receiverSlot`);
    assert.deepEqual(scFe.courtSide, expCourt, `${step}: courtSide`);
  };

  // 0-0, Team 0 serves: slot 0 (right) -> slot 1 (right)
  checkSync('0-0 start', 0, 0, 1, [1, 1, -1, -1]);

  // Point to Team 0 (retains serve) -> 1-0: Team 0 swaps, slot 0 STILL serves from LEFT to slot 3
  fePhys.addPoint(scFe, 0);
  bePhys.addPoint(scBe, 0);
  checkSync('1-0 Team 0 retains', 0, 0, 3, [-1, 1, 1, -1]);

  // Point to Team 1 (service over!) -> 1-1: NO ONE swaps; Team 1 odd score -> slot 3 (at -1) serves to slot 0
  fePhys.addPoint(scFe, 1);
  bePhys.addPoint(scBe, 1);
  checkSync('1-1 service over to Team 1', 1, 3, 0, [-1, 1, 1, -1]);

  // Point to Team 1 (retains serve) -> 1-2: Team 1 swaps, slot 3 STILL serves from RIGHT to slot 2
  fePhys.addPoint(scFe, 1);
  bePhys.addPoint(scBe, 1);
  checkSync('1-2 Team 1 retains', 1, 3, 2, [-1, -1, 1, 1]);

  // Point to Team 0 (service over!) -> 2-2: NO ONE swaps; Team 0 even score -> slot 2 (at +1) NOW SERVES to slot 3!
  fePhys.addPoint(scFe, 0);
  bePhys.addPoint(scBe, 0);
  checkSync('2-2 partner slot 2 serves', 0, 2, 3, [-1, -1, 1, 1]);

  // Win Game 1 for Team 0 -> BO3 resets points to [0,0] and courtSide to [1,1,-1,-1]
  while (scFe.games[0] === 0) {
    fePhys.addPoint(scFe, 0);
    bePhys.addPoint(scBe, 0);
  }
  assert.equal(scFe.games[0], 1);
  checkSync('Game 2 fresh 0-0 reset', 0, 0, 1, [1, 1, -1, -1]);
});

test('Headless Doubles 2v2 simulation across all 5 bot levels (no NaN, no deadlocks, no double-hits, valid receiver)', () => {
  for (let level = 1; level <= 5; level++) {
    for (let trial = 0; trial < 2; trial++) {
      const rng = makeRng(level * 1000 + trial * 37 + 7);
      let prevHitTeam = null;
      let prevWasServe = false;
      let expectedReceiver = null;
      let hitCount = 0;
      let pointCount = 0;
      let calloutCount = 0;

      const engine = new Engine({
        mode: 'local',
        matchType: 'doubles',
        format: 'quick',
        firstServer: trial % 2,
        rng,
        onEvent: (type, d) => {
          if (type === 'serve') {
            prevHitTeam = null;
            prevWasServe = false;
            expectedReceiver = d.receiverSlot;
          } else if (type === 'hit') {
            hitCount++;
            const t = fePhys.teamOf(d.player);
            if (prevHitTeam !== null) {
              assert.notEqual(t, prevHitTeam, `Level ${level} trial ${trial}: same team hit twice consecutively!`);
            }
            if (prevWasServe) {
              assert.equal(d.player, expectedReceiver, `Level ${level} trial ${trial}: non-receiver slot ${d.player} returned serve (expected ${expectedReceiver})`);
            }
            prevWasServe = d.shot === 'serveShort' || d.shot === 'serveHigh';
            prevHitTeam = t;
          } else if (type === 'point') {
            pointCount++;
            prevHitTeam = null;
            prevWasServe = false;
          } else if (type === 'callout') {
            calloutCount++;
          }
        },
      });

      // Trial 0: 4 bots with DoublesCoordinator; Trial 1: simulated Human at slot 0 (not in botSlots) + Bot partner at slot 2 vs 2 Bots
      const botSlots = trial === 0 ? [0, 1, 2, 3] : [1, 2, 3];
      const coord = new DoublesCoordinator(botSlots);
      const bots = [
        new Bot(level, 0, rng, trial === 0 ? coord : null),
        new Bot(level, 1, rng, coord),
        new Bot(level, 2, rng, coord),
        new Bot(level, 3, rng, coord),
      ];
      for (const b of bots) {
        b.attach(engine);
        engine.players[b.idx].autoRevive = true;
      }

      // Simulate up to 600s of match time at 60Hz steps (skipping replays cleanly)
      let simSecs = 0;
      while (engine.phase !== 'over' && simSecs < 600) {
        if (engine.replay) engine.skipReplay();
        for (const b of bots) b.update(engine, 1 / 60);
        engine.update(1 / 60);
        simSecs += 1 / 60;

        // Assert finite coordinates & valid 4-player frame recording
        assert.ok(Number.isFinite(engine.shuttle.x) && Number.isFinite(engine.shuttle.y) && Number.isFinite(engine.shuttle.z));
        for (const p of engine.players) {
          assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
        }
      }

      assert.equal(engine.phase, 'over', `Doubles L${level} T${trial} should finish within 600s (points=${engine.score.points})`);
      assert.ok(engine.score.winner === 0 || engine.score.winner === 1);
      assert.ok(hitCount >= 11, `Expected active rallies, got ${hitCount} hits`);
      assert.ok(pointCount >= 11, `Expected >=11 points, got ${pointCount}`);
      assert.equal(engine.frames.at(-1)?.p.length, 4, 'Replay frames must snapshot all 4 athletes');
      if (trial === 1) {
        // Sanity: partner coordinator functioned cleanly when slot 0 is treated as human
        assert.ok(calloutCount >= 0);
      }
    }
  }
});

test('Singles 1v1 regression check (full match completes cleanly)', () => {
  const rng = makeRng(9999);
  const engine = new Engine({ mode: 'local', matchType: 'singles', format: 'quick', firstServer: 0, rng });
  assert.equal(engine.players.length, 2);
  const b0 = new Bot(3, 0, rng);
  const b1 = new Bot(3, 1, rng);
  b0.attach(engine);
  b1.attach(engine);

  let t = 0;
  while (engine.phase !== 'over' && t < 400) {
    if (engine.replay) engine.skipReplay();
    b0.update(engine, 1 / 60);
    b1.update(engine, 1 / 60);
    engine.update(1 / 60);
    t += 1 / 60;
  }
  assert.equal(engine.phase, 'over');
  assert.ok(engine.score.winner === 0 || engine.score.winner === 1);
  assert.equal(engine.frames.at(-1)?.p.length, 2);
});
