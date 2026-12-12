import { configureStore } from "@reduxjs/toolkit";
import { sessionReducer } from "@/lib/store/session-slice";
import {
  createWorkspaceListenerMiddleware,
  workspaceReducer,
} from "@/lib/store/workspace-slice";

export const makeStore = () => {
  const workspaceListener = createWorkspaceListenerMiddleware();
  return configureStore({
    reducer: { workspace: workspaceReducer, session: sessionReducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().prepend(workspaceListener.middleware),
  });
};
export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
