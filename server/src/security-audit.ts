// Read-only security audit, run with: npm run audit:security
//
// It connects with the PUBLIC (anon / publishable) key only, exactly like an
// attacker using the browser would, and checks that:
//   1. no table with money, accounts or activity can be read, and
//   2. no money function (SECURITY DEFINER) can be called.
// It never writes: every function call uses made-up IDs that match no row, and
// a call that is correctly refused never runs at all. The secret key is not used.
import { createClient } from "@supabase/supabase-js";
import { config } from "./config.js";

const anon = createClient(config.SUPABASE_URL, config.SUPABASE_AUTH_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const fake = "00000000-audit-0000-0000-000000000000";

const tables = [
  "User", "UserRole", "Address", "Order", "OrderItem", "Payment", "Setting",
  "WalletTransaction", "RechargeCode", "ActivityLog", "EmployeePayPoint", "PaymentRequest", "Notification",
  "WalletTransfer", "ReceiveToken",
];

const functions: [string, Record<string, unknown>][] = [
  ["wallet_apply", { p_user_id: fake, p_amount: 0, p_type: "signup_bonus", p_reference: null, p_order_id: null, p_recharge_code_id: null, p_actor: null }],
  ["wallet_apply_ref", { p_user_id: fake, p_amount: 0, p_type: "signup_bonus", p_reference: null, p_order_id: null, p_recharge_code_id: null, p_actor: null, p_payment_request_id: null }],
  ["grant_signup_bonus", { p_user_id: fake }],
  ["redeem_recharge_code", { p_code_hash: fake, p_user_id: fake }],
  ["create_customer_order_with_wallet", {}],
  ["pay_order_with_wallet", { p_payment_token: fake, p_user_id: fake }],
  ["pay_payment_request", { p_request_id: fake, p_pay_token: fake, p_user_id: fake }],
  ["refund_payment_request", { p_request_id: fake, p_actor: fake }],
  ["refund_order_wallet", {}],
  ["employee_confirm_delivery", { p_order_id: fake, p_employee_id: fake, p_delivered: false, p_reason: "test", p_is_admin: false }],
  ["employee_collect_payment_request", { p_request_id: fake, p_employee_id: fake, p_method: "cash" }],
  ["apply_shop_sale_stock", { p_request_id: fake }],
  ["transition_order_status", { p_order_id: fake, p_new_status: "delivered" }],
  ["transition_order_status_with_refund", { p_order_id: fake, p_new_status: "delivered", p_actor: fake }],
  ["finance_summary", { p_from: "2026-01-01T00:00:00Z", p_to: "2026-01-02T00:00:00Z" }],
  ["wallet_transfer", { p_sender_id: fake, p_token_hash: fake, p_amount: 1, p_method: "nfc", p_client_request_id: fake, p_note: null }],
  ["transfer_sent_today", { p_user_id: fake }],
  ["generate_account_number", {}],
  ["account_number_luhn", { p_payload: "123456789" }],
];

let failures = 0;
const report = (ok: boolean, label: string, detail: string) => {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label.padEnd(42)} ${detail}`);
};

for (const table of tables) {
  const { data, error } = await anon.from(table).select("*").limit(1);
  if (error) report(true, `table ${table}`, `refused (${error.code ?? "error"})`);
  else report(data.length === 0, `table ${table}`, data.length === 0 ? "0 rows visible" : "ROWS ARE VISIBLE TO THE PUBLIC KEY");
}

for (const [name, args] of functions) {
  const { error } = await anon.rpc(name, args);
  // 42501 = permission denied. PGRST202 = no such function for this role (not exposed). Both are safe.
  const refused = error?.code === "42501" || error?.code === "PGRST202";
  report(refused, `function ${name}`, refused ? `refused (${error?.code})` : `CALLABLE WITH THE PUBLIC KEY (${error?.message ?? "no error"})`);
}

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
