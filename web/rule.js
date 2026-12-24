// The vote rule of contracts/VoteDao.sol, and of the first version in contracts/VoteDaoOld.sol.
// A plain script with no imports, so index.html also opens straight from disk.
// test/rule.test.js sends the same calls to both contracts and to count(), and compares every answer.
"use strict";

globalThis.voteRule = (() => {
  const BUDGET = 100;

  // What one call is charged: `votes` is the call, `before` is what this voter had already cast on the proposal.
  const charge = {
    old: (votes) => votes * votes,
    fixed: (votes, before) => (before + votes) ** 2 - before ** 2,
  };

  /** Run one voter's calls on one proposal, in order. Each call is { support: boolean, votes: whole number }. */
  function count(rule, calls) {
    let cast = 0;
    let spent = 0;
    const tally = { votesFor: 0, votesAgainst: 0 };
    const results = calls.map(({ support, votes }) => {
      if (!Number.isSafeInteger(votes) || votes < 0) throw new RangeError("votes must be a whole number");
      if (votes === 0) return { cost: 0, refused: "Must cast at least one vote" };
      const cost = charge[rule](votes, cast);
      if (spent + cost > BUDGET) return { cost: 0, refused: "Exceeds credit budget" };
      cast += votes;
      spent += cost;
      tally[support ? "votesFor" : "votesAgainst"] += votes;
      return { cost, refused: null };
    });
    return { ...tally, spent, results };
  }

  return { BUDGET, charge, count };
})();
