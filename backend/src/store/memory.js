function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createMemoryStore() {
  const users = new Map();

  function bucket(userId) {
    if (!users.has(userId)) users.set(userId, { items: new Map(), outfits: new Map() });
    return users.get(userId);
  }

  return {
    async listItems(userId) {
      return [...bucket(userId).items.values()]
        .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
        .map(clone);
    },
    async getItem(userId, itemId) {
      return clone(bucket(userId).items.get(itemId)) || null;
    },
    async createItem(userId, item) {
      bucket(userId).items.set(item.id, clone(item));
      return clone(item);
    },
    async updateItem(userId, itemId, changes) {
      const items = bucket(userId).items;
      const existing = items.get(itemId);
      if (!existing) return null;
      const updated = { ...existing, ...clone(changes) };
      items.set(itemId, updated);
      return clone(updated);
    },
    async deleteItem(userId, itemId) {
      return bucket(userId).items.delete(itemId);
    },
    async listOutfits(userId) {
      return [...bucket(userId).outfits.values()]
        .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
        .map(clone);
    },
    async createOutfit(userId, outfit) {
      bucket(userId).outfits.set(outfit.id, clone(outfit));
      return clone(outfit);
    },
    async deleteOutfit(userId, outfitId) {
      return bucket(userId).outfits.delete(outfitId);
    },
  };
}
