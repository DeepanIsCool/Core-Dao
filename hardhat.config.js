import hardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import hardhatViem from "@nomicfoundation/hardhat-viem";
import { defineConfig } from "hardhat/config";

// The tests run on Hardhat's in-memory chain. There is no network and no key here, on purpose.
export default defineConfig({
  plugins: [hardhatViem, hardhatNodeTestRunner],
  solidity: "0.8.28",
});
