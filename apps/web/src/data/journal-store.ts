import { create } from 'zustand';

/**
 * The journal key for this session. It is kept in memory only: closing or reloading the
 * app locks the journal again, and the key is never written anywhere.
 */
export const useJournalKey = create<{
  cryptoKey: CryptoKey | null;
  setKey: (cryptoKey: CryptoKey | null) => void;
}>((set) => ({
  cryptoKey: null,
  setKey: (cryptoKey) => set({ cryptoKey }),
}));
