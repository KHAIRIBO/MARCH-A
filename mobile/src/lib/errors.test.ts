import { errorMessage } from "./errors";

describe("errorMessage", () => {
  it("translates server codes to French", () => {
    expect(errorMessage("TOKEN_EXPIRED")).toBe("La demande a expiré, approchez à nouveau les téléphones.");
    expect(errorMessage("DAILY_LIMIT")).toBe("Cet envoi dépasse votre plafond du jour.");
    expect(errorMessage("TRANSFERS_DISABLED")).toBe("Les envois sont bloqués sur votre compte. Contactez MARCHA.");
    expect(errorMessage("INSUFFICIENT_BALANCE")).toBe("Crédit insuffisant.");
    expect(errorMessage("RECIPIENT_NOT_FOUND")).toBe("Aucun compte avec ce numéro.");
    expect(errorMessage("CANNOT_SEND_SELF")).toBe("Vous ne pouvez pas vous envoyer du crédit.");
    expect(errorMessage("ACCOUNT_NUMBER_INVALID")).toBe("Numéro de compte incorrect, vérifiez les chiffres.");
  });
  it("falls back for unknown codes", () => {
    expect(errorMessage("NOPE")).toBe("Une erreur est survenue. Réessayez.");
    expect(errorMessage(undefined)).toBe("Une erreur est survenue. Réessayez.");
  });
});
