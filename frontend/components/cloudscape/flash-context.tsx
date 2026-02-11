"use client";

import React, { createContext, useContext, useState, useCallback, useRef } from "react";
import Flashbar, { type FlashbarProps } from "@cloudscape-design/components/flashbar";

type FlashType = FlashbarProps.Type;

interface FlashContextValue {
  addFlash: (message: string, type?: FlashType) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  items: FlashbarProps.MessageDefinition[];
}

const FlashContext = createContext<FlashContextValue>({
  addFlash: () => {},
  success: () => {},
  error: () => {},
  items: [],
});

export function useFlash() {
  return useContext(FlashContext);
}

/** Render the Flashbar from context items — used in AppLayoutToolbar notifications slot */
export function FlashNotifications() {
  const { items } = useFlash();
  if (items.length === 0) return null;
  return <Flashbar items={items} />;
}

let flashIdCounter = 0;

export function FlashProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<FlashbarProps.MessageDefinition[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeFlash = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const addFlash = useCallback(
    (message: string, type: FlashType = "info") => {
      const id = `flash-${++flashIdCounter}`;
      const item: FlashbarProps.MessageDefinition = {
        id,
        type,
        content: message,
        dismissible: true,
        onDismiss: () => removeFlash(id),
      };
      setItems((prev) => [...prev, item]);
      const timer = setTimeout(() => removeFlash(id), 5000);
      timersRef.current.set(id, timer);
    },
    [removeFlash]
  );

  const success = useCallback(
    (message: string) => addFlash(message, "success"),
    [addFlash]
  );

  const error = useCallback(
    (message: string) => addFlash(message, "error"),
    [addFlash]
  );

  return (
    <FlashContext.Provider value={{ addFlash, success, error, items }}>
      {children}
    </FlashContext.Provider>
  );
}
