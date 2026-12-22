import { describeTransaction } from "./activity";

const base = { id: "1", balanceAfterTnd: 10, reference: "MAR-ABC12345", createdAt: "2026-12-22T10:00:00Z" };

describe("describeTransaction", () => {
  it("shows the other person for transfers", () => {
    expect(describeTransaction({ ...base, type: "transfer_in", amountTnd: 10, counterpartName: "Sami B.", description: "de Sami B. · Merci" }))
      .toEqual({ title: "Crédit reçu", subtitle: "de Sami B. · Merci", credit: true, kind: "transfer_in" });
    expect(describeTransaction({ ...base, type: "transfer_out", amountTnd: -5, counterpartName: "Sami B.", description: "à Sami B." }))
      .toEqual({ title: "Crédit envoyé", subtitle: "à Sami B.", credit: false, kind: "transfer_out" });
  });
  it("labels shop payments and recharges", () => {
    expect(describeTransaction({ ...base, type: "pos_payment", amountTnd: -8.2 }).title).toBe("Paiement en boutique");
    expect(describeTransaction({ ...base, type: "recharge_code", amountTnd: 20 })).toMatchObject({ title: "Recharge par code", subtitle: null, credit: true });
  });
  it("shows the receipt reference when there is no description", () => {
    expect(describeTransaction({ ...base, type: "order_payment", amountTnd: -12 }).subtitle).toBe("MAR-ABC12345");
  });
  it("keeps unknown types readable", () => {
    expect(describeTransaction({ ...base, type: "something_new", amountTnd: 1 }).title).toBe("Mouvement de crédit");
  });
});
