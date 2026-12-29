import { configureStore } from "@reduxjs/toolkit";
import weatherReducer, { saveToStorage } from "./weatherSlice";

export const store = configureStore({
  reducer: { weather: weatherReducer },
});

// Persist only when the data object actually changes (side effect kept out of the thunk).
let last = store.getState().weather.data;
store.subscribe(() => {
  const next = store.getState().weather.data;
  if (next !== last) {
    last = next;
    saveToStorage(next);
  }
});
