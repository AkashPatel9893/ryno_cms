import {
  createListenerMiddleware,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type { Period } from "@/lib/cms/types";

const STORAGE_KEY_MARKET = "ryno_cms_market_id";

type WorkspaceState = {
  mobileNavigationOpen: boolean;
  period: Period | null;
  selectedMarketId: string | null;
};
const initialState: WorkspaceState = {
  mobileNavigationOpen: false,
  period: null,
  selectedMarketId: null,
};

const workspaceSlice = createSlice({
  name: "workspace",
  initialState,
  reducers: {
    setMobileNavigationOpen(state, action: PayloadAction<boolean>) {
      state.mobileNavigationOpen = action.payload;
    },
    setReportingPeriod(state, action: PayloadAction<Period>) {
      state.period = action.payload;
    },
    initializeReportingPeriod(state, action: PayloadAction<Period>) {
      state.period ??= action.payload;
    },
    setSelectedMarketId(state, action: PayloadAction<string | null>) {
      state.selectedMarketId = action.payload;
    },
    initializeSelectedMarket(state, action: PayloadAction<string | null>) {
      if (state.selectedMarketId) return;
      state.selectedMarketId = action.payload;
    },
  },
});

export function readStoredMarketId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(STORAGE_KEY_MARKET);
  } catch {
    return null;
  }
}

export const {
  setMobileNavigationOpen,
  setReportingPeriod,
  initializeReportingPeriod,
  setSelectedMarketId,
  initializeSelectedMarket,
} = workspaceSlice.actions;

export function createWorkspaceListenerMiddleware() {
  const listenerMiddleware = createListenerMiddleware();
  listenerMiddleware.startListening({
    actionCreator: setSelectedMarketId,
    effect: (action) => {
      if (typeof window === "undefined") return;
      try {
        if (action.payload) {
          localStorage.setItem(STORAGE_KEY_MARKET, action.payload);
        } else {
          localStorage.removeItem(STORAGE_KEY_MARKET);
        }
      } catch {
        // Ignore storage access restrictions (e.g. strict privacy modes).
      }
    },
  });
  return listenerMiddleware;
}

export const workspaceReducer = workspaceSlice.reducer;
