'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { defaultBrand, type BrandSettings } from '@/brand/brand';

const BrandContext = createContext<BrandSettings>(defaultBrand);

// The root layout reads the brand on the server and hands it to every client component through this.
export function BrandProvider({ brand, children }: { brand: BrandSettings; children: ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): BrandSettings {
  return useContext(BrandContext);
}
