"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Design 3.0, lot 9 3/5 (#1509): a question typed while an answer is being written waits its turn.
 * The queue lives in the page only: nothing is sent or stored until its turn comes, and each
 * waiting question can be edited or removed. Stopping the answer pauses the queue.
 */
export type QueuedQuestion = { id: string; content: string };
export const QUEUED_QUESTIONS_MAX = 3;

export function useQueuedQuestions(conversationKey: string) {
  const [items, setItems] = useState<QueuedQuestion[]>([]);
  const [paused, setPaused] = useState(false);
  const previousKey = useRef(conversationKey);

  // Another conversation starts with an empty queue; a new conversation getting its id keeps it
  // (its key then only grows, as "" becomes "id" or "org:" becomes "org:id").
  useEffect(() => {
    const previous = previousKey.current;
    previousKey.current = conversationKey;
    if (previous !== conversationKey && !conversationKey.startsWith(previous)) {
      setItems([]);
      setPaused(false);
    }
  }, [conversationKey]);

  const add = useCallback((content: string) => {
    const text = content.trim();
    if (!text || items.length >= QUEUED_QUESTIONS_MAX) return false;
    setItems((current) => [...current, { id: crypto.randomUUID(), content: text }].slice(0, QUEUED_QUESTIONS_MAX));
    setPaused(false);
    return true;
  }, [items.length]);
  const edit = useCallback((id: string, content: string) => {
    const text = content.trim();
    if (text) setItems((current) => current.map((item) => item.id === id ? { ...item, content: text } : item));
  }, []);
  const remove = useCallback((id: string) => setItems((current) => current.filter((item) => item.id !== id)), []);
  /** The next question leaves the queue as it is sent. */
  const takeNext = useCallback(() => {
    const next = items[0] || null;
    if (next) setItems((current) => current.filter((item) => item.id !== next.id));
    return next;
  }, [items]);
  const pause = useCallback(() => setPaused(true), []);
  const resume = useCallback(() => setPaused(false), []);

  return { items, paused, full: items.length >= QUEUED_QUESTIONS_MAX, add, edit, remove, takeNext, pause, resume };
}
