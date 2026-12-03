import React, { createContext, useContext } from 'react';
import { setRuntimeConfig, type PlayerMapRuntimeConfig } from './runtime';

const RuntimeConfigContext = createContext<PlayerMapRuntimeConfig>({});

export interface PlayerMapProviderProps {
  config: PlayerMapRuntimeConfig;
  children?: React.ReactNode;
}

/**
 * Sets the runtime config synchronously during render, so the children's first requests
 * already use it. Idempotent: a StrictMode double render is harmless.
 */
export const PlayerMapProvider: React.FC<PlayerMapProviderProps> = ({ config, children }) => {
  setRuntimeConfig(config);
  return <RuntimeConfigContext.Provider value={config}>{children}</RuntimeConfigContext.Provider>;
};

export const usePlayerMapConfig = (): PlayerMapRuntimeConfig => useContext(RuntimeConfigContext);
