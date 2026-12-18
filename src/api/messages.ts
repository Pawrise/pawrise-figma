import { ApiError } from "./client"

// Messages affichés pour les codes d'erreur du contrat (convention 4 : l'app choisit son texte).
const MESSAGES: Record<string, string> = {
  NETWORK: "Serveur injoignable. Vérifiez que le back est lancé.",
  INVALID_CREDENTIALS: "E-mail ou mot de passe incorrect.",
  TOO_MANY_ATTEMPTS: "Trop de tentatives. Réessayez dans quelques minutes.",
  EMAIL_ALREADY_USED: "Un compte existe déjà avec cet e-mail.",
  COLLAR_ALREADY_ASSIGNED: "Ce collier est déjà associé à un autre chien.",
  UNKNOWN_COLLAR: "Code de collier inconnu.",
  INVALID_COLLAR_CODE: "Code invalide (format PW-XXXXXX).",
  NOT_CHIEF: "Seul le propriétaire chef peut faire cela.",
  ALREADY_OWNER: "Cette personne est déjà propriétaire de ce chien.",
  INVITATION_ALREADY_PENDING: "Une invitation est déjà en attente pour cet e-mail.",
  CHIEF_TRANSFER_REQUIRED: "Donnez d'abord le rôle de chef à un autre propriétaire",
  DIRECTORY_UNAVAILABLE: "Service des comptes indisponible.",
}
const FIELDS: Record<string, string> = {
  PASSWORD_TOO_SHORT: "Choisissez un mot de passe d'au moins 8 caractères.",
  PASSWORD_TOO_COMMON: "Ce mot de passe est trop courant. Choisissez-en un autre.",
  PASSWORD_BREACHED: "Ce mot de passe apparaît dans des fuites de données. Choisissez-en un autre.",
  INVALID_EMAIL: "Indiquez un e-mail valide.",
  UNKNOWN_COLLAR: "Code de collier inconnu.",
  INVALID_COLLAR_CODE: "Code invalide (format PW-XXXXXX).",
}

export function messageOf(e: unknown): string {
  if (!(e instanceof ApiError)) return "Une erreur est survenue."
  const field = e.fields.map((f) => FIELDS[f.code]).find(Boolean)
  if (field) return field
  const base = MESSAGES[e.code]
  if (e.code === "CHIEF_TRANSFER_REQUIRED") return `${base}${e.detail ? ` : ${e.detail}` : ""}.`
  return base ?? e.detail ?? "Une erreur est survenue."
}
