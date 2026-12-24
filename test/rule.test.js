// The page works the rule out in the browser. These tests check it against the two contracts, call by call.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import "../web/rule.js";
import { reasonFor, setUp } from "./chain.js";

const { count } = globalThis.voteRule;
const times = (n, votes, support = true) => Array.from({ length: n }, () => ({ support, votes }));
const row = (...votes) => votes.map((v) => ({ support: v >= 0, votes: Math.abs(v) })); // -3 is three votes against

// votes counted and calls refused, worked out by hand
const table = [
  { name: "1 call of 10", calls: times(1, 10), old: [10, 0], fixed: [10, 0] },
  { name: "4 calls of 5", calls: times(4, 5), old: [20, 0], fixed: [10, 2] },
  { name: "25 calls of 2", calls: times(25, 2), old: [50, 0], fixed: [10, 20] },
  { name: "100 calls of 1", calls: times(100, 1), old: [100, 0], fixed: [10, 90] },
  { name: "101 calls of 1", calls: times(101, 1), old: [100, 1], fixed: [10, 91] },
  { name: "1 call of 11", calls: times(1, 11), old: [0, 1], fixed: [0, 1] },
  { name: "3, then 4", calls: row(3, 4), old: [7, 0], fixed: [7, 0] },
  { name: "6 for, then 4 against", calls: row(6, -4), old: [10, 0], fixed: [10, 0] },
  { name: "9, then 9, then 1", calls: row(9, 9, 1), old: [10, 1], fixed: [10, 1] },
  { name: "8, then 6, then 1", calls: row(8, 6, 1), old: [14, 1], fixed: [9, 1] },
  { name: "zero, then 2", calls: row(0, 2), old: [2, 1], fixed: [2, 1] },
  { name: "a million", calls: times(1, 1_000_000), old: [0, 1], fixed: [0, 1] },
];

async function onChain({ ana, send, propose, read }, calls) {
  const { id } = await propose();
  const results = [];
  for (const { support, votes } of calls) {
    let cost = 0;
    const refused = await reasonFor(
      send(ana, "vote", [id, support, BigInt(votes)]).then(([event]) => (cost = Number(event.args.cost))),
    );
    results.push({ cost, refused });
  }
  const { votesFor, votesAgainst, creditsUsed } = await read(id, ana);
  return { votesFor: Number(votesFor), votesAgainst: Number(votesAgainst), spent: Number(creditsUsed), results };
}

for (const [rule, contract] of [["old", "VoteDaoOld"], ["fixed", "VoteDao"]]) {
  describe(`the page's ${rule} rule against ${contract}`, () => {
    let chain;
    before(async () => (chain = await setUp(contract)));

    for (const { name, calls, [rule]: [votes, refused] } of table) {
      it(`${name}: ${votes} votes, ${refused} refused`, async () => {
        const page = count(rule, calls);
        assert.equal(page.votesFor + page.votesAgainst, votes);
        assert.equal(page.results.filter((r) => r.refused).length, refused);
        assert.deepEqual(page, await onChain(chain, calls));
      });
    }

    it("every pair of calls from 1 to 11 votes", async () => {
      for (let a = 1; a <= 11; a++) {
        for (let b = 1; b <= 11; b++) {
          const calls = row(a, -b);
          assert.deepEqual(count(rule, calls), await onChain(chain, calls), `${a} for, then ${b} against`);
        }
      }
    });
  });
}

it("the page refuses to count part of a vote", () => {
  assert.throws(() => count("fixed", row(1.5)), RangeError);
});
