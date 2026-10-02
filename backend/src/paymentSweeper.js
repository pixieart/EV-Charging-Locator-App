const crypto = require("crypto");
const config = require("./config");
const logger = require("./logger");
const repository = require("./repository");

// Payment callbacks used to live in `setTimeout` closures. That works until the
// process restarts (deploy, crash, scale-down), at which point the timer is gone
// and the payment stays 'pending' forever. Instead, the outcome and its due time
// are persisted when the request is accepted, and this sweeper settles anything
// that has come due. The same code path therefore handles both the normal case
// and recovery after a restart.

// Result codes mirrored from the API layer. Kept local so the sweeper does not
// need to import the whole Express app (which would create a cycle).
const MPESA_RESULT_CODES = {
  success: {
    code: 0,
    description: "The service request is processed successfully.",
  },
  cancelled: { code: 1032, description: "Request cancelled by user" },
  insufficient_funds: {
    code: 1,
    description: "The balance is insufficient for the transaction",
  },
  wrong_pin: {
    code: 2001,
    description: "The initiator information is invalid.",
  },
};

function generateMpesaReceiptNumber() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
  let suffix = "";
  for (let index = 0; index < 8; index += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `Q${alphabet[Math.floor(Math.random() * 24)]}${suffix}`;
}

// Settle a single payment using the outcome recorded at creation time.
// `encrypt` is injected so the sweeper can reuse the app's encryption helper
// without importing the app module.
function settlePayment(payment, { encrypt }) {
  const outcome =
    payment.simulated_outcome && MPESA_RESULT_CODES[payment.simulated_outcome]
      ? payment.simulated_outcome
      : "success";
  const result = MPESA_RESULT_CODES[outcome];
  const succeeded = result.code === 0;
  const mpesaReceiptNumber = succeeded ? generateMpesaReceiptNumber() : null;

  repository.updatePaymentResult(payment.id, {
    status: succeeded ? "succeeded" : "failed",
    mpesaReceiptNumber,
    resultCode: result.code,
    resultDesc: result.description,
    encryptedPayload: encrypt({
      amount: payment.amount,
      method: payment.method,
      phoneNumber: payment.phone_number,
      mpesaReceiptNumber,
      resultCode: result.code,
    }),
  });

  // A successful wallet top-up credits the wallet ledger. Using a deterministic
  // transaction id derived from the payment makes this idempotent: if the
  // sweeper runs twice, the second insert is ignored rather than double-crediting.
  if (succeeded && payment.purpose === "wallet_topup") {
    repository.createWalletTransaction({
      id: `wallet-topup-${payment.id}`,
      userId: payment.user_id,
      bookingId: null,
      paymentId: payment.id,
      amount: Number(payment.amount),
      type: "topup",
      createdAt: new Date().toISOString(),
    });
  }

  return succeeded;
}

// Settle every pending payment whose callback time has passed.
function sweep({ encrypt }) {
  const due = repository.listDuePendingPayments();
  if (due.length === 0) return 0;

  let settled = 0;
  due.forEach((payment) => {
    try {
      const succeeded = settlePayment(payment, { encrypt });
      settled += 1;
      logger.info("settled pending payment", {
        paymentId: payment.id,
        checkoutRequestId: payment.checkout_request_id,
        outcome: succeeded ? "succeeded" : "failed",
      });
    } catch (error) {
      // One bad row must not stop the sweep; log and continue.
      logger.error("failed to settle pending payment", {
        paymentId: payment.id,
        error,
      });
    }
  });

  return settled;
}

// Start a periodic sweep. Returns a handle with a `stop()` method for graceful
// shutdown. The interval is unref'd so it never keeps the process alive on its
// own.
function startSweeper({ encrypt, intervalMs = config.paymentSweepIntervalMs }) {
  const timer = setInterval(() => sweep({ encrypt }), intervalMs);
  if (typeof timer.unref === "function") timer.unref();

  return {
    stop() {
      clearInterval(timer);
    },
    // Exposed so tests and the shutdown path can force an immediate sweep.
    runNow() {
      return sweep({ encrypt });
    },
  };
}

module.exports = {
  sweep,
  settlePayment,
  startSweeper,
  MPESA_RESULT_CODES,
  generateMpesaReceiptNumber,
};
