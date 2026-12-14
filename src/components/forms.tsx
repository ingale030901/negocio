"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CircleCheck,
  CircleExclamationPoint,
  Loader,
  Trash,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function FormMessage({
  error,
  success,
}: {
  error?: string | null;
  success?: string | null;
}) {
  if (error) {
    return (
      <Alert
        variant="destructive"
        className="rounded-2xl border-0 bg-destructive/10 py-3"
      >
        <CircleExclamationPoint />
        <AlertDescription className="font-medium">{error}</AlertDescription>
      </Alert>
    );
  }
  if (success) {
    return (
      <Alert className="rounded-2xl border-0 bg-emerald-500/10 py-3 text-emerald-700 dark:text-emerald-300">
        <CircleCheck />
        <AlertDescription className="font-medium text-emerald-700 dark:text-emerald-300">
          {success}
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}

export function SubmitButton({
  children,
  pendingText = "Guardando...",
  pending = false,
  className,
}: {
  children: ReactNode;
  pendingText?: string;
  pending?: boolean;
  className?: string;
}) {
  return (
    <Button
      type="submit"
      disabled={pending}
      className={cn("min-w-36", className)}
    >
      {pending && <Loader className="animate-spin" data-icon="inline-start" />}
      {pending ? pendingText : children}
    </Button>
  );
}

export function DeleteButton({
  action,
  id,
  confirmText = "¿Seguro que quieres eliminar esto? Esto revierte el stock.",
  label = "Eliminar",
  iconOnly = false,
}: {
  action: (id: string) => Promise<{ ok?: boolean; error?: string }>;
  id: string;
  confirmText?: string;
  label?: string;
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          variant={iconOnly ? "ghost" : "destructive"}
          size={iconOnly ? "icon-sm" : "sm"}
          aria-label={label}
          title={label}
          className={cn(
            iconOnly && "text-muted-foreground hover:text-destructive"
          )}
        >
          <Trash />
          {!iconOnly && label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirmar eliminación</AlertDialogTitle>
          <AlertDialogDescription>{confirmText}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              startTransition(async () => {
                const result = await action(id);
                if (result?.error) {
                  setError(result.error);
                  return;
                }
                setError(null);
                setOpen(false);
                router.refresh();
              });
            }}
          >
            {pending ? "Eliminando..." : "Sí, eliminar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
