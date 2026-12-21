import { fromLegacyTransactionInstruction } from "@solana/compat";
import {
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionMessageWithinSizeLimit,
  createTransactionMessage,
  pipe,
  setTransactionMessageConfig,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type BlockhashLifetimeConstraint,
  type V1TransactionConfig,
} from "@solana/kit";
import { Connection, PublicKey, TransactionInstruction } from "@solana/web3.js";
import * as instructions from "../instructions";

/** Native V1 header configuration, derived from Kit's transaction config. */
type TransactionConfig = Required<
  Pick<
    V1TransactionConfig,
    "computeUnitLimit" | "loadedAccountsDataSizeLimit" | "priorityFeeLamports"
  >
>;

/** Options for a native V1 outer transaction that executes a vault proposal. */
export type VaultTransactionExecuteV1Options = Omit<
  TransactionConfig,
  "priorityFeeLamports"
> & {
  /** A recent-blockhash lifetime obtained from a Kit RPC client. */
  lifetime: BlockhashLifetimeConstraint;
  /** Total fee in lamports for the execution transaction. Defaults to zero. */
  priorityFeeLamports?: TransactionConfig["priorityFeeLamports"];
};

function getV1Config({
  computeUnitLimit,
  loadedAccountsDataSizeLimit,
  priorityFeeLamports = 0n,
}: Omit<VaultTransactionExecuteV1Options, "lifetime">): TransactionConfig {
  if (
    !Number.isInteger(computeUnitLimit) ||
    computeUnitLimit < 1 ||
    computeUnitLimit > 1_400_000
  ) {
    throw new RangeError(
      "computeUnitLimit must be an integer from 1 through 1400000"
    );
  }
  if (
    !Number.isInteger(loadedAccountsDataSizeLimit) ||
    loadedAccountsDataSizeLimit < 1 ||
    loadedAccountsDataSizeLimit > 0xffffffff
  ) {
    throw new RangeError("loadedAccountsDataSizeLimit must be a positive u32");
  }
  if (
    typeof priorityFeeLamports !== "bigint" ||
    priorityFeeLamports < 0n ||
    priorityFeeLamports > 0xffffffffffffffffn
  ) {
    throw new RangeError("priorityFeeLamports must be a non-negative u64");
  }

  return {
    computeUnitLimit,
    loadedAccountsDataSizeLimit,
    priorityFeeLamports,
  };
}

/**
 * Creates an unsigned native V1 message for a resolved vault-execution
 * instruction. The instruction's account order, signer flags, and lookup-table
 * validation accounts are kept intact; native V1 messages inline those accounts
 * and reject an over-limit outer message instead of relying on an outer ALT.
 */
export function buildVaultTransactionExecuteV1Message({
  feePayer,
  instruction,
  lifetime,
  ...options
}: {
  feePayer: PublicKey;
  instruction: TransactionInstruction;
} & VaultTransactionExecuteV1Options) {
  const message = pipe(
    createTransactionMessage({ version: 1 }),
    (transaction) =>
      setTransactionMessageFeePayer(address(feePayer.toBase58()), transaction),
    (transaction) =>
      setTransactionMessageLifetimeUsingBlockhash(lifetime, transaction),
    (transaction) =>
      appendTransactionMessageInstructions(
        [fromLegacyTransactionInstruction(instruction)],
        transaction
      ),
    (transaction) =>
      setTransactionMessageConfig(getV1Config(options), transaction)
  );

  assertIsTransactionMessageWithinSizeLimit(message);
  return message;
}

/**
 * Resolves and creates an unsigned native V1 outer transaction that executes a
 * vault proposal. The member remains the instruction signer and the supplied
 * fee payer remains the transaction fee payer.
 */
export async function vaultTransactionExecuteV1({
  connection,
  feePayer,
  multisigPda,
  transactionIndex,
  member,
  programId,
  ...options
}: {
  connection: Connection;
  feePayer: PublicKey;
  multisigPda: PublicKey;
  transactionIndex: bigint;
  member: PublicKey;
  programId?: PublicKey;
} & VaultTransactionExecuteV1Options) {
  const { instruction } = await instructions.vaultTransactionExecute({
    connection,
    multisigPda,
    member,
    transactionIndex,
    programId,
  });

  return buildVaultTransactionExecuteV1Message({
    feePayer,
    instruction,
    ...options,
  });
}
