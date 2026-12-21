import { strict as assert } from "node:assert";
import test from "node:test";
import {
  address,
  blockhash,
  compileTransaction,
  decompileTransactionMessage,
  getCompiledTransactionMessageDecoder,
} from "@solana/kit";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { generated, getProposalPda, getTransactionPda } from "../lib/index.mjs";
import {
  vaultTransactionExecuteV1,
  buildVaultTransactionExecuteV1Message,
} from "../lib/kit.mjs";

const key = (byte) => new PublicKey(new Uint8Array(32).fill(byte));
const feePayer = key(1);
const member = key(2);
const multisig = key(3);
const proposal = key(4);
const transaction = key(5);
const program = key(6);

const options = {
  lifetime: {
    blockhash: blockhash(key(7).toBase58()),
    lastValidBlockHeight: 55n,
  },
  computeUnitLimit: 500_000,
  loadedAccountsDataSizeLimit: 8_000_000,
  priorityFeeLamports: 5_001n,
};

const vaultExecute = new TransactionInstruction({
  programId: program,
  keys: [
    { pubkey: multisig, isSigner: false, isWritable: false },
    { pubkey: proposal, isSigner: false, isWritable: true },
    { pubkey: transaction, isSigner: false, isWritable: false },
    { pubkey: member, isSigner: true, isWritable: false },
  ],
  data: Uint8Array.from([194, 8, 161, 87, 153, 164, 25, 171]),
});

test("buildVaultTransactionExecuteV1Message preserves payer, member signer, account order, limits, and data", () => {
  const message = buildVaultTransactionExecuteV1Message({
    feePayer,
    instruction: vaultExecute,
    ...options,
  });
  const wire = compileTransaction(message);
  const decoded = decompileTransactionMessage(
    getCompiledTransactionMessageDecoder().decode(wire.messageBytes)
  );

  assert.equal(decoded.version, 1);
  assert.deepEqual(Object.keys(wire.signatures), [
    feePayer.toBase58(),
    member.toBase58(),
  ]);
  assert.deepEqual(decoded.config, {
    computeUnitLimit: 500_000,
    loadedAccountsDataSizeLimit: 8_000_000,
    priorityFeeLamports: 5_001n,
  });
  assert.deepEqual(
    decoded.instructions[0]?.accounts?.map((account) => account.address),
    [
      address(multisig.toBase58()),
      address(proposal.toBase58()),
      address(transaction.toBase58()),
      address(member.toBase58()),
    ]
  );
  assert.deepEqual(
    decoded.instructions[0]?.data,
    Uint8Array.from(vaultExecute.data)
  );
});

test("buildVaultTransactionExecuteV1Message rejects invalid limits and an outer message that does not fit on the wire", () => {
  assert.throws(
    () =>
      buildVaultTransactionExecuteV1Message({
        feePayer,
        instruction: vaultExecute,
        ...options,
        computeUnitLimit: 0,
      }),
    /computeUnitLimit/
  );
  assert.throws(
    () =>
      buildVaultTransactionExecuteV1Message({
        feePayer,
        instruction: vaultExecute,
        ...options,
        priorityFeeLamports: -1n,
      }),
    /priorityFeeLamports/
  );
  const tooLarge = new TransactionInstruction({
    programId: program,
    keys: [],
    data: new Uint8Array(5_000),
  });
  assert.throws(
    () =>
      buildVaultTransactionExecuteV1Message({
        feePayer,
        instruction: tooLarge,
        ...options,
      }),
    /size/i
  );
});

test("vaultTransactionExecuteV1 resolves a stored proposal and defaults to zero priority fee", async () => {
  const index = 7n;
  const [txPda] = getTransactionPda({
    multisigPda: multisig,
    index,
    programId: program,
  });
  const [proposalPda] = getProposalPda({
    multisigPda: multisig,
    transactionIndex: index,
    programId: program,
  });
  const recipient = key(8);
  const [data] = generated.VaultTransaction.fromArgs({
    multisig,
    creator: member,
    index,
    bump: 0,
    vaultIndex: 0,
    vaultBump: 0,
    ephemeralSignerBumps: new Uint8Array(),
    message: {
      numSigners: 0,
      numWritableSigners: 0,
      numWritableNonSigners: 1,
      accountKeys: [recipient],
      instructions: [],
      addressTableLookups: [],
    },
  }).serialize();
  const message = await vaultTransactionExecuteV1({
    connection: {
      async getAccountInfo(account) {
        assert.ok(account.equals(txPda));
        return { data, owner: program };
      },
    },
    multisigPda: multisig,
    programId: program,
    transactionIndex: index,
    feePayer,
    member,
    lifetime: options.lifetime,
    computeUnitLimit: options.computeUnitLimit,
    loadedAccountsDataSizeLimit: options.loadedAccountsDataSizeLimit,
  });
  assert.equal(message.config.priorityFeeLamports, 0n);
  const wire = compileTransaction(message);
  const decoded = decompileTransactionMessage(
    getCompiledTransactionMessageDecoder().decode(wire.messageBytes)
  );
  assert.deepEqual(
    decoded.instructions[0].accounts.map((a) => a.address),
    [multisig, proposalPda, txPda, member, recipient].map((pk) => pk.toBase58())
  );
  assert.deepEqual(Object.keys(wire.signatures), [
    feePayer.toBase58(),
    member.toBase58(),
  ]);
});
