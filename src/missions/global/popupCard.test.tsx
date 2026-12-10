// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PreferencesMission from './preferences/PreferencesMission';
import ArchetypeMission from './archetype/ArchetypeMission';
import ArchetypeCard from './archetype/components/ArchetypeCard';
import { PREFERENCE_QUESTIONS } from './preferences/player-preferences-questionnaire.config';

let prefCompletion: { isLoading: boolean; completion: unknown };
let archCompletion: { isLoading: boolean; completion: unknown };

vi.mock('./preferences/hooks/usePreferencesCompletion', () => ({ usePreferencesCompletion: () => prefCompletion }));
vi.mock('./preferences/hooks/usePreferencesDraft', () => ({
  usePreferencesDraft: () => ({ steps: [], answers: {}, currentStepIndex: 0, isStepComplete: () => false }),
}));
vi.mock('./preferences/hooks/usePreferencesSubmission', () => ({
  usePreferencesSubmission: () => ({ submit: vi.fn(), isSubmitting: false, error: null }),
}));
vi.mock('./archetype/hooks/useArchetypeCompletion', () => ({ useArchetypeCompletion: () => archCompletion }));
vi.mock('./archetype/hooks/useArchetypeDraft', () => ({
  useArchetypeDraft: () => ({ steps: [], answers: {}, currentStepIndex: 0, isStepComplete: () => false }),
}));
vi.mock('./archetype/hooks/useArchetypeSubmission', () => ({
  useArchetypeSubmission: () => ({ submit: vi.fn(), isSubmitting: false, error: null }),
}));
vi.mock('./archetype/hooks/usePlayerArchetype', () => ({
  usePlayerArchetype: () => ({ archetype: null, isLoading: true, error: null, refetch: vi.fn() }),
}));
const equip = vi.fn();
vi.mock('./archetype/hooks/useArchetypeBadges', () => ({
  useArchetypeBadges: () => ({
    items: [{ id: 'badge_casual', name: 'Pure Casual', image_url: '/casual.png' }],
    equippedItemId: null,
    isLoading: false,
    equip,
  }),
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** The close button and the text must sit in the same card (the popup frame), not float on the bare overlay. */
function expectInsideCard(text: string) {
  const close = host.querySelector('button[aria-label="Close"]') as HTMLElement;
  expect(close).toBeTruthy();
  const card = close.parentElement as HTMLElement;
  expect(card.textContent).toContain(text);
  expect(card.parentElement?.parentElement).toBe(host); // overlay > card, nothing else around
}

describe('mission popup: every screen is inside the card', () => {
  it('preferences results', () => {
    const first = PREFERENCE_QUESTIONS[0];
    prefCompletion = {
      isLoading: false,
      completion: { completed: true, selectedTripleIds: [first.options[0].tripleId] },
    };
    act(() => root.render(<PreferencesMission isOpen walletAddress="0xabc" onClose={() => {}} />));
    expectInsideCard('Your preferences');
    expectInsideCard(first.options[0].label);
  });

  it('preferences loading', () => {
    prefCompletion = { isLoading: true, completion: null };
    act(() => root.render(<PreferencesMission isOpen walletAddress="0xabc" onClose={() => {}} />));
    expectInsideCard('Loading...');
  });

  it('archetype loading', () => {
    archCompletion = { isLoading: true, completion: null };
    act(() => root.render(<ArchetypeMission isOpen walletAddress="0xabc" onClose={() => {}} />));
    expectInsideCard('Loading...');
  });

  it('archetype already completed (result screen)', () => {
    archCompletion = { isLoading: false, completion: { completed: true, votedCount: 15, total: 15, missingTripleIds: [] } };
    act(() => root.render(<ArchetypeMission isOpen walletAddress="0xabc" onClose={() => {}} />));
    expectInsideCard('Loading your archetype');
  });
});

describe('archetype card', () => {
  it('shows the badge between the eyebrow and the name, equips it, and offers no choice or Close button', () => {
    act(() =>
      root.render(
        <ArchetypeCard
          archetype={{ archetype: 'casual', label: 'Pure Casual', description: 'Unwind.', cosmetics: [] }}
          address="0xabc"
          getAccessToken={async () => 'token'}
        />,
      ),
    );
    const card = host.firstElementChild as HTMLElement;
    expect(Array.from(card.children).map(el => el.tagName)).toEqual(['P', 'IMG', 'H2', 'P']);
    expect(host.querySelector('button')).toBeNull();
    expect(equip).toHaveBeenCalledTimes(1);
    expect(equip).toHaveBeenCalledWith('badge_casual');
  });
});
