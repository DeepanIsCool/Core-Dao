// Shared by the two test files: deploy a contract on the in-memory chain and send votes to it.
import { network } from "hardhat";
import { parseEventLogs } from "viem";

export async function setUp(name) {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const clock = await viem.getTestClient();
  const [owner, ana, ben] = await viem.getWalletClients();
  const dao = await viem.deployContract(name);

  // A fixed gas limit skips the estimate, so a call that reverts is mined at the time the test has set.
  const send = async (from, fn, args) => {
    const hash = await dao.write[fn](args, { account: from.account, gas: 500_000n });
    const { logs } = await publicClient.getTransactionReceipt({ hash });
    return parseEventLogs({ abi: dao.abi, logs });
  };

  const propose = async (text = "Open the hall on Sundays") => {
    const [event] = await send(ana, "createProposal", [text]);
    return event.args;
  };

  const read = async (id, as) => {
    const [description, deadline, votesFor, votesAgainst, executed, creditsUsed] =
      await dao.read.getProposal([id], { account: as.account });
    return { description, deadline, votesFor, votesAgainst, executed, creditsUsed };
  };

  return { dao, clock, owner, ana, ben, send, propose, read };
}

/** The contract's reason for refusing a call, or null if the call went through. */
export async function reasonFor(call) {
  try {
    await call;
    return null;
  } catch (error) {
    const text = `${error.details ?? ""} ${error.message}`;
    return text.match(/reason string '([^']+)'/)?.[1] ?? text;
  }
}
