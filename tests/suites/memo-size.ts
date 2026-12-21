import * as assert from "assert";
import {
  PACKET_DATA_SIZE,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { utils } from "@sqds/multisig";

describe("getAvailableMemoSize", () => {
  function transaction(dataSize: number) {
    const message = new TransactionMessage({
      payerKey: new PublicKey(new Uint8Array(32).fill(1)),
      recentBlockhash: PublicKey.default.toBase58(),
      instructions: [
        new TransactionInstruction({
          programId: SystemProgram.programId,
          keys: [],
          data: Buffer.alloc(dataSize),
        }),
      ],
    });
    return new VersionedTransaction(message.compileToV0Message());
  }

  // Keep the instruction data length in the two-byte Compact-u16 range.
  const overhead = transaction(200).serialize().length - 200;
  // A memo needs four length bytes and a one-byte reserve before its first byte.
  for (const spare of [0, 4, 5, 6]) {
    it(`returns a usable byte count with ${spare} packet bytes left`, () => {
      const size = PACKET_DATA_SIZE - spare;
      const tx = transaction(size - overhead);
      assert.strictEqual(tx.serialize().length, size);
      assert.strictEqual(utils.getAvailableMemoSize(tx), spare === 6 ? 1 : 0);
    });
  }
});
