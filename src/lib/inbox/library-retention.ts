// Durée de conservation de la médiathèque (partagée par le serveur et l'interface).

export const LIBRARY_RETENTION_DAYS = 3
export const LIBRARY_RETENTION_MS = LIBRARY_RETENTION_DAYS * 24 * 3_600_000

/** Date à partir de laquelle un fichier est supprimé automatiquement. */
export const libraryExpiresAt = (createdAt: string) => new Date(new Date(createdAt).getTime() + LIBRARY_RETENTION_MS)
