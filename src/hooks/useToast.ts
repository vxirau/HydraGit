import { useCallback, useMemo, useState } from "react";
import type { ToastMessage, ToastType } from "../components/shared/Toast";

export function useToast() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = useMemo(() => {
    const add = (type: ToastType) => (message: string) => {
      const id = `${Date.now()}-${Math.random()}`;
      // Repeating a failing action should not stack copies of the same message.
      setToasts((current) => [
        ...current.filter((item) => item.message !== message),
        { id, message, type },
      ].slice(-4));
    };
    return { success: add("success"), error: add("error"), info: add("info") };
  }, []);

  return { toasts, removeToast, toast };
}
