// src/types/alias.ts

export interface PlayerAlias {
  tripleId: string      // term_id of the triple (hex string, e.g. "0x5dc0a2...")
  pseudo: string        // data of the object atom (the pseudonym string)
  atomId: string        // term_id of the pseudo atom
  image?: string        // optional profile image URL (HTTP, already converted from IPFS)
  userPosition: bigint  // shares held by the user in the triple vault
  isPrimary: boolean    // true for the alias with the highest userPosition
}

export type AliasCreationStep =
  | 'idle'
  | 'creating-pseudo-atom'
  | 'creating-triple'
  | 'success'
  | 'error'

export interface AliasCreationState {
  step: AliasCreationStep
  error?: string
  // Stored as hex string (0x...) matching term_id format.
  // Preserved on error so that "retry" can skip atom creation and go straight to triple.
  pseudoAtomId?: string
  tripleId?: string
}

// --- Two-phase registration flow ---

export type RegistrationPhase =
  | 'input'                  // user enters pseudo + guild choice
  | 'creating-identity'      // signature and preparation, nothing sent yet
  | 'loading-existing'       // already a player: checking what is missing
  | 'ready-to-initialize'    // recap screen
  | 'creating-claims'        // transactions in progress
  | 'complete'               // everything done
  | 'error'

export type IdentityCreationStep =
  | 'idle'
  | 'signing-consent'   // EIP-712 off-chain signature (free)
  | 'preparing'         // IPFS pins and on-chain reads, no transaction
  | 'success'
  | 'error'

export interface InitItem {
  id: string
  type: 'atom' | 'triple' | 'nested-triple'
  label: string
  description: string
  status: 'existing' | 'to-create' | 'creating' | 'created' | 'error' | 'to-deposit' | 'depositing' | 'deposited'
  subjectId?: string       // hex string, used at creation time
  predicateId?: string
  objectId?: string
  resultTripleId?: string  // set after creation (or reused for existing items)
  image?: string           // optional profile image URL for atoms
}
