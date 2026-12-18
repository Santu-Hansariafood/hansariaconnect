export interface ChatIdentifiable {
  id?: string | null;
  _id?: unknown;
  peerId?: string | null;
  registeredUserId?: string | null;
}

export const resolveChatId = (contact?: ChatIdentifiable | null): string => {
  if (!contact) return "";
  const candidate =
    contact.registeredUserId || contact.peerId || contact.id || contact._id;
  return candidate ? String(candidate) : "";
};
