// Server error codes ({ error: CODE, message }) shown in French.

const messages: Record<string, string> = {
  TOKEN_EXPIRED: "La demande a expiré, approchez à nouveau les téléphones.",
  TOKEN_USED: "Cette demande a déjà été utilisée. Recommencez.",
  TOKEN_INVALID: "Ce lien n'est pas valide.",
  DAILY_LIMIT: "Cet envoi dépasse votre plafond du jour.",
  TRANSFERS_DISABLED: "Les envois sont bloqués sur votre compte. Contactez MARCHA.",
  INSUFFICIENT_BALANCE: "Crédit insuffisant.",
  RECIPIENT_NOT_FOUND: "Aucun compte avec ce numéro.",
  RECIPIENT_INACTIVE: "Ce compte ne peut pas recevoir de crédit.",
  CANNOT_SEND_SELF: "Vous ne pouvez pas vous envoyer du crédit.",
  ACCOUNT_NUMBER_INVALID: "Numéro de compte incorrect, vérifiez les chiffres.",
  AMOUNT_MISMATCH: "Le montant ne correspond pas à la demande.",
  INVALID_AMOUNT: "Montant invalide.",
  INVALID_CREDENTIALS: "E-mail ou mot de passe incorrect.",
  EMAIL_NOT_CONFIRMED: "Confirmez votre e-mail avant de vous connecter.",
  EMAIL_IN_USE: "Un compte existe déjà avec cet e-mail.",
  AUTH_RATE_LIMITED: "Trop d'essais. Réessayez plus tard.",
  INVALID_SESSION: "Votre session a expiré. Reconnectez-vous.",
  ALREADY_PAID: "Ce paiement a déjà été effectué.",
  REQUEST_EXPIRED: "Ce paiement a expiré. Demandez à l'employé de recommencer.",
  REQUEST_CANCELLED: "L'employé a annulé ce paiement.",
  PAY_POINT_NOT_FOUND: "Ce badge ou ce QR code n'est pas valide.",
  PAY_POINT_INACTIVE: "Ce badge ou ce QR code n'est plus actif.",
  CODE_INVALID: "Ce code de recharge n'est pas valide.",
  CODE_ALREADY_USED: "Ce code de recharge a déjà été utilisé.",
  CODE_DISABLED: "Ce code de recharge a été désactivé.",
  TRANSFER_MIGRATION_REQUIRED: "Les envois ne sont pas encore activés. Réessayez plus tard.",
  NETWORK: "Pas de connexion. Vérifiez internet et réessayez.",
  RATE_LIMITED: "Trop de demandes. Patientez une minute.",
};

const fallback = "Une erreur est survenue. Réessayez.";

export function errorMessage(code: string | undefined): string {
  return (code && messages[code]) || fallback;
}
