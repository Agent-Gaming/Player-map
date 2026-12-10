import type { InitItem } from '../types/alias';
import type { PlanKey, PlanState, RegistrationPlan } from './registrationPlan';

export interface PlanLabels {
  pseudo: string;
  game: string;
  guild?: string;
  fairplay: string;
  pseudoImage?: string;
  gameImage?: string;
  guildImage?: string;
  fairplayImage?: string;
}

function describeItem(key: PlanKey, l: PlanLabels): Pick<InitItem, 'type' | 'label' | 'description'> {
  switch (key) {
    case 'consent-atom':
      return { type: 'atom', label: 'terms acceptance', description: 'Proof of terms acceptance' };
    case 'pseudo-atom':
      return { type: 'atom', label: `Atom: "${l.pseudo}"`, description: 'Username atom' };
    case 'account-atom':
      return { type: 'atom', label: 'Account', description: 'Wallet address atom' };
    case 'alias-triple':
      return {
        type: 'triple',
        label: `Account has alias ${l.pseudo}`,
        description: `[Account] — [has alias] — [${l.pseudo}]`,
      };
    case 'accepted-triple':
      return { type: 'triple', label: 'Account accepted terms', description: '[Account] — [accepted] — [terms]' };
    case 'guild-nested':
      return {
        type: 'nested-triple',
        label: `(has alias) is member of ${l.guild}`,
        description: `Nested: (alias triple) — [is member of] — [${l.guild}]`,
      };
    case 'game-nested':
      return {
        type: 'nested-triple',
        label: `(has alias) is player of ${l.game}`,
        description: `Nested: (alias triple) — [is player of] — [${l.game}]`,
      };
    case 'fairplay':
      return { type: 'triple', label: l.fairplay, description: `[Account] — [is] — [${l.fairplay}]` };
    case 'context-nested':
      return { type: 'nested-triple', label: l.fairplay, description: `Nested: (is ${l.fairplay}) — [in] — [${l.game}]` };
  }
}

/** The three zones of the recap screen. */
export function planItems(plan: RegistrationPlan, state: PlanState, labels: PlanLabels) {
  const missing = new Set<PlanKey>([...state.missingAtoms, ...state.missingTriples].map((t) => t.key));
  const deposit = new Set<PlanKey>(state.deposits.map((t) => t.key));
  const existing: InitItem[] = [];
  const toCreate: InitItem[] = [];
  const toDeposit: InitItem[] = [];

  for (const { key } of [...plan.atoms, ...plan.triples]) {
    const item = { id: key, ...describeItem(key, labels) };
    if (missing.has(key)) toCreate.push({ ...item, status: 'to-create' });
    else if (deposit.has(key)) toDeposit.push({ ...item, status: 'to-deposit' });
    else existing.push({ ...item, status: 'existing' });
  }

  return { existing, toCreate, toDeposit };
}
