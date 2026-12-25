export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "CONFLICT"
  | "BUSINESS_RULE"
  | "RATE_LIMITED"
  | "INVITATION_INVALID"
  | "CONSENT_REQUIRED"
  | "AI_UNAVAILABLE"
  | "EMAIL_UNAVAILABLE"
  | "INTERNAL";

export class DomainError extends Error {
  constructor(public code: ErrorCode, message?: string) {
    super(message ?? code);
    this.name = "DomainError";
  }
}

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Necesitas iniciar sesión.",
  FORBIDDEN: "No tienes permiso para esta acción.",
  NOT_FOUND: "No encontrado o sin acceso.",
  VALIDATION_FAILED: "Revisa los datos introducidos.",
  CONFLICT: "Ese elemento ya existe o ha cambiado. Recarga e inténtalo de nuevo.",
  BUSINESS_RULE: "La acción no cumple las reglas (por ejemplo, contiene un alérgeno declarado).",
  RATE_LIMITED: "Demasiados intentos. Espera unos minutos.",
  INVITATION_INVALID: "El enlace no es válido, ya se usó o ha caducado.",
  CONSENT_REQUIRED: "Para guardar alergias o intolerancias necesitamos tu consentimiento explícito.",
  AI_UNAVAILABLE: "El asistente IA no está disponible.",
  EMAIL_UNAVAILABLE: "El envío de emails no está configurado todavía.",
  INTERNAL: "Ha ocurrido un error inesperado.",
};

/** Traduce errores lanzados por Postgres (RAISE EXCEPTION 'CODE', RLS, CHECK) a DomainError. */
export function toDomainError(e: unknown): DomainError {
  if (e instanceof DomainError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  const known: ErrorCode[] = ["UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "VALIDATION_FAILED", "INVITATION_INVALID", "CONSENT_REQUIRED"];
  for (const c of known) if (msg.includes(c)) return new DomainError(c);
  if (/row-level security/i.test(msg)) return new DomainError("FORBIDDEN");
  if (/violates check constraint|invalid input syntax/i.test(msg)) return new DomainError("VALIDATION_FAILED");
  if (/duplicate key/i.test(msg)) return new DomainError("CONFLICT");
  if (/violates foreign key/i.test(msg)) return new DomainError("NOT_FOUND");
  return new DomainError("INTERNAL", msg);
}
