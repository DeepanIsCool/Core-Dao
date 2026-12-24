import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { reasonFor, setUp } from "./chain.js";

describe("the charge", () => {
  it("gives 10 votes, not 100, for a hundred calls of one vote", async () => {
    const { ana, send, propose, read } = await setUp("VoteDao");
    const { id } = await propose();
    let refused = 0;
    for (let i = 0; i < 100; i++) {
      if (await reasonFor(send(ana, "vote", [id, true, 1n]))) refused++;
    }
    const { votesFor, creditsUsed } = await read(id, ana);
    assert.deepEqual({ votesFor, creditsUsed, refused }, { votesFor: 10n, creditsUsed: 100n, refused: 90 });
  });

  it("charges the second call for what it adds to the running total", async () => {
    const { ana, send, propose, read } = await setUp("VoteDao");
    const { id } = await propose();
    const [first] = await send(ana, "vote", [id, true, 3n]);
    const [second] = await send(ana, "vote", [id, true, 4n]);
    assert.equal(first.args.cost, 9n);
    assert.equal(second.args.cost, 40n); // 7 squared less 3 squared
    assert.equal((await read(id, ana)).creditsUsed, 49n);
  });

  it("counts votes for and against in the same running total", async () => {
    const { ana, send, propose, read } = await setUp("VoteDao");
    const { id } = await propose();
    await send(ana, "vote", [id, true, 6n]);
    await send(ana, "vote", [id, false, 4n]);
    assert.equal(await reasonFor(send(ana, "vote", [id, false, 1n])), "Exceeds credit budget");
    const { votesFor, votesAgainst, creditsUsed } = await read(id, ana);
    assert.deepEqual([votesFor, votesAgainst, creditsUsed], [6n, 4n, 100n]);
  });

  it("gives every address its own 100 credits on every proposal", async () => {
    const { ana, ben, send, propose, read } = await setUp("VoteDao");
    const one = await propose();
    const two = await propose();
    await send(ana, "vote", [one.id, true, 10n]);
    await send(ana, "vote", [two.id, true, 10n]);
    await send(ben, "vote", [one.id, false, 10n]);
    const { votesFor, votesAgainst } = await read(one.id, ben);
    assert.deepEqual([votesFor, votesAgainst], [10n, 10n]);
  });

  it("refuses zero votes, 11 votes, the largest number there is, and a proposal that does not exist", async () => {
    const { ana, send, propose, read } = await setUp("VoteDao");
    const { id } = await propose();
    assert.equal(await reasonFor(send(ana, "vote", [id, true, 0n])), "Must cast at least one vote");
    assert.equal(await reasonFor(send(ana, "vote", [id, true, 11n])), "Exceeds credit budget");
    assert.notEqual(await reasonFor(send(ana, "vote", [id, true, 2n ** 256n - 1n])), null);
    assert.equal(await reasonFor(send(ana, "vote", [0n, true, 1n])), "Invalid proposal ID");
    assert.equal(await reasonFor(send(ana, "vote", [id + 1n, true, 1n])), "Invalid proposal ID");
    const { votesFor, creditsUsed } = await read(id, ana);
    assert.deepEqual([votesFor, creditsUsed], [0n, 0n]);
  });
});

describe("the voting period", () => {
  it("lets only the owner change it", async () => {
    const { dao, owner, ana, send } = await setUp("VoteDao");
    assert.equal(await reasonFor(send(ana, "setVotingDuration", [7200n])), "Only the owner");
    assert.equal(await dao.read.votingDuration(), 259200n);
    await send(owner, "setVotingDuration", [7200n]);
    assert.equal(await dao.read.votingDuration(), 7200n);
  });

  it("emits an event when it changes", async () => {
    const { owner, send } = await setUp("VoteDao");
    const [event] = await send(owner, "setVotingDuration", [7200n]);
    assert.equal(event?.eventName, "VotingDurationChanged");
    assert.equal(event.args.duration, 7200n);
  });

  it("refuses a period so short that nobody can vote, or so long that no proposal can be created", async () => {
    const { owner, send, propose } = await setUp("VoteDao");
    const reason = "Duration out of range";
    for (const seconds of [0n, 3599n, 365n * 86400n + 1n, 2n ** 256n - 1n]) {
      assert.equal(await reasonFor(send(owner, "setVotingDuration", [seconds])), reason, `${seconds} seconds`);
    }
    await propose();
  });

  it("accepts exactly one hour and exactly 365 days", async () => {
    const { dao, owner, send, propose } = await setUp("VoteDao");
    for (const seconds of [3600n, 365n * 86400n]) {
      await send(owner, "setVotingDuration", [seconds]);
      assert.equal(await dao.read.votingDuration(), seconds);
      await propose();
    }
  });

  it("leaves the deadline of an open proposal alone", async () => {
    const { owner, ana, send, propose, read } = await setUp("VoteDao");
    const { id, deadline } = await propose();
    await send(owner, "setVotingDuration", [7200n]);
    assert.equal((await read(id, ana)).deadline, deadline);
  });

  it("takes votes up to the deadline and none after it", async () => {
    const { clock, ana, send, propose } = await setUp("VoteDao");
    const { id, deadline } = await propose();
    await clock.setNextBlockTimestamp({ timestamp: deadline });
    assert.equal(await reasonFor(send(ana, "vote", [id, true, 1n])), null);
    await clock.setNextBlockTimestamp({ timestamp: deadline + 1n });
    assert.equal(await reasonFor(send(ana, "vote", [id, true, 1n])), "Voting period over");
  });
});

describe("the result", () => {
  it("cannot be declared before the deadline has passed, or twice", async () => {
    const { clock, ana, ben, send, propose, read } = await setUp("VoteDao");
    const { id, deadline } = await propose();
    await send(ana, "vote", [id, true, 2n]);
    await clock.setNextBlockTimestamp({ timestamp: deadline });
    assert.equal(await reasonFor(send(ben, "executeProposal", [id])), "Voting still open");
    await clock.setNextBlockTimestamp({ timestamp: deadline + 1n });
    const [event] = await send(ben, "executeProposal", [id]);
    assert.deepEqual([event.eventName, event.args.passed], ["ProposalExecuted", true]);
    assert.equal(await reasonFor(send(ben, "executeProposal", [id])), "Already executed");
    assert.equal((await read(id, ana)).executed, true);
  });

  it("is a refusal on a tie and when nobody voted", async () => {
    const { clock, ana, ben, send, propose } = await setUp("VoteDao");
    const tied = await propose();
    const empty = await propose();
    await send(ana, "vote", [tied.id, true, 5n]);
    await send(ben, "vote", [tied.id, false, 5n]);
    await clock.setNextBlockTimestamp({ timestamp: empty.deadline + 1n });
    const [first] = await send(ben, "executeProposal", [tied.id]);
    const [second] = await send(ben, "executeProposal", [empty.id]);
    assert.deepEqual([first.args.passed, second.args.passed], [false, false]);
  });
});

describe("the first version", () => {
  it("let a stranger stop voting on new proposals, or stop new proposals altogether", async () => {
    const { ana, ben, send, propose } = await setUp("VoteDaoOld");
    await send(ben, "setVotingDuration", [0n]);
    const { id } = await propose();
    assert.equal(await reasonFor(send(ana, "vote", [id, true, 1n])), "Voting period over");
    await send(ben, "setVotingDuration", [2n ** 256n - 1n]);
    assert.notEqual(await reasonFor(propose()), null);
  });
});
