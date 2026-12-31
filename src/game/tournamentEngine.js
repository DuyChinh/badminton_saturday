import { tournamentById } from './tournaments';
import { pickSameCountryPartner, findPlayerCountry } from './flags';

const STORAGE_PREFIX = 'bwf_tour_v1_';

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeParticipant(p, isUser = false, partnerName = null) {
  return {
    id: isUser ? 'user' : `pro-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: p.name,
    partnerName: partnerName || null,
    flag: p.flag || '🇻🇳',
    country: p.country || 'VIE',
    seed: p.seed || 5,
    isUser,
    played: 0,
    wins: 0,
    losses: 0,
    pf: 0,
    pa: 0,
    pts: 0,
  };
}

// Guarantees every team in Group A, Group B, userSchedule, and bracket has a valid SAME-COUNTRY male doubles partner!
function ensureSameCountryPartners(run) {
  if (!run) return false;
  let changed = false;
  const groupNames = new Set([...(run.groupA || []), ...(run.groupB || [])].map((p) => p.name));
  const usedPartners = new Set();

  const assignPartner = (p, seedPrefix) => {
    if (!p) return;
    const country = p.country || (p.isUser ? 'VIE' : findPlayerCountry(p.name).country);
    if (p.country !== country) {
      p.country = country;
      changed = true;
    }
    const existingInfo = p.partnerName ? findPlayerCountry(p.partnerName, '') : null;
    const validExisting =
      p.partnerName &&
      p.partnerName !== p.name &&
      existingInfo?.country === country;
    if (!validExisting) {
      const exclude = new Set([p.name, ...groupNames, ...usedPartners]);
      // If excluding all groupNames leaves none in that country, only exclude self + already-picked partners
      let picked = pickSameCountryPartner(country, exclude, `${seedPrefix}:${p.name}`);
      if (picked.name === p.name) {
        picked = pickSameCountryPartner(country, new Set([p.name, ...usedPartners]), `${seedPrefix}:${p.name}`);
      }
      p.partnerName = picked.name;
      changed = true;
    }
    usedPartners.add(p.partnerName);
  };

  for (const p of run.groupA || []) assignPartner(p, `${run.tournamentId}:A`);
  for (const p of run.groupB || []) assignPartner(p, `${run.tournamentId}:B`);

  const byId = new Map([...(run.groupA || []), ...(run.groupB || [])].map((p) => [p.id, p]));
  for (const slot of run.userSchedule || []) {
    const opp = byId.get(slot.oppId);
    if (opp && slot.oppPartnerName !== opp.partnerName) {
      slot.oppPartnerName = opp.partnerName;
      changed = true;
    }
  }
  if (run.bracket) {
    for (const m of [run.bracket.sf1, run.bracket.sf2, run.bracket.final]) {
      if (!m) continue;
      if (m.p1 && byId.has(m.p1.id) && m.p1.partnerName !== byId.get(m.p1.id).partnerName) {
        m.p1.partnerName = byId.get(m.p1.id).partnerName;
        changed = true;
      }
      if (m.p2 && byId.has(m.p2.id) && m.p2.partnerName !== byId.get(m.p2.id).partnerName) {
        m.p2.partnerName = byId.get(m.p2.id).partnerName;
        changed = true;
      }
    }
  }
  return changed;
}

function simAiScore(p1, p2) {
  // Lower seed number = slightly stronger player
  const bias = ((p2.seed || 4) - (p1.seed || 4)) * 0.05;
  const p1Wins = Math.random() < Math.max(0.28, Math.min(0.72, 0.5 + bias));
  const loserPts = 4 + Math.floor(Math.random() * 6); // 4..9
  return p1Wins
    ? { winnerId: p1.id, p1Pts: 11, p2Pts: loserPts }
    : { winnerId: p2.id, p1Pts: loserPts, p2Pts: 11 };
}

function applyMatchToGroup(group, p1Id, p2Id, p1Pts, p2Pts) {
  const a = group.find((x) => x.id === p1Id);
  const b = group.find((x) => x.id === p2Id);
  if (!a || !b) return;
  a.played += 1;
  b.played += 1;
  a.pf += p1Pts;
  a.pa += p2Pts;
  b.pf += p2Pts;
  b.pa += p1Pts;
  if (p1Pts >= p2Pts) {
    a.wins += 1;
    a.pts += 2;
    b.losses += 1;
  } else {
    b.wins += 1;
    b.pts += 2;
    a.losses += 1;
  }
}

export function sortGroupStandings(group = []) {
  return [...group].sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const diffA = a.pf - a.pa;
    const diffB = b.pf - b.pa;
    if (diffB !== diffA) return diffB - diffA;
    if (b.pf !== a.pf) return b.pf - a.pf;
    return (a.seed || 9) - (b.seed || 9);
  });
}

function buildRoundRobinPairs(participants) {
  const pairs = [];
  for (let i = 0; i < participants.length; i++) {
    for (let j = i + 1; j < participants.length; j++) {
      pairs.push([participants[i].id, participants[j].id]);
    }
  }
  return pairs;
}

export function loadTourStore(playerKey) {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${playerKey || 'guest'}`);
    if (!raw) return { activeRuns: {}, history: [], bestStars: {} };
    const parsed = JSON.parse(raw);
    const activeRuns = { ...(parsed.activeRuns || {}) };

    // Auto-migrate any cached active run that still contains removed players (e.g. female players)
    // or lacks an international guest in Group A / Group B.
    let migrated = false;
    for (const [tid, run] of Object.entries(activeRuns)) {
      if (!run || run.phase === 'finished') continue;
      const t = tournamentById(tid);
      const validNames = new Set((t?.roster || []).map((p) => p.name));
      const allNonUser = [...(run.groupA || []), ...(run.groupB || [])].filter((p) => !p.isUser);
      const hasInvalidName = allNonUser.some((p) => !validNames.has(p.name));
      const groupAHasIntl = (run.groupA || []).some((p) => !p.isUser && p.country !== 'VIE');
      const groupBHasIntl = (run.groupB || []).some((p) => !p.isUser && p.country !== 'VIE');
      if (hasInvalidName || !groupAHasIntl || !groupBHasIntl) {
        activeRuns[tid] = createTournamentRun(t, run.playerName || 'Bạn');
        migrated = true;
      } else if (ensureSameCountryPartners(run)) {
        migrated = true;
      }
    }

    const store = {
      activeRuns,
      history: Array.isArray(parsed.history) ? parsed.history : [],
      bestStars: parsed.bestStars || {},
      matchLog: Array.isArray(parsed.matchLog) ? parsed.matchLog : [],
    };
    if (migrated) saveTourStore(playerKey, store);
    return store;
  } catch {
    return { activeRuns: {}, history: [], bestStars: {} };
  }
}

export function saveTourStore(playerKey, store) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${playerKey || 'guest'}`, JSON.stringify(store));
  } catch {
    /* ignore quota errors */
  }
}

export function createTournamentRun(tournament, playerName = 'Bạn') {
  const nOpponents = tournament.groupMatches || 2; // 2, 3, or 4 matches -> group size = nOpponents + 1
  const groupSize = nOpponents + 1;
  const roster = tournament.roster || [];

  // Guarantee at least 1 international male player (country !== 'VIE') in BOTH Group A and Group B!
  const intlPool = shuffle(roster.filter((p) => p.country !== 'VIE'));
  const domPool = shuffle(roster.filter((p) => p.country === 'VIE'));

  const pickGroupPros = (count, usedNames) => {
    const picked = [];
    // First pick at least 1 international player if available
    const firstIntl = intlPool.find((p) => !usedNames.has(p.name));
    if (firstIntl) {
      picked.push(firstIntl);
      usedNames.add(firstIntl.name);
    }
    const rest = shuffle([...intlPool, ...domPool]).filter((p) => !usedNames.has(p.name));
    for (const p of rest) {
      if (picked.length >= count) break;
      picked.push(p);
      usedNames.add(p.name);
    }
    // Fallback if roster is smaller than needed
    while (picked.length < count && roster.length) {
      picked.push(roster[picked.length % roster.length]);
    }
    return shuffle(picked);
  };

  const usedNames = new Set();
  const groupAOpp = pickGroupPros(nOpponents, usedNames).map((p) => makeParticipant(p, false));
  const groupBPros = pickGroupPros(groupSize, usedNames).map((p, idx) => ({
    ...makeParticipant(p, false),
    id: `b-${idx}-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  }));

  const userP = makeParticipant({ name: playerName || 'Bạn', flag: '🇻🇳', country: 'VIE', seed: 3 }, true);
  const groupA = [userP, ...groupAOpp];
  const groupB = groupBPros;

  // Schedule user's group matches cleanly in order
  const userSchedule = groupAOpp.map((opp, idx) => ({
    round: idx + 1,
    oppId: opp.id,
    oppName: opp.name,
    oppFlag: opp.flag,
    oppCountry: opp.country,
    played: false,
    won: false,
    scoreText: '',
  }));

  // Remaining AI-only matches in Group A and all matches in Group B
  const aiPairsA = buildRoundRobinPairs(groupAOpp);
  const aiPairsB = buildRoundRobinPairs(groupB);

  const run = {
    id: `${tournament.id}-${Date.now()}`,
    tournamentId: tournament.id,
    level: tournament.level,
    playerName: playerName || 'Bạn',
    startedAt: Date.now(),
    phase: 'group', // 'group' | 'semifinal' | 'final' | 'finished'
    groupMatches: nOpponents,
    roundIndex: 0,
    groupA,
    groupB,
    userSchedule,
    aiPairsA,
    aiPairsB,
    aiCursorA: 0,
    aiCursorB: 0,
    recentLogs: [],
    bracket: null,
    userWins: 0,
    userLosses: 0,
    coinsEarned: 0,
    starsEarned: 0,
    placement: null, // 'champion' | 'runnerUp' | 'semifinal' | 'group'
    podium: null, // { first, second, third }
    finalOpponent: null,
    finalScore: '',
  };
  ensureSameCountryPartners(run);
  return run;
}

export function getNextUserMatch(run) {
  if (!run || run.phase === 'finished') return null;
  const userP = (run.groupA || []).find((p) => p.isUser);
  const userPartner = {
    name: userP?.partnerName || pickSameCountryPartner('VIE', new Set([run.playerName]), `${run.tournamentId}:user`).name,
    flag: '🇻🇳',
    country: 'VIE',
  };

  if (run.phase === 'group') {
    const slot = run.userSchedule[run.roundIndex];
    if (!slot) return null;
    const oppEntry = (run.groupA || []).find((p) => p.id === slot.oppId);
    const oppCountry = slot.oppCountry || oppEntry?.country || 'VIE';
    const oppFlag = slot.oppFlag || oppEntry?.flag || '🇻🇳';
    const oppPartnerName =
      slot.oppPartnerName ||
      oppEntry?.partnerName ||
      pickSameCountryPartner(oppCountry, new Set([slot.oppName, userPartner.name]), `${run.tournamentId}:${slot.oppName}`).name;
    return {
      phase: 'group',
      roundCode: `G${run.roundIndex + 1}`,
      roundLabel: `Vòng bảng · Trận ${run.roundIndex + 1}/${run.groupMatches}`,
      opponent: { name: slot.oppName, flag: oppFlag, country: oppCountry },
      opponentPartner: { name: oppPartnerName, flag: oppFlag, country: oppCountry },
      userPartner,
      matchNumber: run.roundIndex + 1,
      totalGroupMatches: run.groupMatches,
    };
  }

  if (run.phase === 'semifinal' && run.bracket) {
    const sf = run.bracket.userSf === 'sf1' ? run.bracket.sf1 : run.bracket.sf2;
    const opp = sf.p1.isUser ? sf.p2 : sf.p1;
    const oppPartnerName =
      opp.partnerName || pickSameCountryPartner(opp.country, new Set([opp.name, userPartner.name]), `${run.tournamentId}:SF:${opp.name}`).name;
    return {
      phase: 'semifinal',
      roundCode: 'SF',
      roundLabel: 'Bán kết (Semifinal)',
      opponent: { name: opp.name, flag: opp.flag, country: opp.country },
      opponentPartner: { name: oppPartnerName, flag: opp.flag, country: opp.country },
      userPartner,
    };
  }

  if (run.phase === 'final' && run.bracket?.final) {
    const fn = run.bracket.final;
    const opp = fn.p1.isUser ? fn.p2 : fn.p1;
    const oppPartnerName =
      opp.partnerName || pickSameCountryPartner(opp.country, new Set([opp.name, userPartner.name]), `${run.tournamentId}:F:${opp.name}`).name;
    return {
      phase: 'final',
      roundCode: 'F',
      roundLabel: '🏆 Chung kết (Grand Final)',
      opponent: { name: opp.name, flag: opp.flag, country: opp.country },
      opponentPartner: { name: oppPartnerName, flag: opp.flag, country: opp.country },
      userPartner,
    };
  }

  return null;
}

export function recordTournamentMatchResult(prevRun, { won, myPoints = 11, oppPoints = 7, scoreText = '', matchCoins = 0 }) {
  const run = JSON.parse(JSON.stringify(prevRun));
  const t = tournamentById(run.tournamentId);
  const myPts = Math.max(0, Number(myPoints) || (won ? 11 : 7));
  const opPts = Math.max(0, Number(oppPoints) || (won ? 7 : 11));
  const cleanScore = scoreText || `${myPts}-${opPts}`;

  if (won) run.userWins += 1;
  else run.userLosses += 1;
  run.coinsEarned += Math.max(0, Number(matchCoins) || 0);

  // 1. GROUP STAGE
  if (run.phase === 'group') {
    const slot = run.userSchedule[run.roundIndex];
    if (slot) {
      slot.played = true;
      slot.won = !!won;
      slot.scoreText = cleanScore;
      applyMatchToGroup(run.groupA, 'user', slot.oppId, won ? Math.max(myPts, opPts) : Math.min(myPts, opPts), won ? Math.min(myPts, opPts) : Math.max(myPts, opPts));
      run.recentLogs.unshift({
        round: `Vòng bảng ${run.roundIndex + 1}`,
        p1: run.playerName,
        p2: slot.oppName,
        score: cleanScore,
        won: !!won,
      });
    }

    // Simulate proportional AI matches in Group A & Group B for this round
    const remainingRounds = Math.max(1, run.groupMatches - run.roundIndex);
    const takeA = Math.ceil((run.aiPairsA.length - run.aiCursorA) / remainingRounds);
    for (let i = 0; i < takeA && run.aiCursorA < run.aiPairsA.length; i++) {
      const [id1, id2] = run.aiPairsA[run.aiCursorA++];
      const p1 = run.groupA.find((x) => x.id === id1);
      const p2 = run.groupA.find((x) => x.id === id2);
      if (p1 && p2) {
        const res = simAiScore(p1, p2);
        applyMatchToGroup(run.groupA, id1, id2, res.p1Pts, res.p2Pts);
      }
    }
    const takeB = Math.ceil((run.aiPairsB.length - run.aiCursorB) / remainingRounds);
    for (let i = 0; i < takeB && run.aiCursorB < run.aiPairsB.length; i++) {
      const [id1, id2] = run.aiPairsB[run.aiCursorB++];
      const p1 = run.groupB.find((x) => x.id === id1);
      const p2 = run.groupB.find((x) => x.id === id2);
      if (p1 && p2) {
        const res = simAiScore(p1, p2);
        applyMatchToGroup(run.groupB, id1, id2, res.p1Pts, res.p2Pts);
      }
    }

    run.roundIndex += 1;

    // Check if Group Stage finished
    if (run.roundIndex >= run.groupMatches) {
      const stA = sortGroupStandings(run.groupA);
      const stB = sortGroupStandings(run.groupB);
      const userRank = stA.findIndex((x) => x.isUser) + 1;

      if (userRank <= 2) {
        // Qualified for Semifinals! (A1 vs B2, B1 vs A2)
        const sf1 = { p1: stA[0], p2: stB[1], winner: null, score: '' };
        const sf2 = { p1: stB[0], p2: stA[1], winner: null, score: '' };
        run.bracket = {
          sf1,
          sf2,
          userSf: sf1.p1.isUser || sf1.p2.isUser ? 'sf1' : 'sf2',
          final: null,
        };
        run.phase = 'semifinal';
      } else {
        // Eliminated at Group Stage -> simulate knockout to produce official podium
        const sf1Res = simAiScore(stA[0], stB[1]);
        const sf2Res = simAiScore(stB[0], stA[1]);
        const f1 = sf1Res.winnerId === stA[0].id ? stA[0] : stB[1];
        const sf1Loser = sf1Res.winnerId === stA[0].id ? stB[1] : stA[0];
        const f2 = sf2Res.winnerId === stB[0].id ? stB[0] : stA[1];
        const finRes = simAiScore(f1, f2);
        const champ = finRes.winnerId === f1.id ? f1 : f2;
        const runner = finRes.winnerId === f1.id ? f2 : f1;

        run.phase = 'finished';
        run.placement = 'group';
        run.starsEarned = run.userWins > 0 ? 1 : 0;
        run.finalOpponent = slot?.oppName || '';
        run.finalScore = cleanScore;
        run.podium = { first: champ, second: runner, third: sf1Loser };
      }
    }
    return run;
  }

  // 2. SEMIFINAL
  if (run.phase === 'semifinal' && run.bracket) {
    const userSfKey = run.bracket.userSf;
    const otherSfKey = userSfKey === 'sf1' ? 'sf2' : 'sf1';
    const userSf = run.bracket[userSfKey];
    const otherSf = run.bracket[otherSfKey];
    const userObj = userSf.p1.isUser ? userSf.p1 : userSf.p2;
    const oppObj = userSf.p1.isUser ? userSf.p2 : userSf.p1;

    userSf.winner = won ? userObj : oppObj;
    userSf.loser = won ? oppObj : userObj;
    userSf.score = cleanScore;

    // Simulate other Semifinal
    const oRes = simAiScore(otherSf.p1, otherSf.p2);
    otherSf.winner = oRes.winnerId === otherSf.p1.id ? otherSf.p1 : otherSf.p2;
    otherSf.loser = oRes.winnerId === otherSf.p1.id ? otherSf.p2 : otherSf.p1;
    otherSf.score = `${oRes.p1Pts}-${oRes.p2Pts}`;

    run.recentLogs.unshift({
      round: 'Bán kết',
      p1: run.playerName,
      p2: oppObj.name,
      score: cleanScore,
      won: !!won,
    });

    if (won) {
      run.bracket.final = { p1: userObj, p2: otherSf.winner, winner: null, score: '' };
      run.phase = 'final';
    } else {
      // Eliminated in Semifinal -> 3rd Place Bronze Medal!
      const finRes = simAiScore(oppObj, otherSf.winner);
      const champ = finRes.winnerId === oppObj.id ? oppObj : otherSf.winner;
      const runner = finRes.winnerId === oppObj.id ? otherSf.winner : oppObj;
      run.bracket.final = { p1: oppObj, p2: otherSf.winner, winner: champ, score: `${finRes.p1Pts}-${finRes.p2Pts}` };
      run.phase = 'finished';
      run.placement = 'semifinal';
      run.starsEarned = t.starReward?.semifinal ?? 1;
      run.coinsEarned += t.prizePool?.semifinal ?? 60;
      run.finalOpponent = oppObj.name;
      run.finalScore = cleanScore;
      run.podium = { first: champ, second: runner, third: userObj };
    }
    return run;
  }

  // 3. GRAND FINAL
  if (run.phase === 'final' && run.bracket?.final) {
    const fn = run.bracket.final;
    const userObj = fn.p1.isUser ? fn.p1 : fn.p2;
    const oppObj = fn.p1.isUser ? fn.p2 : fn.p1;
    const otherSfKey = run.bracket.userSf === 'sf1' ? 'sf2' : 'sf1';
    const bronzeObj = run.bracket[otherSfKey]?.loser || run.bracket[run.bracket.userSf]?.loser;

    fn.winner = won ? userObj : oppObj;
    fn.score = cleanScore;

    run.recentLogs.unshift({
      round: '🏆 Chung kết',
      p1: run.playerName,
      p2: oppObj.name,
      score: cleanScore,
      won: !!won,
    });

    run.phase = 'finished';
    run.placement = won ? 'champion' : 'runnerUp';
    run.starsEarned = won ? (t.starReward?.champion ?? 3) : (t.starReward?.runnerUp ?? 2);
    run.coinsEarned += won ? (t.prizePool?.champion ?? 180) : (t.prizePool?.runnerUp ?? 110);
    run.finalOpponent = oppObj.name;
    run.finalScore = cleanScore;
    run.podium = {
      first: won ? userObj : oppObj,
      second: won ? oppObj : userObj,
      third: bronzeObj || oppObj,
    };
    return run;
  }

  return run;
}

export function finalizeAndResetRun(store, finishedRun) {
  if (!finishedRun) return store;
  const t = tournamentById(finishedRun.tournamentId);
  const entry = {
    id: finishedRun.id,
    tournamentId: finishedRun.tournamentId,
    tournamentName: t.name,
    viName: t.viName,
    flag: t.flag,
    tier: t.tier,
    date: Date.now(),
    placement: finishedRun.placement || 'group',
    wins: finishedRun.userWins,
    losses: finishedRun.userLosses,
    starsEarned: finishedRun.starsEarned || 0,
    coinsEarned: finishedRun.coinsEarned || 0,
    finalOpponent: finishedRun.finalOpponent || '',
    finalScore: finishedRun.finalScore || '',
  };

  const nextRuns = { ...(store.activeRuns || {}) };
  delete nextRuns[finishedRun.tournamentId];

  const prevBest = Number(store.bestStars?.[finishedRun.tournamentId] || 0);
  const nextBestStars = {
    ...(store.bestStars || {}),
    [finishedRun.tournamentId]: Math.min(t.maxStars, Math.max(prevBest, entry.starsEarned)),
  };

  return {
    ...store,
    activeRuns: nextRuns,
    history: [entry, ...(store.history || [])].slice(0, 40),
    bestStars: nextBestStars,
  };
}
