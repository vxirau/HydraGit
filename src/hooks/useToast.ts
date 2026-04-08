import { useCallback, useState } from "react";
import type { ToastMessage, ToastType } from "../components/shared/Toast";

interface ToastFunction {
  (message: string, type?: ToastType): string;
  success: (message: string) => string;
  error: (message: string) => string;
  info: (message: string) => string;
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((message: string, type: ToastType = "info") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((current) => [...current, { id, message, type }]);
    return id;
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const toastSuccess = useCallback(
    (message: string) => addToast(message, "success"),
    [addToast]
  );

  const toastError = useCallback(
    (message: string) => addToast(message, "error"),
    [addToast]
  );

  const toastInfo = useCallback(
    (message: string) => addToast(message, "info"),
    [addToast]
  );

  const toast: ToastFunction = useCallback(
    (message: string, type?: ToastType) => addToast(message, type),
    [addToast]
  ) as ToastFunction;

  toast.success = toastSuccess;
  toast.error = toastError;
  toast.info = toastInfo;

  return { toasts, addToast, removeToast, toast };
}
