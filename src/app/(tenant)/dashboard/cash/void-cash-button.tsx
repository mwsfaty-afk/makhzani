"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { voidCashTransactionAction } from "./actions";

export function VoidCashButton({ cashBoxId, transactionId }: { cashBoxId: number; transactionId: number }) {
  const [pending, startTransition] = useTransition();

  function handle() {
    startTransition(async () => {
      const res = await voidCashTransactionAction(cashBoxId, transactionId);
      if (res?.error) toast.error(res.error);
      else toast.success("تم إلغاء القيد بقيد عكسي");
    });
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button size="sm" variant="ghost" disabled={pending} />}>
        إلغاء
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>إلغاء قيد الخزينة؟</AlertDialogTitle>
          <AlertDialogDescription>سيُنشأ قيد عكسي بنفس المبلغ معاكس الاتجاه.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>تراجع</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={handle}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            {pending ? "جارٍ الإلغاء..." : "تأكيد"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
