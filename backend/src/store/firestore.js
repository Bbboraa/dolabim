import { Firestore } from '@google-cloud/firestore';

export function createFirestoreStore({ projectId, firestore } = {}) {
  const db = firestore || new Firestore({ projectId, ignoreUndefinedProperties: true });
  const items = (userId) => db.collection('users').doc(userId).collection('items');
  const outfits = (userId) => db.collection('users').doc(userId).collection('outfits');

  return {
    async listItems(userId) {
      const snapshot = await items(userId).orderBy('createdAt', 'desc').get();
      return snapshot.docs.map((doc) => doc.data());
    },
    async getItem(userId, itemId) {
      const doc = await items(userId).doc(itemId).get();
      return doc.exists ? doc.data() : null;
    },
    async createItem(userId, item) {
      await items(userId).doc(item.id).set(item);
      return item;
    },
    async updateItem(userId, itemId, changes) {
      const ref = items(userId).doc(itemId);
      return db.runTransaction(async (transaction) => {
        const doc = await transaction.get(ref);
        if (!doc.exists) return null;
        const updated = { ...doc.data(), ...changes };
        transaction.set(ref, updated);
        return updated;
      });
    },
    async deleteItem(userId, itemId) {
      const ref = items(userId).doc(itemId);
      const doc = await ref.get();
      if (!doc.exists) return false;
      await ref.delete();
      return true;
    },
    async listOutfits(userId) {
      const snapshot = await outfits(userId).orderBy('createdAt', 'desc').get();
      return snapshot.docs.map((doc) => doc.data());
    },
    async createOutfit(userId, outfit) {
      await outfits(userId).doc(outfit.id).set(outfit);
      return outfit;
    },
    async deleteOutfit(userId, outfitId) {
      const ref = outfits(userId).doc(outfitId);
      const doc = await ref.get();
      if (!doc.exists) return false;
      await ref.delete();
      return true;
    },
  };
}
