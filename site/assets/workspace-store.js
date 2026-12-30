import { openSmsStore } from './sms-store.js';
import { openVaultStore } from './vault-store.js';

// Keep the original non-exportable identities in their untouched database.
export async function openWorkspaceStore() {
  const legacy = await openSmsStore();
  const vault = await openVaultStore();
  if ((await vault.exists()) && !vault.isPasswordProtected()) await vault.unlock();
  let current = (await vault.exists()) ? vault : (await legacy.identity()) ? legacy : vault;
  return {
    vault,
    get kind() {
      return current === vault ? 'vault' : 'legacy';
    },
    hasLegacy: async () => Boolean(await legacy.identity()),
    async useLegacy() {
      vault.lock();
      current = legacy;
      return current.identity();
    },
    useVault() {
      current = vault;
    },
    identity: () => current.identity(),
    contacts: () => current.contacts(),
    messages: (id) => current.messages(id),
    saveContact: (...args) => current.saveContact(...args),
    addMessage: (...args) => current.addMessage(...args),
    clearConversation: (...args) => current.clearConversation(...args),
    erase: () => current.erase(),
    close() {
      legacy.close();
      vault.close();
    },
  };
}
