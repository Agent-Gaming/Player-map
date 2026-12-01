import { createServerClient, configureClient } from '@0xintuition/graphql';
import { getApiUrl } from '../config/graphql';

// Enum pour les différents réseaux disponibles
export enum Network {
  MAINNET = 'mainnet',
  TESTNET = 'testnet'
}

// URLs des API GraphQL
// Même résolution que config/graphql.ts (dev proxy, Discord /.proxy, VITE_INTUITION_GRAPHQL_URL,
// sinon mainnet.intuition.sh) : plus d'ancien proxy.agent-bossfighters.com.
export const API_URLS = {
  [Network.MAINNET]: getApiUrl(),
  [Network.TESTNET]: '/graphql'
};

// Fonction pour créer un client avec le réseau approprié
export const createClient = (network: Network = Network.MAINNET): ReturnType<typeof createServerClient> => {
  configureClient({ apiUrl: API_URLS[network] });
  return createServerClient({});
};