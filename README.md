# VoteDao

A small quadratic-voting contract in Solidity, its tests, and a page that works out the same rule in the browser.

Anyone can create a proposal and anyone can vote on it. Each address has 100 credits on each proposal, and holding
*n* votes there costs *n* × *n* credits: 1 vote costs 1, 2 cost 4, 3 cost 9, and 10 cost all 100. Votes can be for or
against.

![The page after 100 calls of one vote, counted by the first version: 100 votes for 100 credits. Under the fixed rule the same calls give 10 votes and 90 are refused.](docs/first-version.png)

## The fault in the first version

The first version (May 2025) charged each call on its own:

```solidity
uint256 cost = _votes * _votes;
uint256 spent = p.creditsSpent[msg.sender] + cost;
```

So one call could buy at most 10 votes, but a hundred calls of one vote also cost 100 credits, and bought 100. This is
what 100 credits' worth of calls gets from one address, under each version:

| Calls sent | First version | Fixed | Refused by the fixed version |
|---|---|---|---|
| 1 call of 10 votes | 10 votes | 10 votes | 0 |
| 4 calls of 5 | 20 votes | 10 votes | 2 |
| 25 calls of 2 | 50 votes | 10 votes | 20 |
| 100 calls of 1 | 100 votes | 10 votes | 90 |

These are the results of running both contracts on a local chain, in `test/rule.test.js`.

## The fix

The contract now remembers how many votes an address has cast on a proposal, and charges a call for the difference it
makes to the square of that total:

```solidity
uint256 before = p.votesCast[msg.sender];
uint256 total = before + _votes;
require(total * total <= CREDIT_BUDGET, "Exceeds credit budget");
uint256 cost = total * total - before * before;
```

Casting 3 votes costs 9. Casting 4 more costs 49 - 9 = 40, the same as if all 7 had been cast at once. Votes for and
against count towards the same total.

Two other things changed:

- `setVotingDuration` was open to everyone. A stranger could set it to zero, or to a number so large that no proposal
  could be created. Now only the address that deployed the contract can call it, between one hour and 365 days, and it
  emits `VotingDurationChanged`.
- `getProposal` works `creditsUsed` out from the votes cast, so there is one number to keep and not two.

The rest was checked and left as it was: no votes after the deadline, no result before it, no second result, no call
with zero votes.

## What it does not do

- **It counts addresses, not people.** Someone with a hundred addresses can cast one vote from each: 100 votes for 100
  credits. The fix does not stop that, and the contract cannot tell.
- **The credits are per proposal.** They do not carry over, so voting on one proposal never leaves you with less for
  another.
- **A vote cannot be taken back.** Voting the other way adds to your total.
- **A result does nothing by itself.** `executeProposal` records that voting is over and emits whether the proposal
  passed. A tie does not pass.
- It has not been audited.

## The test network

In May 2025 this README linked
[a transaction on the Core test network](https://scan.test2.btcs.network/tx/0x2801150f0b3c86b3d16f438646a5d500cb0905730fcf1489ba00307ac84243d7)
as the contract. **The code that transaction deployed, if any, has not been checked.** The screenshot next to the link
showed an explorer page with no block, sender or date filled in. On 24 December 2026 the explorer and the network's
public node both answered with error 522, so the link may not open.

What can be said comes from this repository: the contract file was added on the same day as the link and was not changed
until this fix. If the transaction did deploy that file, the copy there has the old rule and lets anyone change its
voting period, because a deployed contract cannot be edited. The fixed version has not been deployed.

## Functions

| Function | What it does |
|---|---|
| `createProposal(string description)` | Opens a proposal for `votingDuration` seconds (three days unless changed). Emits `ProposalCreated`. |
| `vote(uint256 proposalId, bool support, uint256 votes)` | Adds `votes` to what you have already cast there. Emits `Voted` with the credits charged. |
| `executeProposal(uint256 proposalId)` | After the deadline, once, by anyone. Emits `ProposalExecuted`. |
| `getProposal(uint256 proposalId)` | Description, deadline, votes for, votes against, whether it is closed, and the credits the caller has used. |
| `setVotingDuration(uint256 seconds)` | Owner only. Applies to proposals created afterwards. |

`votingDuration`, `proposalCount`, `owner`, `CREDIT_BUDGET`, `MIN_DURATION` and `MAX_DURATION` can be read directly.

## Run the tests

Node 22.13 or newer. The first run downloads the Solidity compiler.

```bash
npm ci
npm test
```

`test/VoteDao.test.js` tests the fixed contract. `test/rule.test.js` sends the same calls to both contracts and to the
page's `count` function, and compares the votes, the credits, every charge and every reason for refusal: twelve cases
worked out by hand, and every pair of calls from 1 to 11 votes. The tests use Hardhat's in-memory chain. There is no
network and no key in the configuration.

## The page

`web/` is plain HTML, CSS and JavaScript with no build step. Open `web/index.html` in a browser, or serve the folder.
Spend the credits on a few made-up proposals: both rules count the same calls, and the sheet shows the one you choose.
It has no wallet and does not connect to a chain.

## Files

```
contracts/VoteDao.sol      the contract
contracts/VoteDaoOld.sol   the first version, kept so the tests can show the fault; do not deploy it
test/                      the tests
web/rule.js                both rules, as the page uses them
web/                       the rest of the page
```

The font on the page is Archivo, under the SIL Open Font License (`web/fonts/archivo-OFL.txt`).
