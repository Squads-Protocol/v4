use clap_v3::ArgMatches;
use colored::Colorize;
use eyre::{eyre, WrapErr};
use solana_clap_v3_utils::keypair::signer_from_path;
use solana_sdk::{signature::Signature, signer::Signer, transaction::VersionedTransaction};
use squads_multisig::solana_rpc_client::nonblocking::rpc_client::RpcClient;
use squads_multisig::solana_rpc_client_api::{
    client_error::{self, ErrorKind as ClientErrorKind},
    config::RpcSendTransactionConfig,
    request::{RpcError, RpcResponseErrorData},
    response::RpcSimulateTransactionResult,
};

pub fn create_signer_from_path(
    keypair_path: String,
) -> Result<Box<dyn Signer>, Box<dyn std::error::Error>> {
    let mut wallet_manager = None;
    let matches = ArgMatches::default();

    signer_from_path(&matches, &keypair_path, "Keypair", &mut wallet_manager)
}

/// Options for commands that show a message hash before signing.
#[derive(clap::Args)]
pub struct ReviewedTransactionOptions {
    /// Maximum RPC rebroadcasts. Omit for the node default or pass 0 to send once.
    #[arg(long)]
    max_retries: Option<usize>,
}

impl ReviewedTransactionOptions {
    pub async fn send(
        &self,
        transaction: &VersionedTransaction,
        rpc_client: &RpcClient,
    ) -> eyre::Result<String> {
        // Review and hardware signing can outlast the blockhash. Replacing it
        // would change the message hash the user just checked.
        let blockhash = transaction.message.recent_blockhash();
        let commitment = rpc_client.commitment();
        if !rpc_client
            .is_blockhash_valid(blockhash, commitment)
            .await
            .wrap_err("Could not check the reviewed blockhash. Nothing was sent.")?
        {
            return Err(eyre!(
                "RPC does not recognize the reviewed blockhash. Nothing was sent. Run the command again and review the new message hash."
            ));
        }

        let Some(max_retries) = self.max_retries else {
            return send_and_confirm_transaction(transaction, rpc_client).await;
        };
        let signature = match rpc_client
            .send_transaction_with_config(
                transaction,
                RpcSendTransactionConfig {
                    max_retries: Some(max_retries),
                    preflight_commitment: Some(commitment.commitment),
                    ..Default::default()
                },
            )
            .await
        {
            Ok(signature) => signature,
            Err(error) => return report_transaction(transaction, Err(error)),
        };
        let result = rpc_client
            .confirm_transaction_with_spinner(&signature, blockhash, commitment)
            .await
            .map(|()| signature);
        report_transaction(transaction, result)
    }
}

pub async fn send_and_confirm_transaction(
    transaction: &VersionedTransaction,
    rpc_client: &RpcClient,
) -> eyre::Result<String> {
    let result = rpc_client.send_and_confirm_transaction(transaction).await;
    report_transaction(transaction, result)
}

fn report_transaction(
    transaction: &VersionedTransaction,
    result: client_error::Result<Signature>,
) -> eyre::Result<String> {
    match result {
        Ok(signature) => {
            println!(
                "Transaction confirmed: {}\n\n",
                signature.to_string().green()
            );
            Ok(signature.to_string())
        }
        Err(err) => {
            if let ClientErrorKind::RpcError(RpcError::RpcResponseError {
                data:
                    RpcResponseErrorData::SendTransactionPreflightFailure(
                        RpcSimulateTransactionResult { logs, .. },
                    ),
                ..
            }) = &err.kind
            {
                if let Some(logs) = logs {
                    println!("Simulation logs:\n\n{}\n", logs.join("\n").yellow());
                }
                return Err(eyre!(
                    "Transaction failed preflight: {}",
                    err.to_string().red()
                ));
            }

            let error = err.to_string().red();
            match transaction.signatures.first() {
                Some(signature) => Err(eyre!(
                    "Transaction error: {error}. Check signature {signature} before retrying."
                )),
                None => Err(eyre!("Transaction failed: {error}")),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use solana_sdk::{
        hash::Hash,
        message::{v0, VersionedMessage},
        signature::Keypair,
    };
    use squads_multisig::solana_rpc_client_api::request::RpcRequest;

    fn transaction() -> VersionedTransaction {
        let payer = Keypair::new();
        let message =
            v0::Message::try_compile(&payer.pubkey(), &[], &[], Hash::new_unique()).unwrap();
        VersionedTransaction::try_new(VersionedMessage::V0(message), &[&payer]).unwrap()
    }

    fn client(valid: bool, url: &str, tx: &VersionedTransaction) -> RpcClient {
        let mocks = [
            (
                RpcRequest::IsBlockhashValid,
                json!({"context": {"slot": 1}, "value": valid}),
            ),
            (
                RpcRequest::SendTransaction,
                json!(tx.signatures[0].to_string()),
            ),
        ];
        RpcClient::new_mock_with_mocks(url.into(), mocks.into())
    }

    #[tokio::test]
    async fn stale_review_does_not_submit() {
        let tx = transaction();
        for max_retries in [None, Some(0)] {
            let error = ReviewedTransactionOptions { max_retries }
                .send(&tx, &client(false, "succeeds", &tx))
                .await
                .unwrap_err();
            assert!(error.to_string().contains("Nothing was sent"));
        }
    }

    #[tokio::test]
    async fn confirms_the_reviewed_signature_with_or_without_a_retry_limit() {
        let tx = transaction();
        for max_retries in [None, Some(0), Some(3)] {
            let sent = ReviewedTransactionOptions { max_retries }
                .send(&tx, &client(true, "succeeds", &tx))
                .await
                .unwrap();
            assert_eq!(sent, tx.signatures[0].to_string());
        }
    }

    #[tokio::test]
    async fn confirmation_error_includes_the_submitted_signature() {
        let tx = transaction();
        let error = ReviewedTransactionOptions {
            max_retries: Some(0),
        }
        .send(&tx, &client(true, "instruction_error", &tx))
        .await
        .unwrap_err();
        assert!(error.to_string().contains(&tx.signatures[0].to_string()));
    }
}
